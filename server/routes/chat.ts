import { Router } from 'express';
import { MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from '../lib/constants.ts';
import { streamJarvisChat, type IncomingChatMessage } from '../lib/gemini.ts';
import { createRateLimiter } from '../lib/rate-limit.ts';

export const chatRouter = Router();

const chatLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'chat',
});

chatRouter.post('/', chatLimiter, async (req, res) => {
  const body = req.body as {
    messages?: unknown;
    sessionId?: unknown;
  };

  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({
      error: 'Request must include a non-empty messages array.',
      code: 'INVALID_INPUT',
    });
    return;
  }

  if (body.messages.length > MAX_HISTORY_MESSAGES) {
    res.status(400).json({
      error: `Conversation history exceeds the maximum limit of ${MAX_HISTORY_MESSAGES} messages.`,
      code: 'HISTORY_TOO_LONG',
    });
    return;
  }

  const validatedMessages: IncomingChatMessage[] = [];
  for (const item of body.messages) {
    if (!item || typeof item !== 'object') {
      res.status(400).json({ error: 'Malformed message entry.', code: 'INVALID_INPUT' });
      return;
    }
    const candidate = item as { role?: unknown; content?: unknown };
    if (candidate.role !== 'user' && candidate.role !== 'assistant') {
      res.status(400).json({ error: 'Invalid message role.', code: 'INVALID_INPUT' });
      return;
    }
    if (typeof candidate.content !== 'string' || !candidate.content.trim()) {
      res.status(400).json({ error: 'Message content must be a non-empty string.', code: 'INVALID_INPUT' });
      return;
    }
    if (candidate.content.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({
        error: `Message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters.`,
        code: 'MESSAGE_TOO_LONG',
      });
      return;
    }
    validatedMessages.push({
      role: candidate.role,
      content: candidate.content.trim(),
    });
  }

  if (validatedMessages[validatedMessages.length - 1].role !== 'user') {
    res.status(400).json({
      error: 'The latest message in the conversation must be from the user.',
      code: 'INVALID_INPUT',
    });
    return;
  }

  const sessionId =
    typeof body.sessionId === 'string' && /^[a-zA-Z0-9_-]{6,80}$/.test(body.sessionId)
      ? body.sessionId
      : undefined;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const keepAliveTimer = setInterval(() => {
    if (!res.writableEnded && !abortController.signal.aborted) {
      res.write(': keepalive\n\n');
    }
  }, 10_000);

  const sendEvent = (payload: Record<string, unknown>) => {
    if (res.writableEnded || abortController.signal.aborted) {
      return;
    }
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    await streamJarvisChat({
      messages: validatedMessages,
      sessionId,
      signal: abortController.signal,
      callbacks: {
        onStatus: (message, query) => {
          sendEvent({ type: 'status', message, ...(query ? { query } : {}) });
        },
        onSources: (sources, query) => {
          sendEvent({ type: 'sources', sources, query });
        },
        onDelta: (text) => {
          sendEvent({ type: 'delta', text });
        },
        onDone: ({ model }) => {
          sendEvent({ type: 'done', model });
        },
        onError: (message, code) => {
          sendEvent({ type: 'error', message, code });
        },
      },
    });
  } finally {
    clearInterval(keepAliveTimer);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

import { GoogleGenAI } from '@google/genai';
import { DEFAULT_GEMINI_MODEL, JARVIS_SYSTEM_PROMPT } from './constants.ts';
import { executeWebSearch, type SearchResultItem } from './search.ts';

export interface IncomingChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatStreamCallbacks {
  onStatus: (message: string, query?: string) => void;
  onSources: (sources: SearchResultItem[], query: string) => void;
  onDelta: (text: string) => void;
  onDone: (meta: { model: string }) => void;
  onError: (message: string, code: string) => void;
}

const WEB_SEARCH_TOOL = [
  {
    type: 'function' as const,
    name: 'web_search',
    description:
      'Search the live web using SearchAPI for current events, breaking news, recent AI or technology developments, live business or market facts, recent statistics, or any information requiring real-time verification. Do not invoke for casual conversation or timeless knowledge.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'A concise, focused Google search query.',
        },
      },
      required: ['query'],
    },
  },
];

// Session chaining map: sessionId -> last Gemini interaction ID.
const sessionInteractions = new Map<string, { interactionId: string; lastUsed: number }>();

function pruneSessions() {
  if (sessionInteractions.size <= 150) return;
  const now = Date.now();
  for (const [key, entry] of sessionInteractions.entries()) {
    if (now - entry.lastUsed > 1000 * 60 * 60 * 6) {
      sessionInteractions.delete(key);
    }
  }
}

const VALID_GEMINI_MODEL_RE = /^gemini-[a-z0-9][a-z0-9._-]{1,60}$/i;

function cleanEnvValue(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

export function getGeminiModelInfo(): { model: string; ignoredInvalidOverride: boolean } {
  const configured = cleanEnvValue(process.env.GEMINI_MODEL);
  if (!configured) {
    return { model: DEFAULT_GEMINI_MODEL, ignoredInvalidOverride: false };
  }
  if (!VALID_GEMINI_MODEL_RE.test(configured)) {
    return { model: DEFAULT_GEMINI_MODEL, ignoredInvalidOverride: true };
  }
  return { model: configured, ignoredInvalidOverride: false };
}

export function getGeminiModel(): string {
  return getGeminiModelInfo().model;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGenerationConfig(model: string) {
  if (model === 'gemini-3.5-flash-lite') {
    return { thinking_level: 'minimal' as const };
  }
  if (model.startsWith('gemini-4-') || model.startsWith('gemini-3')) {
    return { thinking_level: 'low' as const };
  }
  return undefined;
}

export function classifyGeminiError(err: unknown): { message: string; code: string; status: number } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (raw === 'GEMINI_API_KEY_MISSING' || lower.includes('api key not valid') || lower.includes('api_key_invalid')) {
    return {
      message:
        'Gemini API key is missing or invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
      code: 'INVALID_API_KEY',
      status: 401,
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      message:
        'Access to the Gemini API was denied. Please check your GEMINI_API_KEY permissions in Settings > Secrets.',
      code: 'PERMISSION_DENIED',
      status: 403,
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    return {
      message:
        'Gemini API quota has been exhausted. Please wait briefly or verify billing tier in Settings > Secrets.',
      code: 'QUOTA_EXHAUSTED',
      status: 429,
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      message: `Configured Gemini model (${getGeminiModel()}) was not found. Check GEMINI_MODEL configuration.`,
      code: 'MODEL_NOT_FOUND',
      status: 404,
    };
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return {
      message: 'The Gemini request timed out. Please try again.',
      code: 'TIMEOUT',
      status: 504,
    };
  }
  return {
    message: 'Gemini encountered an unexpected error while generating a response.',
    code: 'GEMINI_ERROR',
    status: 502,
  };
}

function buildContextPrompt(messages: IncomingChatMessage[]): string {
  const latest = messages[messages.length - 1];
  if (messages.length <= 1) {
    return latest.content;
  }

  const prior = messages.slice(0, -1).slice(-16);
  const transcript = prior
    .map((m) => `${m.role === 'user' ? 'User' : 'JARVIS'}: ${m.content}`)
    .join('\n');

  return `Conversation context so far:\n${transcript}\n\nLatest user message:\n${latest.content}`;
}

export async function streamJarvisChat(params: {
  messages: IncomingChatMessage[];
  sessionId?: string;
  signal: AbortSignal;
  callbacks: ChatStreamCallbacks;
}): Promise<void> {
  const { messages, sessionId, signal, callbacks } = params;
  const ai = getGeminiClient();
  const model = getGeminiModel();
  const generationConfig = getGenerationConfig(model);
  const latestUserMessage = messages[messages.length - 1].content;

  pruneSessions();

  const existingSession = sessionId ? sessionInteractions.get(sessionId) : undefined;
  let previousInteractionId =
    existingSession && messages.length > 1 ? existingSession.interactionId : undefined;

  const runInteractionStream = async (
    input: unknown,
    prevId?: string
  ): Promise<{
    interactionId: string;
    status: string;
    functionCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
    emittedText: boolean;
  }> => {
    const stream = await ai.interactions.create({
      model,
      input: input as Parameters<typeof ai.interactions.create>[0]['input'],
      ...(prevId ? { previous_interaction_id: prevId } : {}),
      system_instruction: `${JARVIS_SYSTEM_PROMPT}\n\nCurrent server date (UTC): ${new Date().toISOString().slice(0, 10)}.`,
      tools: WEB_SEARCH_TOOL,
      ...(generationConfig ? { generation_config: generationConfig } : {}),
      stream: true,
    });

    let interactionId = '';
    let status = '';
    let emittedText = false;
    const functionCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> =
      [];
    const seenCallIds = new Set<string>();
    const activeCallsByIndex = new Map<
      number,
      { id: string; name: string; rawArgs: string; initialArgs: Record<string, unknown> }
    >();

    const finalizeCallAtIndex = (idx: number) => {
      const entry = activeCallsByIndex.get(idx);
      if (!entry) return;
      activeCallsByIndex.delete(idx);
      if (seenCallIds.has(entry.id)) return;
      seenCallIds.add(entry.id);

      let parsedArgs: Record<string, unknown> = { ...entry.initialArgs };
      if (entry.rawArgs.trim()) {
        try {
          const parsed = JSON.parse(entry.rawArgs);
          if (parsed && typeof parsed === 'object') {
            parsedArgs = parsed as Record<string, unknown>;
          }
        } catch {
          // Keep initialArgs if streamed JSON fragment was incomplete.
        }
      }

      functionCalls.push({
        id: entry.id,
        name: entry.name,
        arguments: parsedArgs,
      });
    };

    for await (const event of stream) {
      if (signal.aborted) {
        break;
      }

      if (
        (event.event_type === 'interaction.created' ||
          event.event_type === 'interaction.completed') &&
        'interaction' in event &&
        event.interaction?.id
      ) {
        interactionId = event.interaction.id;
        if ('status' in event.interaction && typeof event.interaction.status === 'string') {
          status = event.interaction.status;
        }
      }

      if (event.event_type === 'step.start' && 'step' in event) {
        const idx = typeof event.index === 'number' ? event.index : -1;
        const step = event.step as {
          type?: string;
          id?: string;
          name?: string;
          arguments?: Record<string, unknown>;
        };
        if (step.type === 'function_call' && step.id && step.name && idx >= 0) {
          activeCallsByIndex.set(idx, {
            id: step.id,
            name: step.name,
            rawArgs: '',
            initialArgs: (step.arguments ?? {}) as Record<string, unknown>,
          });
        }
      }

      if (event.event_type === 'step.delta' && 'delta' in event) {
        const idx = typeof event.index === 'number' ? event.index : -1;
        const delta = event.delta as {
          type?: string;
          text?: string;
          arguments?: string | Record<string, unknown>;
        };
        if (delta.type === 'text' && delta.text) {
          emittedText = true;
          callbacks.onDelta(delta.text);
        } else if (delta.type === 'arguments_delta' && idx >= 0) {
          const entry = activeCallsByIndex.get(idx);
          if (entry) {
            if (typeof delta.arguments === 'string') {
              entry.rawArgs += delta.arguments;
            } else if (delta.arguments && typeof delta.arguments === 'object') {
              entry.initialArgs = { ...entry.initialArgs, ...delta.arguments };
            }
          }
        }
      }

      if (event.event_type === 'step.stop' && 'index' in event && typeof event.index === 'number') {
        finalizeCallAtIndex(event.index);
      }

      if (event.event_type === 'interaction.completed' && 'interaction' in event) {
        const steps = (event.interaction.steps ?? []) as Array<{
          type?: string;
          id?: string;
          name?: string;
          arguments?: Record<string, unknown>;
        }>;

        for (const step of steps) {
          if (step.type === 'function_call' && step.id && step.name && !seenCallIds.has(step.id)) {
            seenCallIds.add(step.id);
            functionCalls.push({
              id: step.id,
              name: step.name,
              arguments: (step.arguments ?? {}) as Record<string, unknown>,
            });
          }
        }
      }
    }

    // Flush any function calls that did not receive an explicit step.stop event.
    for (const idx of Array.from(activeCallsByIndex.keys())) {
      finalizeCallAtIndex(idx);
    }

    return { interactionId, status, functionCalls, emittedText };
  };

  try {
    let firstPass: {
      interactionId: string;
      status: string;
      functionCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
      emittedText: boolean;
    };

    try {
      const initialInput = previousInteractionId
        ? latestUserMessage
        : buildContextPrompt(messages);
      firstPass = await runInteractionStream(initialInput, previousInteractionId);
    } catch (err) {
      // If a chained previous_interaction_id expired, transparently retry with inline context.
      if (previousInteractionId) {
        if (sessionId) sessionInteractions.delete(sessionId);
        previousInteractionId = undefined;
        firstPass = await runInteractionStream(buildContextPrompt(messages), undefined);
      } else {
        throw err;
      }
    }

    if (signal.aborted) {
      return;
    }

    let finalInteractionId = firstPass.interactionId;
    let finalStatus = firstPass.status;
    let totalEmittedText = firstPass.emittedText;

    // Handle tool calls (max 2 tool rounds to prevent runaway loops).
    let pendingCalls = firstPass.functionCalls;
    let rounds = 0;

    while (pendingCalls.length > 0 && rounds < 2 && !signal.aborted) {
      rounds += 1;
      const resultSteps: Array<{
        type: 'function_result';
        call_id: string;
        name: string;
        result: string;
      }> = [];

      for (const call of pendingCalls) {
        if (call.name === 'web_search') {
          const query =
            typeof call.arguments?.query === 'string' && call.arguments.query.trim()
              ? call.arguments.query.trim()
              : latestUserMessage;

          callbacks.onStatus(`Searching real-time web for "${query}"`, query);
          const searchResult = await executeWebSearch(query, 5);

          if (searchResult.ok && searchResult.results.length > 0) {
            callbacks.onSources(searchResult.results, searchResult.query);
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({
                ok: true,
                query: searchResult.query,
                answerBox: searchResult.answerBox,
                results: searchResult.results.map((r) => ({
                  title: r.title,
                  url: r.url,
                  snippet: r.snippet,
                  source: r.source,
                  date: r.date,
                })),
              }),
            });
          } else {
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({
                ok: false,
                query: searchResult.query,
                error:
                  searchResult.error ||
                  'No live search results could be retrieved. Inform the user honestly that current information could not be verified.',
              }),
            });
          }
        } else {
          resultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({
              ok: false,
              error: `Tool "${call.name}" is not implemented.`,
            }),
          });
        }
      }

      if (signal.aborted) {
        return;
      }

      callbacks.onStatus('Synthesizing verified findings...');
      const nextPass = await runInteractionStream(resultSteps, finalInteractionId || undefined);
      if (nextPass.interactionId) {
        finalInteractionId = nextPass.interactionId;
      }
      finalStatus = nextPass.status;
      totalEmittedText = totalEmittedText || nextPass.emittedText;
      pendingCalls = nextPass.functionCalls;
    }

    if (sessionId) {
      if (finalInteractionId && finalStatus === 'completed' && totalEmittedText) {
        sessionInteractions.set(sessionId, {
          interactionId: finalInteractionId,
          lastUsed: Date.now(),
        });
      } else {
        // Never keep an incomplete or requires_action interaction chained to the session.
        sessionInteractions.delete(sessionId);
      }
    }

    if (!signal.aborted) {
      callbacks.onDone({ model });
    }
  } catch (err) {
    if (signal.aborted) {
      return;
    }
    const classified = classifyGeminiError(err);
    callbacks.onError(classified.message, classified.code);
  }
}

export async function testGeminiConnection(): Promise<{
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  message: string;
  latencyMs?: number;
  details?: string;
}> {
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  const { model, ignoredInvalidOverride } = getGeminiModelInfo();
  const modelNote = ignoredInvalidOverride
    ? `Model: ${model} (invalid GEMINI_MODEL ignored)`
    : `Model: ${model}`;

  if (!apiKey) {
    return {
      status: 'DISCONNECTED',
      message: 'GEMINI_API_KEY is not configured in server environment.',
      details: modelNote,
    };
  }

  const startedAt = Date.now();
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model,
      input: 'Respond with the single word: ONLINE',
      ...(getGenerationConfig(model) ? { generation_config: getGenerationConfig(model) } : {}),
      store: false,
    });

    const latencyMs = Date.now() - startedAt;
    const reply = interaction.output_text?.trim();

    if (!reply) {
      return {
        status: 'ERROR',
        message: 'Gemini responded without text output.',
        latencyMs,
        details: modelNote,
      };
    }

    return {
      status: 'CONNECTED',
      message: ignoredInvalidOverride
        ? 'Google Gemini API verified (fell back to default model because GEMINI_MODEL was not a valid model ID).'
        : 'Google Gemini API verified with live inference response.',
      latencyMs,
      details: modelNote,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const classified = classifyGeminiError(err);
    return {
      status: 'ERROR',
      message: classified.message,
      latencyMs,
      details: modelNote,
    };
  }
}

import { Router } from 'express';
import { createRateLimiter } from '../lib/rate-limit.ts';
import { synthesizeWithElevenLabs } from '../lib/speech.ts';

export const speechRouter = Router();

const speechLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'speech',
});

speechRouter.post('/', speechLimiter, async (req, res) => {
  const body = req.body as { text?: unknown };

  if (typeof body?.text !== 'string' || !body.text.trim()) {
    res.status(400).json({
      error: 'Text is required for speech synthesis.',
      code: 'INVALID_INPUT',
      fallbackRecommended: false,
    });
    return;
  }

  const result = await synthesizeWithElevenLabs(body.text);

  if (!result.ok || !result.audioBuffer) {
    res.status(result.statusCode).json({
      error: result.error || 'Speech synthesis failed.',
      code: result.code || 'SYNTHESIS_ERROR',
      fallbackRecommended: true,
    });
    return;
  }

  res.setHeader('Content-Type', result.contentType || 'audio/mpeg');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(result.audioBuffer.byteLength));
  res.status(200).send(result.audioBuffer);
});

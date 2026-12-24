import { Router } from 'express';
import { testGeminiConnection } from '../lib/gemini.ts';
import { createRateLimiter } from '../lib/rate-limit.ts';
import { testSearchApiConnection } from '../lib/search.ts';
import { testElevenLabsConnection } from '../lib/speech.ts';

export const diagnosticsRouter = Router();

const diagnosticsLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'diagnostics',
});

diagnosticsRouter.get('/test-gemini', diagnosticsLimiter, async (_req, res) => {
  const result = await testGeminiConnection();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    service: 'gemini',
    label: 'Google Gemini API',
    checkedAt: Date.now(),
    ...result,
  });
});

diagnosticsRouter.get('/test-elevenlabs', diagnosticsLimiter, async (_req, res) => {
  const result = await testElevenLabsConnection();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    service: 'elevenlabs',
    label: 'ElevenLabs Voice API',
    checkedAt: Date.now(),
    ...result,
  });
});

diagnosticsRouter.get('/test-search', diagnosticsLimiter, async (_req, res) => {
  const result = await testSearchApiConnection();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    service: 'search',
    label: 'SearchAPI Web Search',
    checkedAt: Date.now(),
    ...result,
  });
});

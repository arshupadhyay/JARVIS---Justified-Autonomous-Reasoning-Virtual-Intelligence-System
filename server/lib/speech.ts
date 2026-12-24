import { DEFAULT_ELEVENLABS_VOICE_ID, MAX_SPEECH_CHARS, UPSTREAM_TIMEOUT_MS } from './constants.ts';

export function cleanTextForSpeechServer(rawText: string, maxChars = 500): string {
  let cleaned = rawText
    // Remove fenced code blocks completely so they are not read aloud verbatim.
    .replace(/```[\s\S]*?```/g, ' ')
    // Replace markdown links [label](url) with just the readable label.
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    // Remove bare URLs.
    .replace(/https?:\/\/\S+/g, '')
    // Strip inline markdown formatting symbols while keeping words and punctuation.
    .replace(/[`*_~#>]+/g, '')
    // Collapse bullet markers into clean pauses.
    .replace(/^\s*[-+•]\s+/gm, '')
    // Collapse whitespace.
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) {
    return cleaned;
  }

  const slice = cleaned.slice(0, maxChars);
  const sentenceEnd = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? ')
  );

  if (sentenceEnd >= Math.floor(maxChars * 0.55)) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }

  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trim();
}

export interface ElevenLabsSpeechResult {
  ok: boolean;
  audioBuffer?: Buffer;
  contentType?: string;
  error?: string;
  code?: string;
  statusCode: number;
}

const PREMADE_FALLBACK_VOICES = [
  DEFAULT_ELEVENLABS_VOICE_ID, // George (British, warm & articulate)
  'onwK4e9ZLuTAKqWW03F9', // Daniel (British, authoritative)
  'nPczCjzI2devNBz1zQrb', // Brian (Deep, composed)
];

function cleanEnvValue(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

async function requestElevenLabsAudio(
  apiKey: string,
  voiceId: string,
  cleanedText: string
): Promise<{
  ok: boolean;
  audioBuffer?: Buffer;
  contentType?: string;
  detail?: string;
  status: number;
  isVoiceRestriction?: boolean;
}> {
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: cleanedText,
      model_id: 'eleven_flash_v2_5',
      voice_settings: {
        stability: 0.55,
        similarity_boost: 0.78,
        style: 0.15,
        use_speaker_boost: true,
      },
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    let statusTag = '';
    try {
      const errJson = (await response.json()) as {
        detail?: string | { message?: string; status?: string };
      };
      if (typeof errJson.detail === 'string') {
        detail = errJson.detail;
      } else if (errJson.detail?.message) {
        detail = errJson.detail.message;
        statusTag = errJson.detail.status || '';
      }
    } catch {
      // Ignore body parse error.
    }

    const lower = `${detail} ${statusTag}`.toLowerCase();
    const isVoiceRestriction =
      lower.includes('library voice') ||
      lower.includes('paid_plan_required') ||
      lower.includes('voice_not_found') ||
      response.status === 402 ||
      response.status === 404;

    return { ok: false, detail, status: response.status, isVoiceRestriction };
  }

  const arrayBuf = await response.arrayBuffer();
  if (arrayBuf.byteLength === 0) {
    return { ok: false, detail: 'Empty audio stream', status: 502 };
  }

  return {
    ok: true,
    audioBuffer: Buffer.from(arrayBuf),
    contentType: response.headers.get('content-type') || 'audio/mpeg',
    status: 200,
  };
}

export async function synthesizeWithElevenLabs(rawText: string): Promise<ElevenLabsSpeechResult> {
  const apiKey = cleanEnvValue(process.env.ELEVENLABS_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      error: 'ElevenLabs API key is not configured.',
      code: 'NOT_CONFIGURED',
      statusCode: 503,
    };
  }

  const cleanedText = cleanTextForSpeechServer(rawText.slice(0, MAX_SPEECH_CHARS * 2), 500);
  if (!cleanedText) {
    return {
      ok: false,
      error: 'No speakable text provided after sanitization.',
      code: 'EMPTY_TEXT',
      statusCode: 400,
    };
  }

  const configuredVoiceId = cleanEnvValue(process.env.ELEVENLABS_VOICE_ID).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const candidateVoices = [
    ...(configuredVoiceId ? [configuredVoiceId] : []),
    ...PREMADE_FALLBACK_VOICES.filter((v) => v !== configuredVoiceId),
  ];

  try {
    let lastError = 'ElevenLabs synthesis failed.';
    let lastStatus = 502;

    for (let i = 0; i < candidateVoices.length; i++) {
      const voiceId = candidateVoices[i];
      const attempt = await requestElevenLabsAudio(apiKey, voiceId, cleanedText);
      if (attempt.ok && attempt.audioBuffer) {
        return {
          ok: true,
          audioBuffer: attempt.audioBuffer,
          contentType: attempt.contentType,
          statusCode: 200,
        };
      }

      lastError = `ElevenLabs synthesis failed (${attempt.detail || `HTTP ${attempt.status}`}).`;
      lastStatus = attempt.status;

      // Only retry with premade fallback voices when the failure is voice-specific.
      if (!attempt.isVoiceRestriction) {
        break;
      }
    }

    return {
      ok: false,
      error: lastError,
      code: lastStatus === 401 || lastStatus === 403 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR',
      statusCode: 502,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      ok: false,
      error: isTimeout
        ? 'ElevenLabs synthesis timed out.'
        : 'Unable to reach ElevenLabs TTS service.',
      code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      statusCode: 504,
    };
  }
}

export async function testElevenLabsConnection(): Promise<{
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  message: string;
  latencyMs?: number;
  details?: string;
}> {
  const apiKey = cleanEnvValue(process.env.ELEVENLABS_API_KEY);
  if (!apiKey) {
    return {
      status: 'DISCONNECTED',
      message: 'ELEVENLABS_API_KEY is not configured in server environment.',
    };
  }

  const startedAt = Date.now();
  try {
    const response = await fetch('https://api.elevenlabs.io/v1/user', {
      method: 'GET',
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(12_000),
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      return {
        status: 'ERROR',
        message:
          response.status === 401
            ? 'Invalid ElevenLabs API key.'
            : `ElevenLabs returned HTTP ${response.status}.`,
        latencyMs,
      };
    }

    const data = (await response.json()) as {
      subscription?: {
        tier?: string;
        character_count?: number;
        character_limit?: number;
      };
    };

    const tier = data.subscription?.tier;
    const remaining =
      typeof data.subscription?.character_limit === 'number' &&
      typeof data.subscription?.character_count === 'number'
        ? Math.max(0, data.subscription.character_limit - data.subscription.character_count)
        : undefined;

    const voiceId = cleanEnvValue(process.env.ELEVENLABS_VOICE_ID) || DEFAULT_ELEVENLABS_VOICE_ID;
    const detailsParts = [`Voice: ${voiceId}`];
    if (tier) detailsParts.push(`Tier: ${tier}`);
    if (typeof remaining === 'number') {
      detailsParts.push(`${remaining.toLocaleString()} chars left`);
    }

    return {
      status: 'CONNECTED',
      message:
        tier === 'free' && voiceId !== DEFAULT_ELEVENLABS_VOICE_ID
          ? 'ElevenLabs authenticated (free tier automatically uses premade voice if a custom library voice is restricted).'
          : 'ElevenLabs neural voice engine authenticated.',
      latencyMs,
      details: detailsParts.join(' · '),
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      status: 'ERROR',
      message: isTimeout
        ? 'ElevenLabs connectivity test timed out.'
        : 'Unable to reach ElevenLabs API.',
      latencyMs,
    };
  }
}

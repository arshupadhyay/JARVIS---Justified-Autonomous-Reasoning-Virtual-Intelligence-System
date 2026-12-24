import { UPSTREAM_TIMEOUT_MS } from './constants.ts';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
  date?: string;
}

export interface WebSearchResponse {
  ok: boolean;
  query: string;
  results: SearchResultItem[];
  answerBox?: string;
  error?: string;
  code?: string;
}

export function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function cleanEnvValue(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

export async function executeWebSearch(query: string, numResults = 5): Promise<WebSearchResponse> {
  const cleanedQuery = query.trim().slice(0, 300);
  if (!cleanedQuery) {
    return {
      ok: false,
      query: '',
      results: [],
      error: 'Search query was empty.',
      code: 'INVALID_QUERY',
    };
  }

  const apiKey = cleanEnvValue(process.env.SEARCHAPI_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      query: cleanedQuery,
      results: [],
      error: 'SearchAPI is not configured (SEARCHAPI_API_KEY is missing).',
      code: 'NOT_CONFIGURED',
    };
  }

  const url = new URL('https://www.searchapi.io/api/v1/search');
  url.searchParams.set('engine', 'google');
  url.searchParams.set('q', cleanedQuery);
  url.searchParams.set('num', String(Math.min(Math.max(numResults, 1), 8)));

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errBody = (await response.json()) as { error?: string; message?: string };
        if (errBody.error || errBody.message) {
          detail = errBody.error || errBody.message || detail;
        }
      } catch {
        // Ignore JSON parse failures on non-JSON error responses.
      }
      const isAuth =
        response.status === 401 ||
        response.status === 403 ||
        detail.toLowerCase().includes('invalid api key');
      return {
        ok: false,
        query: cleanedQuery,
        results: [],
        error: isAuth
          ? 'SearchAPI rejected SEARCHAPI_API_KEY (Invalid API key). Verify your key from searchapi.io in Settings > Secrets.'
          : `SearchAPI request failed (${detail}).`,
        code: isAuth ? 'AUTH_ERROR' : 'UPSTREAM_ERROR',
      };
    }

    const payload = (await response.json()) as {
      answer_box?: { answer?: string; snippet?: string; title?: string };
      knowledge_graph?: { title?: string; description?: string };
      organic_results?: Array<{
        title?: string;
        link?: string;
        snippet?: string;
        source?: string;
        date?: string;
      }>;
    };

    const results: SearchResultItem[] = [];
    for (const item of payload.organic_results ?? []) {
      if (!isSafeHttpUrl(item.link)) {
        continue;
      }
      results.push({
        title: (item.title || 'Untitled result').trim(),
        url: item.link.trim(),
        snippet: item.snippet?.trim(),
        source: item.source?.trim(),
        date: item.date?.trim(),
      });
      if (results.length >= numResults) {
        break;
      }
    }

    const answerBox =
      payload.answer_box?.answer ||
      payload.answer_box?.snippet ||
      payload.knowledge_graph?.description ||
      undefined;

    return {
      ok: true,
      query: cleanedQuery,
      results,
      answerBox,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      ok: false,
      query: cleanedQuery,
      results: [],
      error: isTimeout
        ? 'SearchAPI timed out before returning live results.'
        : 'Unable to reach SearchAPI due to a network interruption.',
      code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  }
}

export async function testSearchApiConnection(): Promise<{
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  message: string;
  latencyMs?: number;
  details?: string;
}> {
  const apiKey = cleanEnvValue(process.env.SEARCHAPI_API_KEY);
  if (!apiKey) {
    return {
      status: 'DISCONNECTED',
      message: 'SEARCHAPI_API_KEY is not configured in server environment.',
    };
  }

  const startedAt = Date.now();
  const result = await executeWebSearch('current UTC time', 1);
  const latencyMs = Date.now() - startedAt;

  if (result.ok) {
    return {
      status: 'CONNECTED',
      message: 'SearchAPI real-time Google search responded normally.',
      latencyMs,
      details: `${result.results.length} live result returned`,
    };
  }

  return {
    status: 'ERROR',
    message: result.error || 'SearchAPI connectivity check failed.',
    latencyMs,
  };
}

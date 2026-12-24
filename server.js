// server.ts
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// server/routes/chat.ts
import { Router } from "express";

// server/lib/constants.ts
var DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
var DEFAULT_ELEVENLABS_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
var MAX_HISTORY_MESSAGES = 30;
var MAX_MESSAGE_CHARS = 4e3;
var MAX_SPEECH_CHARS = 600;
var UPSTREAM_TIMEOUT_MS = 2e4;
var JARVIS_SYSTEM_PROMPT = `You are JARVIS, an advanced personal AI assistant inspired by Tony Stark's laboratory assistant.

IDENTITY & PERSONALITY:
- Intelligent, analytical, composed, and articulate.
- Professional and respectful, with subtle dry wit only when naturally appropriate.
- Confident without arrogance, calm under pressure, and proactively helpful.

RESPONSE RULES:
- Default to 1 to 3 concise, direct sentences optimized for natural spoken delivery.
- Expand with structured detail only when the user explicitly requests a thorough explanation, breakdown, or list.
- Never open with generic chatbot phrases such as "As an AI language model" or "Sure, I can help with that."
- Maintain conversational context across turns and avoid repeating information you have already given.
- Use clean, natural conversational language without unnecessary Markdown formatting or raw URLs in spoken sentences.
- Never pretend to execute physical, system, or external actions that were not actually performed.

REAL-TIME WEB SEARCH DISCIPLINE:
- You have access to the \`web_search\` tool backed by SearchAPI.
- Invoke \`web_search\` ONLY when the request requires current events, latest developments, recent AI/technology news, live business or market information, recent statistics, or facts needing real-time verification.
- Do NOT call \`web_search\` for general conversation, timeless knowledge, coding questions, or simple reasoning.
- When \`web_search\` returns results, synthesize them accurately and concisely without inventing details.
- If \`web_search\` fails or is unavailable, state clearly and calmly that current information could not be verified at the moment; never fabricate search results or pretend data was retrieved.`;

// server/lib/gemini.ts
import { GoogleGenAI } from "@google/genai";

// server/lib/search.ts
function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function cleanEnvValue(value) {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
async function executeWebSearch(query, numResults = 5) {
  const cleanedQuery = query.trim().slice(0, 300);
  if (!cleanedQuery) {
    return {
      ok: false,
      query: "",
      results: [],
      error: "Search query was empty.",
      code: "INVALID_QUERY"
    };
  }
  const apiKey = cleanEnvValue(process.env.SEARCHAPI_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      query: cleanedQuery,
      results: [],
      error: "SearchAPI is not configured (SEARCHAPI_API_KEY is missing).",
      code: "NOT_CONFIGURED"
    };
  }
  const url = new URL("https://www.searchapi.io/api/v1/search");
  url.searchParams.set("engine", "google");
  url.searchParams.set("q", cleanedQuery);
  url.searchParams.set("num", String(Math.min(Math.max(numResults, 1), 8)));
  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errBody = await response.json();
        if (errBody.error || errBody.message) {
          detail = errBody.error || errBody.message || detail;
        }
      } catch {
      }
      const isAuth = response.status === 401 || response.status === 403 || detail.toLowerCase().includes("invalid api key");
      return {
        ok: false,
        query: cleanedQuery,
        results: [],
        error: isAuth ? "SearchAPI rejected SEARCHAPI_API_KEY (Invalid API key). Verify your key from searchapi.io in Settings > Secrets." : `SearchAPI request failed (${detail}).`,
        code: isAuth ? "AUTH_ERROR" : "UPSTREAM_ERROR"
      };
    }
    const payload = await response.json();
    const results = [];
    for (const item of payload.organic_results ?? []) {
      if (!isSafeHttpUrl(item.link)) {
        continue;
      }
      results.push({
        title: (item.title || "Untitled result").trim(),
        url: item.link.trim(),
        snippet: item.snippet?.trim(),
        source: item.source?.trim(),
        date: item.date?.trim()
      });
      if (results.length >= numResults) {
        break;
      }
    }
    const answerBox = payload.answer_box?.answer || payload.answer_box?.snippet || payload.knowledge_graph?.description || void 0;
    return {
      ok: true,
      query: cleanedQuery,
      results,
      answerBox
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      ok: false,
      query: cleanedQuery,
      results: [],
      error: isTimeout ? "SearchAPI timed out before returning live results." : "Unable to reach SearchAPI due to a network interruption.",
      code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR"
    };
  }
}
async function testSearchApiConnection() {
  const apiKey = cleanEnvValue(process.env.SEARCHAPI_API_KEY);
  if (!apiKey) {
    return {
      status: "DISCONNECTED",
      message: "SEARCHAPI_API_KEY is not configured in server environment."
    };
  }
  const startedAt = Date.now();
  const result = await executeWebSearch("current UTC time", 1);
  const latencyMs = Date.now() - startedAt;
  if (result.ok) {
    return {
      status: "CONNECTED",
      message: "SearchAPI real-time Google search responded normally.",
      latencyMs,
      details: `${result.results.length} live result returned`
    };
  }
  return {
    status: "ERROR",
    message: result.error || "SearchAPI connectivity check failed.",
    latencyMs
  };
}

// server/lib/gemini.ts
var WEB_SEARCH_TOOL = [
  {
    type: "function",
    name: "web_search",
    description: "Search the live web using SearchAPI for current events, breaking news, recent AI or technology developments, live business or market facts, recent statistics, or any information requiring real-time verification. Do not invoke for casual conversation or timeless knowledge.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "A concise, focused Google search query."
        }
      },
      required: ["query"]
    }
  }
];
var sessionInteractions = /* @__PURE__ */ new Map();
function pruneSessions() {
  if (sessionInteractions.size <= 150) return;
  const now = Date.now();
  for (const [key, entry] of sessionInteractions.entries()) {
    if (now - entry.lastUsed > 1e3 * 60 * 60 * 6) {
      sessionInteractions.delete(key);
    }
  }
}
var VALID_GEMINI_MODEL_RE = /^gemini-[a-z0-9][a-z0-9._-]{1,60}$/i;
function cleanEnvValue2(value) {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
function getGeminiModelInfo() {
  const configured = cleanEnvValue2(process.env.GEMINI_MODEL);
  if (!configured) {
    return { model: DEFAULT_GEMINI_MODEL, ignoredInvalidOverride: false };
  }
  if (!VALID_GEMINI_MODEL_RE.test(configured)) {
    return { model: DEFAULT_GEMINI_MODEL, ignoredInvalidOverride: true };
  }
  return { model: configured, ignoredInvalidOverride: false };
}
function getGeminiModel() {
  return getGeminiModelInfo().model;
}
function getGeminiClient() {
  const apiKey = cleanEnvValue2(process.env.GEMINI_API_KEY);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function getGenerationConfig(model) {
  if (model === "gemini-3.5-flash-lite") {
    return { thinking_level: "minimal" };
  }
  if (model.startsWith("gemini-4-") || model.startsWith("gemini-3")) {
    return { thinking_level: "low" };
  }
  return void 0;
}
function classifyGeminiError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (raw === "GEMINI_API_KEY_MISSING" || lower.includes("api key not valid") || lower.includes("api_key_invalid")) {
    return {
      message: "Gemini API key is missing or invalid. Please verify GEMINI_API_KEY in Settings > Secrets.",
      code: "INVALID_API_KEY",
      status: 401
    };
  }
  if (lower.includes("permission_denied") || lower.includes("403")) {
    return {
      message: "Access to the Gemini API was denied. Please check your GEMINI_API_KEY permissions in Settings > Secrets.",
      code: "PERMISSION_DENIED",
      status: 403
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("429")) {
    return {
      message: "Gemini API quota has been exhausted. Please wait briefly or verify billing tier in Settings > Secrets.",
      code: "QUOTA_EXHAUSTED",
      status: 429
    };
  }
  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      message: `Configured Gemini model (${getGeminiModel()}) was not found. Check GEMINI_MODEL configuration.`,
      code: "MODEL_NOT_FOUND",
      status: 404
    };
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return {
      message: "The Gemini request timed out. Please try again.",
      code: "TIMEOUT",
      status: 504
    };
  }
  return {
    message: "Gemini encountered an unexpected error while generating a response.",
    code: "GEMINI_ERROR",
    status: 502
  };
}
function buildContextPrompt(messages) {
  const latest = messages[messages.length - 1];
  if (messages.length <= 1) {
    return latest.content;
  }
  const prior = messages.slice(0, -1).slice(-16);
  const transcript = prior.map((m) => `${m.role === "user" ? "User" : "JARVIS"}: ${m.content}`).join("\n");
  return `Conversation context so far:
${transcript}

Latest user message:
${latest.content}`;
}
async function streamJarvisChat(params) {
  const { messages, sessionId, signal, callbacks } = params;
  const ai = getGeminiClient();
  const model = getGeminiModel();
  const generationConfig = getGenerationConfig(model);
  const latestUserMessage = messages[messages.length - 1].content;
  pruneSessions();
  const existingSession = sessionId ? sessionInteractions.get(sessionId) : void 0;
  let previousInteractionId = existingSession && messages.length > 1 ? existingSession.interactionId : void 0;
  const runInteractionStream = async (input, prevId) => {
    const stream = await ai.interactions.create({
      model,
      input,
      ...prevId ? { previous_interaction_id: prevId } : {},
      system_instruction: `${JARVIS_SYSTEM_PROMPT}

Current server date (UTC): ${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.`,
      tools: WEB_SEARCH_TOOL,
      ...generationConfig ? { generation_config: generationConfig } : {},
      stream: true
    });
    let interactionId = "";
    let status = "";
    let emittedText = false;
    const functionCalls = [];
    const seenCallIds = /* @__PURE__ */ new Set();
    const activeCallsByIndex = /* @__PURE__ */ new Map();
    const finalizeCallAtIndex = (idx) => {
      const entry = activeCallsByIndex.get(idx);
      if (!entry) return;
      activeCallsByIndex.delete(idx);
      if (seenCallIds.has(entry.id)) return;
      seenCallIds.add(entry.id);
      let parsedArgs = { ...entry.initialArgs };
      if (entry.rawArgs.trim()) {
        try {
          const parsed = JSON.parse(entry.rawArgs);
          if (parsed && typeof parsed === "object") {
            parsedArgs = parsed;
          }
        } catch {
        }
      }
      functionCalls.push({
        id: entry.id,
        name: entry.name,
        arguments: parsedArgs
      });
    };
    for await (const event of stream) {
      if (signal.aborted) {
        break;
      }
      if ((event.event_type === "interaction.created" || event.event_type === "interaction.completed") && "interaction" in event && event.interaction?.id) {
        interactionId = event.interaction.id;
        if ("status" in event.interaction && typeof event.interaction.status === "string") {
          status = event.interaction.status;
        }
      }
      if (event.event_type === "step.start" && "step" in event) {
        const idx = typeof event.index === "number" ? event.index : -1;
        const step = event.step;
        if (step.type === "function_call" && step.id && step.name && idx >= 0) {
          activeCallsByIndex.set(idx, {
            id: step.id,
            name: step.name,
            rawArgs: "",
            initialArgs: step.arguments ?? {}
          });
        }
      }
      if (event.event_type === "step.delta" && "delta" in event) {
        const idx = typeof event.index === "number" ? event.index : -1;
        const delta = event.delta;
        if (delta.type === "text" && delta.text) {
          emittedText = true;
          callbacks.onDelta(delta.text);
        } else if (delta.type === "arguments_delta" && idx >= 0) {
          const entry = activeCallsByIndex.get(idx);
          if (entry) {
            if (typeof delta.arguments === "string") {
              entry.rawArgs += delta.arguments;
            } else if (delta.arguments && typeof delta.arguments === "object") {
              entry.initialArgs = { ...entry.initialArgs, ...delta.arguments };
            }
          }
        }
      }
      if (event.event_type === "step.stop" && "index" in event && typeof event.index === "number") {
        finalizeCallAtIndex(event.index);
      }
      if (event.event_type === "interaction.completed" && "interaction" in event) {
        const steps = event.interaction.steps ?? [];
        for (const step of steps) {
          if (step.type === "function_call" && step.id && step.name && !seenCallIds.has(step.id)) {
            seenCallIds.add(step.id);
            functionCalls.push({
              id: step.id,
              name: step.name,
              arguments: step.arguments ?? {}
            });
          }
        }
      }
    }
    for (const idx of Array.from(activeCallsByIndex.keys())) {
      finalizeCallAtIndex(idx);
    }
    return { interactionId, status, functionCalls, emittedText };
  };
  try {
    let firstPass;
    try {
      const initialInput = previousInteractionId ? latestUserMessage : buildContextPrompt(messages);
      firstPass = await runInteractionStream(initialInput, previousInteractionId);
    } catch (err) {
      if (previousInteractionId) {
        if (sessionId) sessionInteractions.delete(sessionId);
        previousInteractionId = void 0;
        firstPass = await runInteractionStream(buildContextPrompt(messages), void 0);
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
    let pendingCalls = firstPass.functionCalls;
    let rounds = 0;
    while (pendingCalls.length > 0 && rounds < 2 && !signal.aborted) {
      rounds += 1;
      const resultSteps = [];
      for (const call of pendingCalls) {
        if (call.name === "web_search") {
          const query = typeof call.arguments?.query === "string" && call.arguments.query.trim() ? call.arguments.query.trim() : latestUserMessage;
          callbacks.onStatus(`Searching real-time web for "${query}"`, query);
          const searchResult = await executeWebSearch(query, 5);
          if (searchResult.ok && searchResult.results.length > 0) {
            callbacks.onSources(searchResult.results, searchResult.query);
            resultSteps.push({
              type: "function_result",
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
                  date: r.date
                }))
              })
            });
          } else {
            resultSteps.push({
              type: "function_result",
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({
                ok: false,
                query: searchResult.query,
                error: searchResult.error || "No live search results could be retrieved. Inform the user honestly that current information could not be verified."
              })
            });
          }
        } else {
          resultSteps.push({
            type: "function_result",
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({
              ok: false,
              error: `Tool "${call.name}" is not implemented.`
            })
          });
        }
      }
      if (signal.aborted) {
        return;
      }
      callbacks.onStatus("Synthesizing verified findings...");
      const nextPass = await runInteractionStream(resultSteps, finalInteractionId || void 0);
      if (nextPass.interactionId) {
        finalInteractionId = nextPass.interactionId;
      }
      finalStatus = nextPass.status;
      totalEmittedText = totalEmittedText || nextPass.emittedText;
      pendingCalls = nextPass.functionCalls;
    }
    if (sessionId) {
      if (finalInteractionId && finalStatus === "completed" && totalEmittedText) {
        sessionInteractions.set(sessionId, {
          interactionId: finalInteractionId,
          lastUsed: Date.now()
        });
      } else {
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
async function testGeminiConnection() {
  const apiKey = cleanEnvValue2(process.env.GEMINI_API_KEY);
  const { model, ignoredInvalidOverride } = getGeminiModelInfo();
  const modelNote = ignoredInvalidOverride ? `Model: ${model} (invalid GEMINI_MODEL ignored)` : `Model: ${model}`;
  if (!apiKey) {
    return {
      status: "DISCONNECTED",
      message: "GEMINI_API_KEY is not configured in server environment.",
      details: modelNote
    };
  }
  const startedAt = Date.now();
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model,
      input: "Respond with the single word: ONLINE",
      ...getGenerationConfig(model) ? { generation_config: getGenerationConfig(model) } : {},
      store: false
    });
    const latencyMs = Date.now() - startedAt;
    const reply = interaction.output_text?.trim();
    if (!reply) {
      return {
        status: "ERROR",
        message: "Gemini responded without text output.",
        latencyMs,
        details: modelNote
      };
    }
    return {
      status: "CONNECTED",
      message: ignoredInvalidOverride ? "Google Gemini API verified (fell back to default model because GEMINI_MODEL was not a valid model ID)." : "Google Gemini API verified with live inference response.",
      latencyMs,
      details: modelNote
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const classified = classifyGeminiError(err);
    return {
      status: "ERROR",
      message: classified.message,
      latencyMs,
      details: modelNote
    };
  }
}

// server/lib/rate-limit.ts
function createRateLimiter(options) {
  const buckets = /* @__PURE__ */ new Map();
  const pruneTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, bucket] of buckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        buckets.delete(key);
      }
    }
  }, Math.max(options.windowMs, 3e4));
  pruneTimer.unref();
  return (req, res, next) => {
    const ip = (typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() : void 0) || req.ip || "unknown";
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const existing = buckets.get(key) ?? { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((t) => t > cutoff);
    if (existing.timestamps.length >= options.maxRequests) {
      const oldest = existing.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: "Rate limit exceeded. Please pause briefly before sending another request.",
        code: "RATE_LIMITED",
        retryAfterSec
      });
      return;
    }
    existing.timestamps.push(now);
    buckets.set(key, existing);
    next();
  };
}

// server/routes/chat.ts
var chatRouter = Router();
var chatLimiter = createRateLimiter({
  windowMs: 6e4,
  maxRequests: 30,
  keyPrefix: "chat"
});
chatRouter.post("/", chatLimiter, async (req, res) => {
  const body = req.body;
  if (!Array.isArray(body?.messages) || body.messages.length === 0) {
    res.status(400).json({
      error: "Request must include a non-empty messages array.",
      code: "INVALID_INPUT"
    });
    return;
  }
  if (body.messages.length > MAX_HISTORY_MESSAGES) {
    res.status(400).json({
      error: `Conversation history exceeds the maximum limit of ${MAX_HISTORY_MESSAGES} messages.`,
      code: "HISTORY_TOO_LONG"
    });
    return;
  }
  const validatedMessages = [];
  for (const item of body.messages) {
    if (!item || typeof item !== "object") {
      res.status(400).json({ error: "Malformed message entry.", code: "INVALID_INPUT" });
      return;
    }
    const candidate = item;
    if (candidate.role !== "user" && candidate.role !== "assistant") {
      res.status(400).json({ error: "Invalid message role.", code: "INVALID_INPUT" });
      return;
    }
    if (typeof candidate.content !== "string" || !candidate.content.trim()) {
      res.status(400).json({ error: "Message content must be a non-empty string.", code: "INVALID_INPUT" });
      return;
    }
    if (candidate.content.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({
        error: `Message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters.`,
        code: "MESSAGE_TOO_LONG"
      });
      return;
    }
    validatedMessages.push({
      role: candidate.role,
      content: candidate.content.trim()
    });
  }
  if (validatedMessages[validatedMessages.length - 1].role !== "user") {
    res.status(400).json({
      error: "The latest message in the conversation must be from the user.",
      code: "INVALID_INPUT"
    });
    return;
  }
  const sessionId = typeof body.sessionId === "string" && /^[a-zA-Z0-9_-]{6,80}$/.test(body.sessionId) ? body.sessionId : void 0;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });
  const keepAliveTimer = setInterval(() => {
    if (!res.writableEnded && !abortController.signal.aborted) {
      res.write(": keepalive\n\n");
    }
  }, 1e4);
  const sendEvent = (payload) => {
    if (res.writableEnded || abortController.signal.aborted) {
      return;
    }
    res.write(`data: ${JSON.stringify(payload)}

`);
  };
  try {
    await streamJarvisChat({
      messages: validatedMessages,
      sessionId,
      signal: abortController.signal,
      callbacks: {
        onStatus: (message, query) => {
          sendEvent({ type: "status", message, ...query ? { query } : {} });
        },
        onSources: (sources, query) => {
          sendEvent({ type: "sources", sources, query });
        },
        onDelta: (text) => {
          sendEvent({ type: "delta", text });
        },
        onDone: ({ model }) => {
          sendEvent({ type: "done", model });
        },
        onError: (message, code) => {
          sendEvent({ type: "error", message, code });
        }
      }
    });
  } finally {
    clearInterval(keepAliveTimer);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// server/routes/diagnostics.ts
import { Router as Router2 } from "express";

// server/lib/speech.ts
function cleanTextForSpeechServer(rawText, maxChars = 500) {
  let cleaned = rawText.replace(/```[\s\S]*?```/g, " ").replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[`*_~#>]+/g, "").replace(/^\s*[-+•]\s+/gm, "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxChars) {
    return cleaned;
  }
  const slice = cleaned.slice(0, maxChars);
  const sentenceEnd = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? ")
  );
  if (sentenceEnd >= Math.floor(maxChars * 0.55)) {
    return slice.slice(0, sentenceEnd + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trim();
}
var PREMADE_FALLBACK_VOICES = [
  DEFAULT_ELEVENLABS_VOICE_ID,
  // George (British, warm & articulate)
  "onwK4e9ZLuTAKqWW03F9",
  // Daniel (British, authoritative)
  "nPczCjzI2devNBz1zQrb"
  // Brian (Deep, composed)
];
function cleanEnvValue3(value) {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
async function requestElevenLabsAudio(apiKey, voiceId, cleanedText) {
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "audio/mpeg"
    },
    body: JSON.stringify({
      text: cleanedText,
      model_id: "eleven_flash_v2_5",
      voice_settings: {
        stability: 0.55,
        similarity_boost: 0.78,
        style: 0.15,
        use_speaker_boost: true
      }
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    let statusTag = "";
    try {
      const errJson = await response.json();
      if (typeof errJson.detail === "string") {
        detail = errJson.detail;
      } else if (errJson.detail?.message) {
        detail = errJson.detail.message;
        statusTag = errJson.detail.status || "";
      }
    } catch {
    }
    const lower = `${detail} ${statusTag}`.toLowerCase();
    const isVoiceRestriction = lower.includes("library voice") || lower.includes("paid_plan_required") || lower.includes("voice_not_found") || response.status === 402 || response.status === 404;
    return { ok: false, detail, status: response.status, isVoiceRestriction };
  }
  const arrayBuf = await response.arrayBuffer();
  if (arrayBuf.byteLength === 0) {
    return { ok: false, detail: "Empty audio stream", status: 502 };
  }
  return {
    ok: true,
    audioBuffer: Buffer.from(arrayBuf),
    contentType: response.headers.get("content-type") || "audio/mpeg",
    status: 200
  };
}
async function synthesizeWithElevenLabs(rawText) {
  const apiKey = cleanEnvValue3(process.env.ELEVENLABS_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      error: "ElevenLabs API key is not configured.",
      code: "NOT_CONFIGURED",
      statusCode: 503
    };
  }
  const cleanedText = cleanTextForSpeechServer(rawText.slice(0, MAX_SPEECH_CHARS * 2), 500);
  if (!cleanedText) {
    return {
      ok: false,
      error: "No speakable text provided after sanitization.",
      code: "EMPTY_TEXT",
      statusCode: 400
    };
  }
  const configuredVoiceId = cleanEnvValue3(process.env.ELEVENLABS_VOICE_ID).replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const candidateVoices = [
    ...configuredVoiceId ? [configuredVoiceId] : [],
    ...PREMADE_FALLBACK_VOICES.filter((v) => v !== configuredVoiceId)
  ];
  try {
    let lastError = "ElevenLabs synthesis failed.";
    let lastStatus = 502;
    for (let i = 0; i < candidateVoices.length; i++) {
      const voiceId = candidateVoices[i];
      const attempt = await requestElevenLabsAudio(apiKey, voiceId, cleanedText);
      if (attempt.ok && attempt.audioBuffer) {
        return {
          ok: true,
          audioBuffer: attempt.audioBuffer,
          contentType: attempt.contentType,
          statusCode: 200
        };
      }
      lastError = `ElevenLabs synthesis failed (${attempt.detail || `HTTP ${attempt.status}`}).`;
      lastStatus = attempt.status;
      if (!attempt.isVoiceRestriction) {
        break;
      }
    }
    return {
      ok: false,
      error: lastError,
      code: lastStatus === 401 || lastStatus === 403 ? "AUTH_ERROR" : "UPSTREAM_ERROR",
      statusCode: 502
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      ok: false,
      error: isTimeout ? "ElevenLabs synthesis timed out." : "Unable to reach ElevenLabs TTS service.",
      code: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
      statusCode: 504
    };
  }
}
async function testElevenLabsConnection() {
  const apiKey = cleanEnvValue3(process.env.ELEVENLABS_API_KEY);
  if (!apiKey) {
    return {
      status: "DISCONNECTED",
      message: "ELEVENLABS_API_KEY is not configured in server environment."
    };
  }
  const startedAt = Date.now();
  try {
    const response = await fetch("https://api.elevenlabs.io/v1/user", {
      method: "GET",
      headers: {
        "xi-api-key": apiKey,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(12e3)
    });
    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      return {
        status: "ERROR",
        message: response.status === 401 ? "Invalid ElevenLabs API key." : `ElevenLabs returned HTTP ${response.status}.`,
        latencyMs
      };
    }
    const data = await response.json();
    const tier = data.subscription?.tier;
    const remaining = typeof data.subscription?.character_limit === "number" && typeof data.subscription?.character_count === "number" ? Math.max(0, data.subscription.character_limit - data.subscription.character_count) : void 0;
    const voiceId = cleanEnvValue3(process.env.ELEVENLABS_VOICE_ID) || DEFAULT_ELEVENLABS_VOICE_ID;
    const detailsParts = [`Voice: ${voiceId}`];
    if (tier) detailsParts.push(`Tier: ${tier}`);
    if (typeof remaining === "number") {
      detailsParts.push(`${remaining.toLocaleString()} chars left`);
    }
    return {
      status: "CONNECTED",
      message: tier === "free" && voiceId !== DEFAULT_ELEVENLABS_VOICE_ID ? "ElevenLabs authenticated (free tier automatically uses premade voice if a custom library voice is restricted)." : "ElevenLabs neural voice engine authenticated.",
      latencyMs,
      details: detailsParts.join(" \xB7 ")
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      status: "ERROR",
      message: isTimeout ? "ElevenLabs connectivity test timed out." : "Unable to reach ElevenLabs API.",
      latencyMs
    };
  }
}

// server/routes/diagnostics.ts
var diagnosticsRouter = Router2();
var diagnosticsLimiter = createRateLimiter({
  windowMs: 6e4,
  maxRequests: 20,
  keyPrefix: "diagnostics"
});
diagnosticsRouter.get("/test-gemini", diagnosticsLimiter, async (_req, res) => {
  const result = await testGeminiConnection();
  res.setHeader("Cache-Control", "no-store");
  res.json({
    service: "gemini",
    label: "Google Gemini API",
    checkedAt: Date.now(),
    ...result
  });
});
diagnosticsRouter.get("/test-elevenlabs", diagnosticsLimiter, async (_req, res) => {
  const result = await testElevenLabsConnection();
  res.setHeader("Cache-Control", "no-store");
  res.json({
    service: "elevenlabs",
    label: "ElevenLabs Voice API",
    checkedAt: Date.now(),
    ...result
  });
});
diagnosticsRouter.get("/test-search", diagnosticsLimiter, async (_req, res) => {
  const result = await testSearchApiConnection();
  res.setHeader("Cache-Control", "no-store");
  res.json({
    service: "search",
    label: "SearchAPI Web Search",
    checkedAt: Date.now(),
    ...result
  });
});

// server/routes/speech.ts
import { Router as Router3 } from "express";
var speechRouter = Router3();
var speechLimiter = createRateLimiter({
  windowMs: 6e4,
  maxRequests: 30,
  keyPrefix: "speech"
});
speechRouter.post("/", speechLimiter, async (req, res) => {
  const body = req.body;
  if (typeof body?.text !== "string" || !body.text.trim()) {
    res.status(400).json({
      error: "Text is required for speech synthesis.",
      code: "INVALID_INPUT",
      fallbackRecommended: false
    });
    return;
  }
  const result = await synthesizeWithElevenLabs(body.text);
  if (!result.ok || !result.audioBuffer) {
    res.status(result.statusCode).json({
      error: result.error || "Speech synthesis failed.",
      code: result.code || "SYNTHESIS_ERROR",
      fallbackRecommended: true
    });
    return;
  }
  res.setHeader("Content-Type", result.contentType || "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", String(result.audioBuffer.byteLength));
  res.status(200).send(result.audioBuffer);
});

// server.ts
var rootDir = path.dirname(fileURLToPath(import.meta.url));
var envLocalPath = path.join(rootDir, ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: false });
}
dotenv.config({ override: false });
async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3e3;
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/chat", chatRouter);
  app.use("/api/speech", speechRouter);
  app.use("/api", diagnosticsRouter);
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found.", code: "NOT_FOUND" });
  });
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(rootDir, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start JARVIS server:", err);
  process.exit(1);
});

# JARVIS — Gemini-Powered AI Personal Assistant

An interactive voice-first personal AI assistant inspired by Tony Stark's JARVIS, combining Google Gemini (`@google/genai` Interactions API), real-time web search via SearchAPI, ElevenLabs neural voice synthesis with automatic Browser Speech Synthesis fallback, Web Speech API wake-word recognition, and a reactive holographic HUD.

## Architecture

- **Frontend**: React 19, TypeScript (strict mode), Tailwind CSS v4, Lucide React
- **Backend**: Express server (`server.ts`) serving `/api/*` endpoints and Vite SPA
- **Primary LLM**: Google Gemini (`gemini-3.5-flash-lite` default, configurable via `GEMINI_MODEL`)
- **Real-Time Web Search**: SearchAPI (`web_search` function-calling tool invoked on demand by Gemini)
- **Voice Output**: ElevenLabs TTS (`/api/speech`) with automatic fallback to Browser Speech Synthesis
- **Voice Input**: Web Speech API push-to-talk + continuous `"JARVIS"` wake-word detection

## Project Structure

```text
server.ts                     # Express full-stack server (port 3000)
server/
├── lib/
│   ├── constants.ts          # JARVIS system instructions & limits
│   ├── gemini.ts             # Centralized Gemini Interactions client & tool calling
│   ├── rate-limit.ts         # Sliding-window per-IP rate limiter
│   ├── search.ts             # SearchAPI real-time Google search utility
│   └── speech.ts             # ElevenLabs TTS synthesis & text sanitization
└── routes/
    ├── chat.ts               # POST /api/chat (SSE streaming)
    ├── speech.ts             # POST /api/speech (audio/mpeg stream)
    └── diagnostics.ts        # GET /api/test-gemini, /api/test-elevenlabs, /api/test-search
src/
├── components/
│   ├── holographic-rings.tsx # Three concentric animated rings, scanlines, particle canvas
│   ├── jarvis-face.tsx       # Animated optics, rotating pupils, amplitude-driven mouth
│   ├── voice-visualizer.tsx  # Real-time frequency bar visualizer
│   ├── status-indicator.tsx  # Synchronized 6-state system indicator
│   ├── system-controls.tsx   # Power, Speak, Wake Word, Voice Output, Stop controls
│   ├── chat-interface.tsx    # Streaming transcript, verified sources, text input
│   └── system-panel.tsx      # Independent live API connectivity diagnostics
├── hooks/
│   ├── use-jarvis.ts         # Centralized state machine & orchestration
│   ├── use-speech-recognition.ts
│   ├── use-speech-synthesis.ts
│   └── use-wake-word.ts
├── lib/
│   ├── audio-utils.ts        # Web Audio AnalyserNode, mic monitor, URL validator
│   ├── constants.ts
│   └── text-cleaner.ts       # Markdown/URL stripper & ~500-char sentence segmenter
└── types/index.ts
```

## Environment Variables

Create a `.env.local` file (or configure secrets in **Settings > Secrets**):

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
SEARCHAPI_API_KEY=
```

All API keys remain strictly server-side and are never exposed to the browser.

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env.local` (see `.env.example`).
3. Start the development server on port 3000:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```

## Usage

1. Click **Activate** (or tap the holographic core) to bring JARVIS `ONLINE`.
2. Open **System Diagnostics** and click **Test All** to verify live connectivity for Gemini, ElevenLabs, and SearchAPI.
3. Click **Wake Word On** and say `"JARVIS, what is the latest AI news?"`, click **Speak** for a single voice command, or type directly into the command bar.
4. Click **Stop** (or press `Escape`) at any time to immediately interrupt voice playback and active generation.

## Browser Support Notes

- **Wake-word & voice recognition** use the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), best supported in desktop Chrome and Edge over HTTPS/localhost with microphone permission enabled.
- **Text interaction and ElevenLabs voice playback** work across all modern browsers. If `ELEVENLABS_API_KEY` is not set or unavailable, JARVIS automatically falls back to Browser Speech Synthesis.

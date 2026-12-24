import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  detectBrowserCapabilities,
  playInterfaceTone,
  startMicVisualizer,
  type AudioMonitorHandle,
} from '../lib/audio-utils';
import { AUDIO_BAR_COUNT } from '../lib/constants';
import type {
  ChatMessage,
  ChatStreamEvent,
  DiagnosticResult,
  JarvisVisualState,
  SearchSource,
} from '../types';
import { useSpeechRecognition } from './use-speech-recognition';
import { useSpeechSynthesis } from './use-speech-synthesis';
import { useWakeWord } from './use-wake-word';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

const INITIAL_DIAGNOSTICS: Record<'gemini' | 'elevenlabs' | 'search', DiagnosticResult> = {
  gemini: {
    service: 'gemini',
    label: 'Google Gemini API',
    status: 'DISCONNECTED',
    message: 'Run diagnostics to verify live Gemini connectivity.',
  },
  elevenlabs: {
    service: 'elevenlabs',
    label: 'ElevenLabs Voice API',
    status: 'DISCONNECTED',
    message: 'Run diagnostics to verify ElevenLabs neural voice.',
  },
  search: {
    service: 'search',
    label: 'SearchAPI Web Search',
    status: 'DISCONNECTED',
    message: 'Run diagnostics to verify real-time web search.',
  },
};

export function useJarvis() {
  // Core centralized state machine flags
  const [isActive, setIsActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isWakeWordListening, setIsWakeWordListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);

  // Conversation, status, audio telemetry, and diagnostics
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [activityNote, setActivityNote] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [audioAmplitude, setAudioAmplitude] = useState(0);
  const [audioBands, setAudioBands] = useState<number[]>(() => Array(AUDIO_BAR_COUNT).fill(0));
  const [diagnostics, setDiagnostics] =
    useState<Record<'gemini' | 'elevenlabs' | 'search', DiagnosticResult>>(INITIAL_DIAGNOSTICS);

  const capabilities = useMemo(() => detectBrowserCapabilities(), []);

  const sessionIdRef = useRef<string>(createId('sess'));
  const chatAbortRef = useRef<AbortController | null>(null);
  const micMonitorRef = useRef<AudioMonitorHandle | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const isVoiceEnabledRef = useRef(isVoiceEnabled);
  isVoiceEnabledRef.current = isVoiceEnabled;
  const isThinkingRef = useRef(isThinking);
  isThinkingRef.current = isThinking;

  const handleAudioMetrics = useCallback((amplitude: number, bands: number[]) => {
    setAudioAmplitude(amplitude);
    setAudioBands(bands);
  }, []);

  const speechSynth = useSpeechSynthesis({
    onAudioMetrics: handleAudioMetrics,
    onSpeakingChange: (speaking) => {
      setIsSpeaking(speaking);
      if (!speaking) {
        setActivityNote('');
      }
    },
  });

  const stopMicMonitor = useCallback(() => {
    if (micMonitorRef.current) {
      micMonitorRef.current.stop();
      micMonitorRef.current = null;
    }
  }, []);

  const submitMessage = useCallback(
    async (rawText: string) => {
      const content = rawText.trim();
      if (!content) return;
      if (!isActiveRef.current) {
        setIsActive(true);
        isActiveRef.current = true;
      }
      if (isThinkingRef.current) {
        return;
      }

      // Stop any ongoing speech or manual mic before sending a new turn.
      speechSynth.stop();
      stopMicMonitor();
      setIsListening(false);
      setInterimTranscript('');
      setErrorMessage(null);
      setIsThinking(true);
      setActivityNote('Processing request...');

      const userMessage: ChatMessage = {
        id: createId('usr'),
        role: 'user',
        content,
        timestamp: Date.now(),
      };

      const assistantId = createId('ast');
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        isStreaming: true,
      };

      const historyPayload = [
        ...messagesRef.current
          .filter((m) => !m.isError && m.content.trim())
          .slice(-20)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);

      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
      }
      const controller = new AbortController();
      chatAbortRef.current = controller;

      let accumulatedText = '';
      let gatheredSources: SearchSource[] = [];
      let searchQueryUsed: string | undefined;
      let streamHadError = false;

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historyPayload,
            sessionId: sessionIdRef.current,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let errMsg = `Server returned HTTP ${response.status}.`;
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // Ignore.
          }
          throw new Error(errMsg);
        }

        if (!response.body) {
          throw new Error('Streaming response body was unavailable.');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() ?? '';

          for (const chunk of chunks) {
            const line = chunk
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;

            let event: ChatStreamEvent;
            try {
              event = JSON.parse(line.slice(6)) as ChatStreamEvent;
            } catch {
              continue;
            }

            if (event.type === 'status' && event.message) {
              setActivityNote(event.message);
              if (event.query) {
                searchQueryUsed = event.query;
              }
            } else if (event.type === 'sources' && Array.isArray(event.sources)) {
              gatheredSources = event.sources;
              if (event.query) searchQueryUsed = event.query;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, sources: gatheredSources, searchQuery: searchQueryUsed }
                    : m
                )
              );
            } else if (event.type === 'delta' && event.text) {
              accumulatedText += event.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: accumulatedText, isStreaming: true }
                    : m
                )
              );
            } else if (event.type === 'error') {
              streamHadError = true;
              const msg = event.message || 'An error occurred while generating a response.';
              setErrorMessage(msg);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: accumulatedText || msg,
                        isStreaming: false,
                        isError: true,
                      }
                    : m
                )
              );
            } else if (event.type === 'done') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content:
                          accumulatedText.trim() ||
                          'I received an empty response. Please try phrasing your request again.',
                        sources: gatheredSources.length > 0 ? gatheredSources : m.sources,
                        searchQuery: searchQueryUsed ?? m.searchQuery,
                        isStreaming: false,
                      }
                    : m
                )
              );
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: accumulatedText.trim() || 'Response interrupted.',
                    isStreaming: false,
                  }
                : m
            )
          );
          streamHadError = true;
        } else {
          streamHadError = true;
          const msg =
            err instanceof Error
              ? err.message
              : 'Network interruption while contacting JARVIS core.';
          setErrorMessage(msg);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: accumulatedText.trim() || msg,
                    isStreaming: false,
                    isError: true,
                  }
                : m
            )
          );
        }
      } finally {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
        }
        setIsThinking(false);
        setActivityNote('');
      }

      // Speak completed response if JARVIS is still active and voice output is enabled.
      if (!streamHadError && accumulatedText.trim() && isActiveRef.current && isVoiceEnabledRef.current) {
        const provider = await speechSynth.speak(accumulatedText);
        if (provider !== 'none') {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, speechProvider: provider } : m))
          );
        }
      }
    },
    [speechSynth, stopMicMonitor]
  );

  // Manual push-to-talk speech recognition (single utterance).
  const manualRecognition = useSpeechRecognition({
    continuous: false,
    onFinalTranscript: (transcript) => {
      stopMicMonitor();
      setIsListening(false);
      setInterimTranscript('');
      void submitMessage(transcript);
    },
    onInterimTranscript: (interim) => {
      setInterimTranscript(interim);
    },
    onError: (_code, msg) => {
      stopMicMonitor();
      setIsListening(false);
      setInterimTranscript('');
      setErrorMessage(msg);
    },
    onEnd: () => {
      stopMicMonitor();
      setIsListening(false);
    },
  });

  // Wake-word recognition pauses automatically while speaking, thinking, or using manual mic.
  const wakeWordPaused = !isActive || isSpeaking || isThinking || isListening;

  const wakeWord = useWakeWord({
    enabled: isActive && isWakeWordListening,
    paused: wakeWordPaused,
    onCommand: (command) => {
      setInterimTranscript('');
      void submitMessage(command);
    },
    onInterim: (interim) => {
      setInterimTranscript(interim);
    },
    onError: (msg) => {
      setIsWakeWordListening(false);
      setErrorMessage(msg);
    },
  });

  // Stop any ongoing speech, audio playback, or streaming generation immediately.
  const stopSpeaking = useCallback(() => {
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    speechSynth.stop();
    manualRecognition.stop();
    stopMicMonitor();
    wakeWord.disarm();
    setIsListening(false);
    setIsThinking(false);
    setInterimTranscript('');
    setActivityNote('');
  }, [manualRecognition, speechSynth, stopMicMonitor, wakeWord]);

  const togglePower = useCallback(() => {
    setIsActive((prev) => {
      const next = !prev;
      if (next) {
        setErrorMessage(null);
        playInterfaceTone('activate');
      } else {
        if (chatAbortRef.current) {
          chatAbortRef.current.abort();
          chatAbortRef.current = null;
        }
        speechSynth.stop();
        manualRecognition.stop();
        stopMicMonitor();
        wakeWord.disarm();
        setIsListening(false);
        setIsThinking(false);
        setIsWakeWordListening(false);
        setInterimTranscript('');
        setActivityNote('');
        setErrorMessage(null);
        playInterfaceTone('deactivate');
      }
      return next;
    });
  }, [manualRecognition, speechSynth, stopMicMonitor, wakeWord]);

  const toggleWakeWord = useCallback(() => {
    if (!capabilities.speechRecognition) {
      setErrorMessage(
        'Wake-word recognition requires the Web Speech API (supported in Chrome and Edge). Text input remains fully available.'
      );
      return;
    }
    if (!isActive) {
      setIsActive(true);
    }
    setErrorMessage(null);
    setIsWakeWordListening((prev) => !prev);
  }, [capabilities.speechRecognition, isActive]);

  const toggleVoiceOutput = useCallback(() => {
    setIsVoiceEnabled((prev) => {
      const next = !prev;
      if (!next) {
        speechSynth.stop();
      }
      return next;
    });
  }, [speechSynth]);

  const toggleManualListening = useCallback(async () => {
    if (!capabilities.speechRecognition) {
      setErrorMessage(
        'Voice input requires Web Speech API support (Chrome or Edge). Please use text input.'
      );
      return;
    }

    if (!isActive) {
      setIsActive(true);
    }

    if (isListening) {
      manualRecognition.stop();
      stopMicMonitor();
      setIsListening(false);
      setInterimTranscript('');
      return;
    }

    // Interrupt any ongoing speech before opening the mic.
    speechSynth.stop();
    wakeWord.disarm();
    setErrorMessage(null);
    setInterimTranscript('');
    setIsListening(true);

    const started = manualRecognition.start();
    if (!started) {
      setIsListening(false);
      return;
    }

    const handle = await startMicVisualizer(handleAudioMetrics);
    micMonitorRef.current = handle;
  }, [
    capabilities.speechRecognition,
    handleAudioMetrics,
    isActive,
    isListening,
    manualRecognition,
    speechSynth,
    stopMicMonitor,
    wakeWord,
  ]);

  const clearConversation = useCallback(() => {
    stopSpeaking();
    setMessages([]);
    setErrorMessage(null);
    sessionIdRef.current = createId('sess');
  }, [stopSpeaking]);

  const dismissError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const runDiagnostic = useCallback(async (service: 'gemini' | 'elevenlabs' | 'search') => {
    const endpointMap = {
      gemini: '/api/test-gemini',
      elevenlabs: '/api/test-elevenlabs',
      search: '/api/test-search',
    };

    setDiagnostics((prev) => ({
      ...prev,
      [service]: {
        ...prev[service],
        status: 'TESTING',
        message: 'Running live connectivity verification...',
      },
    }));

    try {
      const response = await fetch(endpointMap[service], { cache: 'no-store' });
      const data = (await response.json()) as DiagnosticResult;
      setDiagnostics((prev) => ({
        ...prev,
        [service]: {
          ...prev[service],
          ...data,
          service,
        },
      }));
    } catch {
      setDiagnostics((prev) => ({
        ...prev,
        [service]: {
          ...prev[service],
          status: 'ERROR',
          message: 'Unable to reach JARVIS backend diagnostic route.',
          checkedAt: Date.now(),
        },
      }));
    }
  }, []);

  const runAllDiagnostics = useCallback(async () => {
    await Promise.all([
      runDiagnostic('gemini'),
      runDiagnostic('elevenlabs'),
      runDiagnostic('search'),
    ]);
  }, [runDiagnostic]);

  // Keyboard shortcut: Escape interrupts speech/generation immediately.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (isSpeaking || isThinking || isListening)) {
        stopSpeaking();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isListening, isSpeaking, isThinking, stopSpeaking]);

  // Clean up mic monitor on unmount.
  useEffect(() => {
    return () => {
      stopMicMonitor();
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
      }
    };
  }, [stopMicMonitor]);

  // Deterministic visual state derived strictly from real app state.
  const visualState: JarvisVisualState = useMemo(() => {
    if (!isActive) return 'OFFLINE';
    if (errorMessage) return 'ERROR';
    if (isSpeaking) return 'SPEAKING';
    if (isThinking) return 'THINKING';
    if (isListening || wakeWord.isArmed) return 'LISTENING';
    return 'ONLINE';
  }, [errorMessage, isActive, isListening, isSpeaking, isThinking, wakeWord.isArmed]);

  return {
    // Centralized state machine properties
    isActive,
    isListening,
    isSpeaking,
    isWakeWordListening,
    isThinking,
    isVoiceEnabled,
    visualState,

    // Derived live voice states
    isWakeWordActive: wakeWord.isListeningForWakeWord,
    isWakeWordArmed: wakeWord.isArmed,
    activeSpeechProvider: speechSynth.activeProvider,
    capabilities,

    // Conversation & feedback
    messages,
    interimTranscript,
    activityNote,
    errorMessage,
    audioAmplitude,
    audioBands,
    diagnostics,

    // Actions
    togglePower,
    toggleWakeWord,
    toggleVoiceOutput,
    toggleManualListening,
    stopSpeaking,
    submitMessage,
    clearConversation,
    dismissError,
    runDiagnostic,
    runAllDiagnostics,
  };
}

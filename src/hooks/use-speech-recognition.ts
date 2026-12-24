import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface UseSpeechRecognitionOptions {
  continuous?: boolean;
  lang?: string;
  onFinalTranscript: (transcript: string) => void;
  onInterimTranscript?: (transcript: string) => void;
  onError?: (errorCode: string, friendlyMessage: string) => void;
  onEnd?: () => void;
}

export function useSpeechRecognition(options: UseSpeechRecognitionOptions) {
  const { continuous = false, lang = 'en-US' } = options;
  const [isSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [isRecognizing, setIsRecognizing] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldKeepAliveRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    shouldKeepAliveRef.current = false;
    clearRestartTimer();
    const instance = recognitionRef.current;
    recognitionRef.current = null;
    if (instance) {
      instance.onend = null;
      instance.onerror = null;
      instance.onresult = null;
      instance.onstart = null;
      try {
        instance.abort();
      } catch {
        // Ignore abort errors when recognition is already stopped.
      }
    }
    setIsRecognizing(false);
  }, [clearRestartTimer]);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacksRef.current.onError?.(
        'unsupported',
        'Web Speech Recognition is not supported in this browser. Use Chrome, Edge, or text input.'
      );
      return false;
    }

    // Tear down any stale instance first.
    clearRestartTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore.
      }
      recognitionRef.current = null;
    }

    shouldKeepAliveRef.current = continuous;

    const createAndStart = () => {
      const recognition = new Ctor();
      recognition.continuous = continuous;
      recognition.interimResults = true;
      recognition.lang = lang;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        retryCountRef.current = 0;
        setIsRecognizing(true);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }

        if (interim.trim()) {
          callbacksRef.current.onInterimTranscript?.(interim.trim());
        }

        if (finalText.trim()) {
          callbacksRef.current.onInterimTranscript?.('');
          callbacksRef.current.onFinalTranscript(finalText.trim());
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event.error || 'unknown';

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          shouldKeepAliveRef.current = false;
          setIsRecognizing(false);
          callbacksRef.current.onError?.(
            code,
            'Microphone permission was denied. Please allow microphone access in your browser settings.'
          );
          return;
        }

        if (code === 'audio-capture') {
          shouldKeepAliveRef.current = false;
          setIsRecognizing(false);
          callbacksRef.current.onError?.(
            code,
            'No working microphone was detected on this device.'
          );
          return;
        }

        if (code === 'aborted' || code === 'no-speech') {
          // Benign interruption; let onend handle restart if continuous.
          return;
        }

        callbacksRef.current.onError?.(
          code,
          `Speech recognition encountered an issue (${code}). Attempting automatic recovery.`
        );
      };

      recognition.onend = () => {
        setIsRecognizing(false);
        recognitionRef.current = null;

        if (shouldKeepAliveRef.current && continuous) {
          retryCountRef.current = Math.min(retryCountRef.current + 1, 5);
          const delayMs = Math.min(350 * retryCountRef.current, 2000);
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            if (shouldKeepAliveRef.current) {
              createAndStart();
            }
          }, delayMs);
        } else {
          callbacksRef.current.onEnd?.();
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
        return true;
      } catch {
        recognitionRef.current = null;
        setIsRecognizing(false);
        return false;
      }
    };

    return createAndStart();
  }, [clearRestartTimer, continuous, lang]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    isSupported,
    isRecognizing,
    start,
    stop,
  };
}

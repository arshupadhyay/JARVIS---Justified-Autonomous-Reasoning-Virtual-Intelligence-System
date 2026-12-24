import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioContext } from '../lib/audio-utils';
import { AUDIO_BAR_COUNT } from '../lib/constants';
import { splitSpeechSegments } from '../lib/text-cleaner';
import type { SpeechProvider } from '../types';

export interface UseSpeechSynthesisOptions {
  onAudioMetrics?: (amplitude: number, bands: number[]) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

function selectPreferredBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const preferredMatchers = [
    (v: SpeechSynthesisVoice) => /google uk english male/i.test(v.name),
    (v: SpeechSynthesisVoice) => /daniel|arthur|oliver|george/i.test(v.name) && /^en/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /^en-GB/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /^en/i.test(v.lang),
  ];

  for (const matcher of preferredMatchers) {
    const found = voices.find(matcher);
    if (found) return found;
  }

  return voices[0] ?? null;
}

export function useSpeechSynthesis(options: UseSpeechSynthesisOptions = {}) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeProvider, setActiveProvider] = useState<SpeechProvider>('none');

  const tokenRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const resetAudioVisuals = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    callbacksRef.current.onAudioMetrics?.(0, Array(AUDIO_BAR_COUNT).fill(0));
  }, []);

  const cleanupAudioElement = useCallback(() => {
    resetAudioVisuals();
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      try {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
      } catch {
        // Ignore.
      }
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, [resetAudioVisuals]);

  const stop = useCallback(() => {
    tokenRef.current += 1;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    cleanupAudioElement();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel quirk.
      }
    }

    setIsSpeaking(false);
    setActiveProvider('none');
    callbacksRef.current.onSpeakingChange?.(false);
  }, [cleanupAudioElement]);

  const playAudioBlobWithAnalyser = useCallback(
    (blob: Blob, currentToken: number): Promise<void> => {
      return new Promise((resolve, reject) => {
        if (tokenRef.current !== currentToken) {
          resolve();
          return;
        }

        cleanupAudioElement();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audio.preload = 'auto';
        audioElRef.current = audio;

        const ctx = createAudioContext();
        let analyser: AnalyserNode | null = null;
        if (ctx) {
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          if (ctx.state === 'running') {
            try {
              const source = ctx.createMediaElementSource(audio);
              analyser = ctx.createAnalyser();
              analyser.fftSize = 128;
              analyser.smoothingTimeConstant = 0.7;
              source.connect(analyser);
              analyser.connect(ctx.destination);
            } catch {
              analyser = null;
            }
          }
        }

        const startMeter = () => {
          if (!analyser) {
            // Smooth cadence animation if AnalyserNode cannot bind.
            const tickFallback = () => {
              if (tokenRef.current !== currentToken || !audioElRef.current || audioElRef.current.paused) {
                return;
              }
              const t = performance.now() / 1000;
              const bands = Array.from({ length: AUDIO_BAR_COUNT }, (_, i) => {
                const wave = Math.sin(t * 9 + i * 0.45) * 0.35 + Math.cos(t * 5.2 - i * 0.3) * 0.25 + 0.4;
                return Math.max(0.08, Math.min(0.95, wave));
              });
              const amp = bands.reduce((acc, v) => acc + v, 0) / bands.length;
              callbacksRef.current.onAudioMetrics?.(amp, bands);
              rafRef.current = window.requestAnimationFrame(tickFallback);
            };
            rafRef.current = window.requestAnimationFrame(tickFallback);
            return;
          }

          const freq = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (tokenRef.current !== currentToken || !audioElRef.current || audioElRef.current.paused) {
              return;
            }
            analyser.getByteFrequencyData(freq);
            const step = Math.max(1, Math.floor(freq.length / AUDIO_BAR_COUNT));
            const bands: number[] = [];
            let sum = 0;
            for (let i = 0; i < AUDIO_BAR_COUNT; i++) {
              const val = (freq[Math.min(i * step, freq.length - 1)] ?? 0) / 255;
              bands.push(val);
              sum += val;
            }
            const amplitude = Math.min(1, (sum / AUDIO_BAR_COUNT) * 1.9);
            callbacksRef.current.onAudioMetrics?.(amplitude, bands);
            rafRef.current = window.requestAnimationFrame(tick);
          };
          rafRef.current = window.requestAnimationFrame(tick);
        };

        audio.onended = () => {
          cleanupAudioElement();
          resolve();
        };

        audio.onerror = () => {
          cleanupAudioElement();
          reject(new Error('Audio element playback failed.'));
        };

        const playPromise = audio.play();
        startMeter();
        if (playPromise) {
          playPromise.catch((err) => {
            cleanupAudioElement();
            reject(err);
          });
        }
      });
    },
    [cleanupAudioElement]
  );

  const speakWithBrowserFallback = useCallback(
    (segment: string, currentToken: number): Promise<boolean> => {
      return new Promise((resolve) => {
        if (
          tokenRef.current !== currentToken ||
          typeof window === 'undefined' ||
          !('speechSynthesis' in window)
        ) {
          resolve(false);
          return;
        }

        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore.
        }

        const utterance = new SpeechSynthesisUtterance(segment);
        const preferredVoice = selectPreferredBrowserVoice();
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }
        utterance.rate = 1.02;
        utterance.pitch = 0.96;

        let active = true;
        let pulseBoost = 0.3;

        const animateCadence = () => {
          if (!active || tokenRef.current !== currentToken) return;
          const t = performance.now() / 1000;
          pulseBoost = Math.max(0.25, pulseBoost * 0.93);
          const center = (AUDIO_BAR_COUNT - 1) / 2;
          const bands = Array.from({ length: AUDIO_BAR_COUNT }, (_, i) => {
            const envelope = 1 - Math.abs(i - center) / (center + 2);
            const harmonic =
              Math.abs(Math.sin(t * 11 + i * 0.55)) * 0.5 +
              Math.abs(Math.cos(t * 6.5 - i * 0.35)) * 0.3;
            return Math.min(0.95, Math.max(0.06, (harmonic * 0.65 + pulseBoost * 0.45) * envelope));
          });
          const amp = Math.min(1, bands.reduce((a, b) => a + b, 0) / bands.length * 1.4);
          callbacksRef.current.onAudioMetrics?.(amp, bands);
          rafRef.current = window.requestAnimationFrame(animateCadence);
        };

        utterance.onstart = () => {
          if (tokenRef.current !== currentToken) {
            window.speechSynthesis.cancel();
            return;
          }
          rafRef.current = window.requestAnimationFrame(animateCadence);
        };

        utterance.onboundary = () => {
          pulseBoost = 0.85;
        };

        utterance.onend = () => {
          active = false;
          resetAudioVisuals();
          resolve(true);
        };

        utterance.onerror = () => {
          active = false;
          resetAudioVisuals();
          resolve(false);
        };

        window.speechSynthesis.speak(utterance);
      });
    },
    [resetAudioVisuals]
  );

  const speak = useCallback(
    async (rawText: string): Promise<SpeechProvider> => {
      stop();

      const segments = splitSpeechSegments(rawText, 480);
      if (segments.length === 0) {
        return 'none';
      }

      const currentToken = tokenRef.current;
      setIsSpeaking(true);
      callbacksRef.current.onSpeakingChange?.(true);

      let usedProvider: SpeechProvider = 'none';
      let preferBrowserOnly = false;

      try {
        for (const segment of segments) {
          if (tokenRef.current !== currentToken) {
            break;
          }

          if (!preferBrowserOnly) {
            const controller = new AbortController();
            abortControllerRef.current = controller;

            try {
              const response = await fetch('/api/speech', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: segment }),
                signal: controller.signal,
              });

              if (tokenRef.current !== currentToken) {
                break;
              }

              if (response.ok && response.headers.get('content-type')?.includes('audio')) {
                const audioBlob = await response.blob();
                if (tokenRef.current !== currentToken) break;

                setActiveProvider('elevenlabs');
                usedProvider = 'elevenlabs';
                await playAudioBlobWithAnalyser(audioBlob, currentToken);
                continue;
              } else {
                // Switch cleanly to Browser Speech Synthesis fallback for this response.
                preferBrowserOnly = true;
              }
            } catch (err) {
              if (err instanceof Error && err.name === 'AbortError') {
                break;
              }
              preferBrowserOnly = true;
            }
          }

          if (tokenRef.current !== currentToken) {
            break;
          }

          setActiveProvider('browser');
          const ok = await speakWithBrowserFallback(segment, currentToken);
          if (ok && usedProvider === 'none') {
            usedProvider = 'browser';
          }
        }
      } finally {
        if (tokenRef.current === currentToken) {
          cleanupAudioElement();
          setIsSpeaking(false);
          setActiveProvider('none');
          callbacksRef.current.onSpeakingChange?.(false);
        }
      }

      return usedProvider;
    },
    [cleanupAudioElement, playAudioBlobWithAnalyser, speakWithBrowserFallback, stop]
  );

  // Pre-warm browser voice list once available.
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      stop();
    };
  }, [stop]);

  return {
    isSpeaking,
    activeProvider,
    speak,
    stop,
  };
}

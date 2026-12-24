import type { BrowserCapabilities } from '../types';
import { AUDIO_BAR_COUNT } from './constants';

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  if (typeof window === 'undefined') {
    return {
      speechRecognition: false,
      speechSynthesis: false,
      mediaDevices: false,
      audioContext: false,
    };
  }

  const win = window as Window & {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
    webkitAudioContext?: unknown;
  };

  return {
    speechRecognition: Boolean(win.SpeechRecognition || win.webkitSpeechRecognition),
    speechSynthesis: 'speechSynthesis' in window,
    mediaDevices: Boolean(navigator.mediaDevices?.getUserMedia),
    audioContext: Boolean(window.AudioContext || win.webkitAudioContext),
  };
}

export function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Ctx = window.AudioContext || win.webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

/**
 * Plays a brief, subtle holographic chime when wake word arms or power toggles.
 */
export function playInterfaceTone(type: 'activate' | 'wake' | 'deactivate'): void {
  const ctx = createAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    if (type === 'activate') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    } else if (type === 'wake') {
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.1);
    } else {
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 320);
  } catch {
    void ctx.close().catch(() => {});
  }
}

export interface AudioMonitorHandle {
  stop: () => void;
}

/**
 * Samples live microphone frequency bars for the voice visualizer during manual listening.
 * Always cleans up tracks and AudioContext when stopped.
 */
export async function startMicVisualizer(
  onLevels: (amplitude: number, bands: number[]) => void
): Promise<AudioMonitorHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return { stop: () => {} };
  }

  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let rafId = 0;
  let active = true;

  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!active) {
      stream.getTracks().forEach((t) => t.stop());
      return { stop: () => {} };
    }

    ctx = createAudioContext();
    if (!ctx) {
      stream.getTracks().forEach((t) => t.stop());
      return { stop: () => {} };
    }

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!active) return;
      analyser.getByteFrequencyData(dataArray);

      const bands: number[] = [];
      let sum = 0;
      const step = Math.max(1, Math.floor(dataArray.length / AUDIO_BAR_COUNT));

      for (let i = 0; i < AUDIO_BAR_COUNT; i++) {
        const val = (dataArray[Math.min(i * step, dataArray.length - 1)] ?? 0) / 255;
        bands.push(val);
        sum += val;
      }

      const amplitude = Math.min(1, (sum / AUDIO_BAR_COUNT) * 1.8);
      onLevels(amplitude, bands);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
  } catch {
    // Gracefully fall back without throwing if user denies mic or device is busy.
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    if (ctx) {
      void ctx.close().catch(() => {});
    }
    return { stop: () => {} };
  }

  return {
    stop: () => {
      active = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (ctx) {
        void ctx.close().catch(() => {});
      }
      onLevels(0, Array(AUDIO_BAR_COUNT).fill(0));
    },
  };
}

import { AlertTriangle, Cpu, Mic, Power, Radio, Volume2 } from 'lucide-react';
import type { JarvisVisualState, SpeechProvider } from '../types';

interface StatusIndicatorProps {
  visualState: JarvisVisualState;
  isWakeWordActive: boolean;
  isWakeWordArmed: boolean;
  activityNote: string;
  activeSpeechProvider: SpeechProvider;
}

const STATE_CONFIG: Record<
  JarvisVisualState,
  {
    label: string;
    colorClass: string;
    detail: string;
    Icon: typeof Power;
  }
> = {
  OFFLINE: {
    label: 'OFFLINE',
    colorClass: 'text-slate-400',
    detail: 'System dormant · Power on to initialize',
    Icon: Power,
  },
  ONLINE: {
    label: 'ONLINE',
    colorClass: 'text-cyan-300',
    detail: 'All core systems ready',
    Icon: Radio,
  },
  LISTENING: {
    label: 'LISTENING',
    colorClass: 'text-cyan-200',
    detail: 'Capturing voice command',
    Icon: Mic,
  },
  THINKING: {
    label: 'THINKING',
    colorClass: 'text-sky-300',
    detail: 'Analyzing request via Gemini',
    Icon: Cpu,
  },
  SPEAKING: {
    label: 'SPEAKING',
    colorClass: 'text-cyan-300',
    detail: 'Delivering spoken response',
    Icon: Volume2,
  },
  ERROR: {
    label: 'ERROR',
    colorClass: 'text-rose-400',
    detail: 'Attention required',
    Icon: AlertTriangle,
  },
};

export function StatusIndicator({
  visualState,
  isWakeWordActive,
  isWakeWordArmed,
  activityNote,
  activeSpeechProvider,
}: StatusIndicatorProps) {
  const config = STATE_CONFIG[visualState];
  const Icon = config.Icon;

  let subtext = config.detail;
  if (activityNote) {
    subtext = activityNote;
  } else if (visualState === 'SPEAKING') {
    subtext =
      activeSpeechProvider === 'elevenlabs'
        ? 'Voice output · ElevenLabs neural audio'
        : activeSpeechProvider === 'browser'
          ? 'Voice output · Browser Speech Synthesis'
          : 'Synthesizing voice response...';
  } else if (visualState === 'LISTENING' && isWakeWordArmed) {
    subtext = 'Wake word recognized · Speak your command now';
  } else if (visualState === 'ONLINE' && isWakeWordActive) {
    subtext = 'Wake word active · Say "JARVIS" followed by a command';
  }

  return (
    <div className="flex flex-col items-center gap-1.5 text-center" aria-live="polite">
      <div className={`flex items-center gap-2 font-mono text-sm font-semibold tracking-[0.18em] ${config.colorClass}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{config.label}</span>
      </div>
      <p className="max-w-md text-xs text-slate-400">{subtext}</p>
    </div>
  );
}

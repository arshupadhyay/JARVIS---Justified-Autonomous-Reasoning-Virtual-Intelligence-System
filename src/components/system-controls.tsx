import { Mic, MicOff, Power, Radio, Square, Volume2, VolumeX } from 'lucide-react';

interface SystemControlsProps {
  isActive: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isWakeWordListening: boolean;
  isVoiceEnabled: boolean;
  speechRecognitionSupported: boolean;
  onTogglePower: () => void;
  onToggleWakeWord: () => void;
  onToggleVoiceOutput: () => void;
  onToggleManualListening: () => void;
  onStopSpeaking: () => void;
}

export function SystemControls({
  isActive,
  isListening,
  isSpeaking,
  isThinking,
  isWakeWordListening,
  isVoiceEnabled,
  speechRecognitionSupported,
  onTogglePower,
  onToggleWakeWord,
  onToggleVoiceOutput,
  onToggleManualListening,
  onStopSpeaking,
}: SystemControlsProps) {
  const canInterrupt = isSpeaking || isThinking || isListening;

  return (
    <div
      className="flex flex-wrap items-center justify-center gap-2.5"
      role="toolbar"
      aria-label="JARVIS system controls"
    >
      {/* Power ON/OFF */}
      <button
        type="button"
        onClick={onTogglePower}
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
          isActive
            ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
            : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200'
        }`}
      >
        <Power className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{isActive ? 'Power Off' : 'Power On'}</span>
      </button>

      {/* Manual Microphone */}
      <button
        type="button"
        onClick={onToggleManualListening}
        disabled={!speechRecognitionSupported}
        title={
          speechRecognitionSupported
            ? 'Speak a single voice command'
            : 'Web Speech API is unavailable in this browser'
        }
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-45 ${
          isListening
            ? 'border-cyan-300 bg-cyan-400 text-slate-950 hover:bg-cyan-300'
            : 'border-slate-700 bg-slate-900/90 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200'
        }`}
      >
        {isListening ? (
          <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{isListening ? 'Stop Mic' : 'Speak'}</span>
      </button>

      {/* Wake-Word Detection ON/OFF */}
      <button
        type="button"
        onClick={onToggleWakeWord}
        disabled={!speechRecognitionSupported}
        title={
          speechRecognitionSupported
            ? 'Continuously listen for the wake word "JARVIS"'
            : 'Web Speech API is unavailable in this browser'
        }
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-45 ${
          isWakeWordListening && isActive
            ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
            : 'border-slate-700 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-slate-100'
        }`}
      >
        <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{isWakeWordListening && isActive ? 'Wake Word On' : 'Wake Word Off'}</span>
      </button>

      {/* Voice Output ON/OFF */}
      <button
        type="button"
        onClick={onToggleVoiceOutput}
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
          isVoiceEnabled
            ? 'border-slate-700 bg-slate-900/90 text-slate-200 hover:border-cyan-400/40'
            : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
        }`}
      >
        {isVoiceEnabled ? (
          <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{isVoiceEnabled ? 'Voice On' : 'Voice Muted'}</span>
      </button>

      {/* STOP Interruption Button */}
      <button
        type="button"
        onClick={onStopSpeaking}
        disabled={!canInterrupt}
        aria-label="Stop speaking or cancel active response"
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400 disabled:cursor-not-allowed disabled:opacity-35 ${
          canInterrupt
            ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
            : 'border-slate-800 bg-slate-900/60 text-slate-500'
        }`}
      >
        <Square className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
        <span>Stop</span>
      </button>
    </div>
  );
}

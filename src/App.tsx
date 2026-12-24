import { AlertTriangle, Power, X } from 'lucide-react';
import { useState } from 'react';
import { ChatInterface } from './components/chat-interface';
import { JarvisFace } from './components/jarvis-face';
import { StatusIndicator } from './components/status-indicator';
import { SystemControls } from './components/system-controls';
import { SystemPanel } from './components/system-panel';
import { VoiceVisualizer } from './components/voice-visualizer';
import { useJarvis } from './hooks/use-jarvis';

type RightPanelTab = 'conversation' | 'diagnostics';

export default function App() {
  const jarvis = useJarvis();
  const [rightTab, setRightTab] = useState<RightPanelTab>('conversation');

  const handleCoreClick = () => {
    if (!jarvis.isActive) {
      jarvis.togglePower();
    } else {
      void jarvis.toggleManualListening();
    }
  };

  return (
    <div className="hud-grid-bg flex min-h-screen flex-col bg-[#05080F] text-slate-100">
      {/* Clean Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-800/90 bg-[#05080F]/95 px-5 py-3.5 backdrop-blur-sm lg:px-8">
        {/* Zone 1: Single-Line Brand Wordmark */}
        <span className="font-display text-lg font-bold tracking-[0.22em] text-cyan-300 whitespace-nowrap shrink-0">
          J.A.R.V.I.S.
        </span>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav
          aria-label="Workspace sections"
          className="flex items-center gap-6 text-sm font-medium text-slate-400"
        >
          <button
            type="button"
            onClick={() => setRightTab('conversation')}
            className={`cursor-pointer pb-0.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 ${
              rightTab === 'conversation'
                ? 'border-b border-cyan-400 text-slate-100'
                : 'border-b border-transparent'
            }`}
          >
            Conversation
          </button>
          <button
            type="button"
            onClick={() => setRightTab('diagnostics')}
            className={`cursor-pointer pb-0.5 whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 ${
              rightTab === 'diagnostics'
                ? 'border-b border-cyan-400 text-slate-100'
                : 'border-b border-transparent'
            }`}
          >
            Diagnostics
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={jarvis.togglePower}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
              jarvis.isActive
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                : 'border-cyan-400/40 bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            <Power className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{jarvis.isActive ? 'Power Off' : 'Activate'}</span>
          </button>
        </div>
      </header>

      {/* Error Recovery Banner */}
      {jarvis.errorMessage && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 border-b border-rose-500/35 bg-rose-950/40 px-5 py-3 text-xs text-rose-200 lg:px-8"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{jarvis.errorMessage}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('diagnostics')}
              className="cursor-pointer font-medium text-rose-100 underline underline-offset-2 hover:text-white whitespace-nowrap"
            >
              Open Diagnostics
            </button>
            <button
              type="button"
              onClick={jarvis.dismissError}
              aria-label="Dismiss error"
              className="cursor-pointer rounded p-1 text-rose-300 hover:bg-rose-500/20 hover:text-rose-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Main Asymmetric Split Console */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-[minmax(460px,1.05fr)_minmax(440px,0.95fr)]">
        {/* Left/Primary Stage: Holographic Core, Visualizer, Status & Controls */}
        <section
          aria-label="JARVIS holographic interface"
          className="flex flex-col items-center justify-center gap-6 border-b border-slate-800/90 px-6 py-8 lg:border-r lg:border-b-0 lg:px-10 lg:py-10"
        >
          <JarvisFace
            visualState={jarvis.visualState}
            audioAmplitude={jarvis.audioAmplitude}
            onCoreClick={handleCoreClick}
          />

          <VoiceVisualizer visualState={jarvis.visualState} bands={jarvis.audioBands} />

          <StatusIndicator
            visualState={jarvis.visualState}
            isWakeWordActive={jarvis.isWakeWordActive}
            isWakeWordArmed={jarvis.isWakeWordArmed}
            activityNote={jarvis.activityNote}
            activeSpeechProvider={jarvis.activeSpeechProvider}
          />

          <div className="w-full max-w-xl pt-2">
            <SystemControls
              isActive={jarvis.isActive}
              isListening={jarvis.isListening}
              isSpeaking={jarvis.isSpeaking}
              isThinking={jarvis.isThinking}
              isWakeWordListening={jarvis.isWakeWordListening}
              isVoiceEnabled={jarvis.isVoiceEnabled}
              speechRecognitionSupported={jarvis.capabilities.speechRecognition}
              onTogglePower={jarvis.togglePower}
              onToggleWakeWord={jarvis.toggleWakeWord}
              onToggleVoiceOutput={jarvis.toggleVoiceOutput}
              onToggleManualListening={() => void jarvis.toggleManualListening()}
              onStopSpeaking={jarvis.stopSpeaking}
            />
          </div>
        </section>

        {/* Right Console: Conversation & Live Diagnostics */}
        <section
          aria-label={rightTab === 'conversation' ? 'Conversation' : 'API Diagnostics'}
          className="flex min-h-[540px] flex-col bg-[#080D18] lg:h-[calc(100vh-69px)]"
        >
          {/* Segmented Tab Bar */}
          <div className="flex items-center gap-1 border-b border-slate-800/90 bg-[#060A13] p-2">
            <button
              type="button"
              onClick={() => setRightTab('conversation')}
              className={`flex-1 cursor-pointer rounded-md px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                rightTab === 'conversation'
                  ? 'bg-[#101A2F] text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Conversation
            </button>
            <button
              type="button"
              onClick={() => setRightTab('diagnostics')}
              className={`flex-1 cursor-pointer rounded-md px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                rightTab === 'diagnostics'
                  ? 'bg-[#101A2F] text-cyan-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              System Diagnostics
            </button>
          </div>

          <div className="min-h-0 flex-1">
            {rightTab === 'conversation' ? (
              <ChatInterface
                messages={jarvis.messages}
                isThinking={jarvis.isThinking}
                interimTranscript={jarvis.interimTranscript}
                activityNote={jarvis.activityNote}
                onSendMessage={(text) => void jarvis.submitMessage(text)}
                onClearConversation={jarvis.clearConversation}
              />
            ) : (
              <SystemPanel
                diagnostics={jarvis.diagnostics}
                capabilities={jarvis.capabilities}
                onRunDiagnostic={(svc) => void jarvis.runDiagnostic(svc)}
                onRunAllDiagnostics={() => void jarvis.runAllDiagnostics()}
              />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

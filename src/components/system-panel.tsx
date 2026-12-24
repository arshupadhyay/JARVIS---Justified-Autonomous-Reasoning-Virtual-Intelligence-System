import {
  AlertTriangle,
  CheckCircle2,
  CircleOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { ApiServiceStatus, BrowserCapabilities, DiagnosticResult } from '../types';

interface SystemPanelProps {
  diagnostics: Record<'gemini' | 'elevenlabs' | 'search', DiagnosticResult>;
  capabilities: BrowserCapabilities;
  onRunDiagnostic: (service: 'gemini' | 'elevenlabs' | 'search') => void;
  onRunAllDiagnostics: () => void;
}

function StatusLabel({ status }: { status: ApiServiceStatus }) {
  if (status === 'CONNECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>CONNECTED</span>
      </span>
    );
  }
  if (status === 'TESTING') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>TESTING</span>
      </span>
    );
  }
  if (status === 'ERROR') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-rose-400">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>ERROR</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-400">
      <CircleOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>DISCONNECTED</span>
    </span>
  );
}

export function SystemPanel({
  diagnostics,
  capabilities,
  onRunDiagnostic,
  onRunAllDiagnostics,
}: SystemPanelProps) {
  const services: Array<'gemini' | 'elevenlabs' | 'search'> = [
    'gemini',
    'elevenlabs',
    'search',
  ];

  const isAnyTesting = services.some((s) => diagnostics[s].status === 'TESTING');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-slate-800/90 px-5 py-3.5">
        <div>
          <h2 className="font-display text-sm font-semibold tracking-wide text-slate-100">
            API Diagnostics
          </h2>
          <p className="text-xs text-slate-400">
            Live server-side connectivity checks for each service
          </p>
        </div>

        <button
          type="button"
          onClick={onRunAllDiagnostics}
          disabled={isAnyTesting}
          className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 whitespace-nowrap shrink-0 transition-colors hover:bg-cyan-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 ${isAnyTesting ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Test All</span>
        </button>
      </div>

      <div className="hud-scroll flex-1 space-y-6 overflow-y-auto px-5 py-5">
        {/* Independent API Service Tests */}
        <section aria-label="External API connectivity">
          <div className="divide-y divide-slate-800/90 rounded-xl border border-slate-800 bg-[#0A101E]">
            {services.map((key) => {
              const item = diagnostics[key];
              const isTesting = item.status === 'TESTING';

              return (
                <div key={key} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-100">{item.label}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <StatusLabel status={item.status} />
                        {typeof item.latencyMs === 'number' && (
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            · {item.latencyMs} ms
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRunDiagnostic(key)}
                      disabled={isTesting}
                      className="inline-flex min-h-[36px] cursor-pointer items-center rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-cyan-400/50 hover:text-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isTesting ? 'Testing...' : 'Test'}
                    </button>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{item.message}</p>

                  {item.details && (
                    <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {item.details}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Browser Voice & Audio Capabilities */}
        <section aria-label="Browser voice capabilities">
          <h3 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Browser Voice Capabilities
          </h3>
          <dl className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#0A101E] text-xs">
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="text-slate-300">Web Speech Recognition</dt>
              <dd
                className={`font-mono font-medium ${
                  capabilities.speechRecognition ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {capabilities.speechRecognition ? 'Supported' : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="text-slate-300">Browser Speech Synthesis (Fallback)</dt>
              <dd
                className={`font-mono font-medium ${
                  capabilities.speechSynthesis ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {capabilities.speechSynthesis ? 'Supported' : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="text-slate-300">Microphone Stream API</dt>
              <dd
                className={`font-mono font-medium ${
                  capabilities.mediaDevices ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {capabilities.mediaDevices ? 'Available' : 'Unavailable'}
              </dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="text-slate-300">Web Audio Visualizer</dt>
              <dd
                className={`font-mono font-medium ${
                  capabilities.audioContext ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {capabilities.audioContext ? 'Available' : 'Unavailable'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Server Environment Guidance */}
        <section className="rounded-xl border border-slate-800/90 bg-[#0A101E] p-4">
          <h3 className="text-xs font-semibold text-slate-200">Server Environment Setup</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            All API credentials stay exclusively on the server via environment variables
            (<code className="font-mono text-cyan-300">GEMINI_API_KEY</code>,{' '}
            <code className="font-mono text-cyan-300">ELEVENLABS_API_KEY</code>,{' '}
            <code className="font-mono text-cyan-300">SEARCHAPI_API_KEY</code>). Configure them in{' '}
            <span className="text-slate-200">Settings &gt; Secrets</span> or{' '}
            <code className="font-mono text-slate-300">.env.local</code>, then run Test All above.
          </p>
        </section>
      </div>
    </div>
  );
}

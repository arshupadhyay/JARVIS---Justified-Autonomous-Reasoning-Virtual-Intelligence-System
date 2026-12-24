import { ExternalLink, Globe, Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { extractHostname, isSafeExternalUrl } from '../lib/audio-utils';
import { STARTER_PROMPTS } from '../lib/constants';
import type { ChatMessage } from '../types';

interface ChatInterfaceProps {
  messages: ChatMessage[];
  isThinking: boolean;
  interimTranscript: string;
  activityNote: string;
  onSendMessage: (text: string) => void;
  onClearConversation: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChatInterface({
  messages,
  isThinking,
  interimTranscript,
  activityNote,
  onSendMessage,
  onClearConversation,
}: ChatInterfaceProps) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, interimTranscript]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isThinking) return;
    setDraft('');
    onSendMessage(trimmed);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header Row */}
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-3.5">
        <div>
          <h2 className="font-display text-sm font-semibold tracking-wide text-slate-100">
            Session Transcript
          </h2>
          <p className="text-xs text-slate-400">
            {messages.length === 0
              ? 'Ready for voice or text commands'
              : `${messages.length} message${messages.length === 1 ? '' : 's'} in active session`}
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearConversation}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-400 whitespace-nowrap shrink-0 transition-colors hover:border-slate-700 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Scrollable Transcript Area */}
      <div className="hud-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center py-6">
            <p className="font-display text-base font-semibold text-slate-100">
              At your service.
            </p>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-400">
              Power on JARVIS to speak using the wake word &ldquo;JARVIS&rdquo;, click Speak for a
              direct voice command, or type a request below.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="cursor-pointer rounded-lg border border-slate-800 bg-[#0A101E] px-4 py-3 text-left text-sm text-slate-300 transition-colors hover:border-cyan-500/40 hover:bg-[#0D1629] hover:text-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const safeSources = (msg.sources ?? []).filter((s) => isSafeExternalUrl(s.url));

            return (
              <article
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-2 font-mono text-[11px] text-slate-500 tabular-nums">
                  <span className={isUser ? 'text-slate-300' : 'text-cyan-400'}>
                    {isUser ? 'You' : 'JARVIS'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTime(msg.timestamp)}</span>
                  {!isUser && msg.speechProvider && msg.speechProvider !== 'none' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {msg.speechProvider === 'elevenlabs' ? 'ElevenLabs' : 'Browser Voice'}
                      </span>
                    </>
                  )}
                </div>

                <div
                  className={`max-w-[92%] rounded-xl border px-4 py-3 text-[15px] leading-relaxed ${
                    isUser
                      ? 'border-cyan-500/25 bg-cyan-950/35 text-slate-100'
                      : msg.isError
                        ? 'border-rose-500/35 bg-rose-950/25 text-rose-200'
                        : 'border-slate-800 bg-[#0B1221] text-slate-100'
                  }`}
                >
                  {msg.content ? (
                    <div className="space-y-2 whitespace-pre-wrap break-words">
                      {msg.content}
                      {msg.isStreaming && (
                        <span
                          className="ml-1 inline-block h-4 w-1.5 translate-y-0.5 bg-cyan-400"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  ) : (
                    <span className="text-sm text-slate-400">
                      {activityNote || 'Formulating response...'}
                    </span>
                  )}

                  {/* Grounded SearchAPI Sources */}
                  {safeSources.length > 0 && (
                    <div className="mt-3.5 border-t border-slate-800/90 pt-3">
                      <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] text-cyan-400">
                        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Verified sources{msg.searchQuery ? ` · ${msg.searchQuery}` : ''}
                        </span>
                      </div>
                      <ul className="space-y-1.5">
                        {safeSources.map((src) => (
                          <li key={src.url} className="text-xs">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group inline-flex max-w-full items-center gap-1.5 text-slate-300 transition-colors hover:text-cyan-300"
                            >
                              <ExternalLink
                                className="h-3 w-3 shrink-0 text-slate-500 group-hover:text-cyan-400"
                                aria-hidden="true"
                              />
                              <span className="truncate underline-offset-2 group-hover:underline">
                                {src.title}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-slate-500">
                                ({src.source || extractHostname(src.url)})
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}

        {/* Live Interim Speech Transcript Preview */}
        {interimTranscript && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 px-4 py-2.5 text-sm text-cyan-200">
            <span className="mr-2 font-mono text-[11px] text-cyan-400">Listening:</span>
            <span>{interimTranscript}</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Text Command Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-slate-800/90 bg-[#080D18] p-4"
      >
        <div className="flex items-center gap-2.5">
          <label htmlFor="jarvis-command-input" className="sr-only">
            Enter a message or command for JARVIS
          </label>
          <input
            id="jarvis-command-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask JARVIS anything, or request live web information..."
            disabled={isThinking}
            maxLength={4000}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-[#0C1322] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0 transition-colors hover:bg-cyan-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}

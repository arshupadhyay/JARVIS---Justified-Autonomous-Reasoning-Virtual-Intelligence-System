import type { JarvisVisualState } from '../types';

interface VoiceVisualizerProps {
  visualState: JarvisVisualState;
  bands: number[];
}

export function VoiceVisualizer({ visualState, bands }: VoiceVisualizerProps) {
  const isOffline = visualState === 'OFFLINE';
  const isError = visualState === 'ERROR';
  const isThinking = visualState === 'THINKING';
  const isActiveAudio = visualState === 'SPEAKING' || visualState === 'LISTENING';

  const barColorClass = isOffline
    ? 'bg-slate-700/60'
    : isError
      ? 'bg-rose-400'
      : isThinking
        ? 'bg-sky-400'
        : visualState === 'LISTENING'
          ? 'bg-cyan-300'
          : 'bg-cyan-400';

  const lineColorClass = isOffline
    ? 'bg-slate-800'
    : isError
      ? 'bg-rose-500/65'
      : 'bg-cyan-400/70';

  return (
    <div
      className="flex h-12 w-full max-w-md items-center justify-center gap-2.5 px-2"
      role="img"
      aria-label={`Voice waveform visualizer: ${visualState.toLowerCase()}`}
    >
      {/* Left Horizontal Stabilizer Accent (matching uploaded waveform frame) */}
      <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
        <span className={`h-[2px] w-2.5 rounded-full ${lineColorClass}`} />
        <span className={`h-[1.5px] w-14 rounded-full ${lineColorClass}`} />
      </div>

      {/* Centered Symmetric Glowing Frequency Bars */}
      <div className="flex h-full items-center justify-center gap-1.5">
        {bands.map((level, index) => {
          const center = (bands.length - 1) / 2;
          const dist = Math.abs(index - center) / (center + 0.5);
          const bellEnvelope = Math.cos(dist * (Math.PI / 2));

          let heightRatio = 0.1;
          if (isOffline) {
            heightRatio = 0.08 + bellEnvelope * 0.06;
          } else if (isActiveAudio) {
            heightRatio = Math.max(0.14, Math.min(1, level * 1.15 * (0.45 + bellEnvelope * 0.75) + 0.12));
          } else if (isThinking) {
            heightRatio = 0.14 + ((index % 4) / 4) * 0.45 * bellEnvelope + 0.08;
          } else if (isError) {
            heightRatio = (index % 2 === 0 ? 0.42 : 0.18) * (0.5 + bellEnvelope * 0.5);
          } else {
            // ONLINE calm diamond-tapered waveform signature
            heightRatio = 0.12 + bellEnvelope * 0.34;
          }

          return (
            <span
              key={index}
              className={`h-full w-[3px] rounded-full transition-transform duration-75 ${barColorClass}`}
              style={{
                transform: `scaleY(${heightRatio.toFixed(3)})`,
                opacity: isOffline ? 0.3 : isActiveAudio ? 0.98 : 0.78,
                boxShadow:
                  isOffline
                    ? 'none'
                    : isError
                      ? '0 0 8px rgba(244, 63, 94, 0.55)'
                      : '0 0 8px rgba(34, 211, 238, 0.6)',
              }}
            />
          );
        })}
      </div>

      {/* Right Horizontal Stabilizer Accent */}
      <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
        <span className={`h-[1.5px] w-14 rounded-full ${lineColorClass}`} />
        <span className={`h-[2px] w-2.5 rounded-full ${lineColorClass}`} />
      </div>
    </div>
  );
}

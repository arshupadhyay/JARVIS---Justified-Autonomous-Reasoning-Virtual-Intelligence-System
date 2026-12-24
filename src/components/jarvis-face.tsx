import { useEffect, useState } from 'react';
import type { JarvisVisualState } from '../types';
import { HolographicRings } from './holographic-rings';

interface JarvisFaceProps {
  visualState: JarvisVisualState;
  audioAmplitude: number;
  onCoreClick: () => void;
}

export function JarvisFace({ visualState, audioAmplitude, onCoreClick }: JarvisFaceProps) {
  const [gazeOffset, setGazeOffset] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);

  // Subtle organic gaze scanning and natural blinking when active.
  useEffect(() => {
    if (visualState === 'OFFLINE') {
      setGazeOffset({ x: 0, y: 0 });
      setIsBlinking(false);
      return;
    }

    const gazeInterval = window.setInterval(
      () => {
        if (visualState === 'THINKING') {
          setGazeOffset({
            x: (Math.random() - 0.5) * 6.5,
            y: (Math.random() - 0.5) * 2.6,
          });
        } else if (visualState === 'LISTENING' || visualState === 'SPEAKING') {
          setGazeOffset({
            x: (Math.random() - 0.5) * 2.2,
            y: (Math.random() - 0.5) * 1.1,
          });
        } else {
          setGazeOffset({
            x: (Math.random() - 0.5) * 3.4,
            y: (Math.random() - 0.5) * 1.4,
          });
        }
      },
      visualState === 'THINKING' ? 500 : 2200
    );

    const blinkInterval = window.setInterval(() => {
      if (visualState === 'ONLINE' || visualState === 'SPEAKING' || visualState === 'LISTENING') {
        setIsBlinking(true);
        window.setTimeout(() => setIsBlinking(false), 135);
      }
    }, 4600);

    return () => {
      window.clearInterval(gazeInterval);
      window.clearInterval(blinkInterval);
    };
  }, [visualState]);

  const isOffline = visualState === 'OFFLINE';
  const isError = visualState === 'ERROR';
  const isThinking = visualState === 'THINKING';
  const isListening = visualState === 'LISTENING';
  const isSpeaking = visualState === 'SPEAKING';

  const primary = isOffline
    ? '#475569'
    : isError
      ? '#ef4444'
      : isListening
        ? '#00e5ff'
        : '#00c8ff';

  const secondary = isOffline
    ? '#334155'
    : isError
      ? '#f87171'
      : '#38bdf8';

  const bright = isOffline
    ? '#64748b'
    : isError
      ? '#fecaca'
      : '#d8f8ff';

  const clampedAmp = Math.max(0, Math.min(1, audioAmplitude));
  const mouthOpen = isSpeaking ? 2.5 + clampedAmp * 11 : 0;

  const irisSpinClass = isOffline
    ? ''
    : isThinking
      ? 'animate-ring-cw-fast'
      : isListening
        ? 'animate-ring-cw-mid'
        : 'animate-ring-cw-slow';

  const eyeScaleY = isOffline ? 0.08 : isBlinking ? 0.08 : 1;

  const coreLabel = isOffline
    ? 'Activate JARVIS'
    : isListening
      ? 'Stop listening'
      : 'Tap to speak to JARVIS';

  return (
    <div className="relative flex h-[340px] w-full max-w-[440px] items-center justify-center sm:h-[370px]">
      <HolographicRings visualState={visualState} audioAmplitude={audioAmplitude} />

      <button
        type="button"
        onClick={onCoreClick}
        aria-label={coreLabel}
        className="group relative z-10 flex h-[204px] w-[204px] cursor-pointer items-center justify-center rounded-full bg-transparent transition-transform duration-200 hover:scale-[1.015] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400 sm:h-[214px] sm:w-[214px]"
      >
        <svg
          viewBox="0 0 220 220"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            {/* Luminous cyan/crimson glow filter */}
            <filter id="face-neon-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="eye-intense-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Dark sculpted head obsidian gradient */}
            <radialGradient id="face-obsidian" cx="50%" cy="46%" r="54%">
              <stop offset="0%" stopColor={isError ? '#1a090d' : '#081829'} />
              <stop offset="65%" stopColor={isError ? '#120609' : '#050e1a'} />
              <stop offset="100%" stopColor="#03070f" />
            </radialGradient>

            {/* Inner rim glow fading upward around jaw & cheeks */}
            <linearGradient id="jaw-rim-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={primary} stopOpacity="0.22" />
              <stop offset="38%" stopColor={primary} stopOpacity="0.82" />
              <stop offset="82%" stopColor={bright} stopOpacity="1" />
              <stop offset="100%" stopColor={bright} stopOpacity="1" />
            </linearGradient>

            {/* Cranium dome top edge fade */}
            <linearGradient id="cranium-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={secondary} stopOpacity="0.72" />
              <stop offset="100%" stopColor={primary} stopOpacity="0.08" />
            </linearGradient>

            {/* Nose vertical highlight */}
            <linearGradient id="nose-ridge-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={primary} stopOpacity="0" />
              <stop offset="30%" stopColor={secondary} stopOpacity="0.7" />
              <stop offset="72%" stopColor={bright} stopOpacity="0.98" />
              <stop offset="100%" stopColor={primary} stopOpacity="0.25" />
            </linearGradient>

            {/* Cheekbone facet glow */}
            <linearGradient id="cheek-facet-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={bright} stopOpacity="0.92" />
              <stop offset="55%" stopColor={primary} stopOpacity="0.55" />
              <stop offset="100%" stopColor={primary} stopOpacity="0.12" />
            </linearGradient>

            {/* Luminous almond sclera gradient */}
            <radialGradient id="eye-sclera-grad" cx="50%" cy="50%" r="58%">
              <stop offset="0%" stopColor={bright} stopOpacity="1" />
              <stop offset="48%" stopColor={primary} stopOpacity="0.92" />
              <stop offset="100%" stopColor={isError ? '#450a0a' : '#062640'} stopOpacity="0.9" />
            </radialGradient>

            {/* Almond clip paths for left and right eyes */}
            <clipPath id="left-eye-clip">
              <path d="M 55 103 Q 78 96 99 113 Q 77 123 58 111 Z" />
            </clipPath>
            <clipPath id="right-eye-clip">
              <path d="M 165 103 Q 142 96 121 113 Q 143 123 162 111 Z" />
            </clipPath>
          </defs>

          {/* Subtle Inner Backlight Circle behind Head */}
          <circle
            cx="110"
            cy="112"
            r="96"
            fill="url(#face-obsidian)"
            opacity={isOffline ? 0.6 : 0.94}
          />

          {/* Sculpted Side Ear / Head Silhouette Contours */}
          <path
            d="M 46 95 C 34 108, 36 136, 51 146 M 174 95 C 186 108, 184 136, 169 146"
            fill="none"
            stroke={primary}
            strokeWidth="1.2"
            opacity={isOffline ? 0.16 : 0.42}
          />

          {/* Main Sculpted Holographic Head & Jawline Silhouette */}
          <path
            d="M 48 96 C 48 40, 172 40, 172 96 L 174 114 L 165 155 C 160 172, 134 196, 121 203 Q 110 207, 99 203 C 86 196, 60 172, 55 155 L 46 114 Z"
            fill="url(#face-obsidian)"
            stroke="url(#jaw-rim-grad)"
            strokeWidth="2.4"
            filter={isOffline ? undefined : 'url(#face-neon-glow)'}
            opacity={isOffline ? 0.36 : 0.98}
          />

          {/* Top Cranium Curved Rim Arc */}
          <path
            d="M 56 80 C 60 36, 160 36, 164 80"
            fill="none"
            stroke="url(#cranium-grad)"
            strokeWidth="1.6"
            opacity={isOffline ? 0.2 : 0.85}
          />

          {/* Sleek Angular Temple Cyber-Panel Lines */}
          <g
            fill="none"
            stroke={secondary}
            strokeWidth="1.15"
            opacity={isOffline ? 0.16 : 0.62}
          >
            <path d="M 60 58 L 60 83 L 48 92" />
            <path d="M 160 58 L 160 83 L 172 92" />
          </g>

          {/* Left & Right Glowing Cheekbone Armor Facets */}
          <g opacity={isOffline ? 0.2 : 0.92} filter={isOffline ? undefined : 'url(#face-neon-glow)'}>
            <path
              d="M 47 118 L 63 137 L 66 164 L 55 155 Z"
              fill="url(#cheek-facet-grad)"
              stroke={bright}
              strokeWidth="0.9"
            />
            <path
              d="M 173 118 L 157 137 L 154 164 L 165 155 Z"
              fill="url(#cheek-facet-grad)"
              stroke={bright}
              strokeWidth="0.9"
            />
          </g>

          {/* Sharp Sculpted Futuristic Eyebrows */}
          <g opacity={isOffline ? 0.28 : 0.98} filter={isOffline ? undefined : 'url(#face-neon-glow)'}>
            {/* Left Eyebrow */}
            <path
              d="M 49 92 L 62 84 L 100 100 L 97 104 L 62 90 L 50 95 Z"
              fill={isOffline ? '#334155' : 'rgba(0, 184, 255, 0.28)'}
              stroke={bright}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            {/* Right Eyebrow */}
            <path
              d="M 171 92 L 158 84 L 120 100 L 123 104 L 158 90 L 170 95 Z"
              fill={isOffline ? '#334155' : 'rgba(0, 184, 255, 0.28)'}
              stroke={bright}
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
          </g>

          {/* LEFT EYE ASSEMBLY */}
          <g
            style={{
              transformOrigin: '78px 109px',
              transform: `scaleY(${eyeScaleY})`,
              transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <g clipPath="url(#left-eye-clip)">
              {/* Glowing Almond Sclera */}
              <rect
                x="52"
                y="94"
                width="50"
                height="32"
                fill="url(#eye-sclera-grad)"
                opacity={isOffline ? 0.22 : 0.95}
              />
              {/* Tracking Cybernetic Iris & Rotating Pupil Reticle */}
              <g
                transform={`translate(${(78 + gazeOffset.x).toFixed(2)}, ${(110 + gazeOffset.y).toFixed(2)})`}
                style={{ transition: 'transform 220ms ease-out' }}
              >
                <circle
                  cx="0"
                  cy="0"
                  r="9.2"
                  fill={isError ? 'rgba(127, 29, 29, 0.55)' : 'rgba(2, 24, 48, 0.55)'}
                  stroke={bright}
                  strokeWidth="1.3"
                />
                <g className={irisSpinClass} style={{ transformOrigin: '0px 0px' }}>
                  <circle
                    cx="0"
                    cy="0"
                    r="7.2"
                    fill="none"
                    stroke={bright}
                    strokeWidth="1.1"
                    strokeDasharray="5 3 2 3"
                  />
                </g>
                <circle
                  cx="0"
                  cy="0"
                  r={isListening ? '4.4' : '3.6'}
                  fill={bright}
                  filter={isOffline ? undefined : 'url(#eye-intense-glow)'}
                />
                <circle cx="-1.3" cy="-1.3" r="1.2" fill="#ffffff" opacity={isOffline ? 0 : 0.95} />
              </g>
            </g>

            {/* Crisp Glowing Upper & Lower Eyelid Outline */}
            <path
              d="M 55 103 Q 78 96 99 113 Q 77 123 58 111 Z"
              fill="none"
              stroke={bright}
              strokeWidth="1.45"
              filter={isOffline ? undefined : 'url(#eye-intense-glow)'}
              opacity={isOffline ? 0.3 : 0.96}
            />
            {/* Upper lid intensity browline */}
            <path
              d="M 52 102 Q 78 93 101 112"
              fill="none"
              stroke={primary}
              strokeWidth="2.1"
              opacity={isOffline ? 0.25 : 0.92}
            />
          </g>

          {/* RIGHT EYE ASSEMBLY */}
          <g
            style={{
              transformOrigin: '142px 109px',
              transform: `scaleY(${eyeScaleY})`,
              transition: 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <g clipPath="url(#right-eye-clip)">
              <rect
                x="118"
                y="94"
                width="50"
                height="32"
                fill="url(#eye-sclera-grad)"
                opacity={isOffline ? 0.22 : 0.95}
              />
              <g
                transform={`translate(${(142 + gazeOffset.x).toFixed(2)}, ${(110 + gazeOffset.y).toFixed(2)})`}
                style={{ transition: 'transform 220ms ease-out' }}
              >
                <circle
                  cx="0"
                  cy="0"
                  r="9.2"
                  fill={isError ? 'rgba(127, 29, 29, 0.55)' : 'rgba(2, 24, 48, 0.55)'}
                  stroke={bright}
                  strokeWidth="1.3"
                />
                <g className={irisSpinClass} style={{ transformOrigin: '0px 0px' }}>
                  <circle
                    cx="0"
                    cy="0"
                    r="7.2"
                    fill="none"
                    stroke={bright}
                    strokeWidth="1.1"
                    strokeDasharray="5 3 2 3"
                  />
                </g>
                <circle
                  cx="0"
                  cy="0"
                  r={isListening ? '4.4' : '3.6'}
                  fill={bright}
                  filter={isOffline ? undefined : 'url(#eye-intense-glow)'}
                />
                <circle cx="-1.3" cy="-1.3" r="1.2" fill="#ffffff" opacity={isOffline ? 0 : 0.95} />
              </g>
            </g>

            <path
              d="M 165 103 Q 142 96 121 113 Q 143 123 162 111 Z"
              fill="none"
              stroke={bright}
              strokeWidth="1.45"
              filter={isOffline ? undefined : 'url(#eye-intense-glow)'}
              opacity={isOffline ? 0.3 : 0.96}
            />
            <path
              d="M 168 102 Q 142 93 119 112"
              fill="none"
              stroke={primary}
              strokeWidth="2.1"
              opacity={isOffline ? 0.25 : 0.92}
            />
          </g>

          {/* Sculpted Luminous Nose Bridge & Subtle Base Shading */}
          <g opacity={isOffline ? 0.22 : 0.95}>
            <path
              d="M 110 116 L 110 147"
              stroke="url(#nose-ridge-grad)"
              strokeWidth="2.2"
              strokeLinecap="round"
              filter={isOffline ? undefined : 'url(#face-neon-glow)'}
            />
            <path
              d="M 100 146 Q 110 153 120 146"
              fill="none"
              stroke={primary}
              strokeWidth="1.3"
              opacity="0.55"
            />
          </g>

          {/* Confident Holographic Mouth (Subtle Smile at Rest, Articulated While Speaking) */}
          <g
            transform="translate(110, 168)"
            opacity={isOffline ? 0.26 : 0.98}
            filter={isOffline ? undefined : 'url(#face-neon-glow)'}
          >
            {isSpeaking ? (
              <>
                {/* Articulated Vocal Aperture */}
                <path
                  d={`M -24 0 Q 0 ${(-mouthOpen * 0.55).toFixed(1)} 24 0 Q 0 ${(mouthOpen + 2.5).toFixed(1)} -24 0 Z`}
                  fill={isError ? 'rgba(239, 68, 68, 0.28)' : 'rgba(0, 216, 255, 0.26)'}
                  stroke={bright}
                  strokeWidth="1.6"
                />
                {/* Subtle luminous vocal core line */}
                <line
                  x1="-14"
                  y1={(mouthOpen * 0.18).toFixed(1)}
                  x2="14"
                  y2={(mouthOpen * 0.18).toFixed(1)}
                  stroke={bright}
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              </>
            ) : (
              <>
                {/* Calm Confident Holographic Smile (matching uploaded reference) */}
                <path
                  d="M -25 -1 Q 0 5 25 -1 Q 0 2.2 -25 -1 Z"
                  fill={bright}
                  stroke={primary}
                  strokeWidth="0.9"
                />
              </>
            )}
            {/* Subtle lower lip / chin accent */}
            <path
              d="M -9 10 Q 0 12.5 9 10"
              fill="none"
              stroke={primary}
              strokeWidth="1.15"
              opacity="0.48"
            />
          </g>

          {/* Bright Reinforced Chin Edge Highlight */}
          <path
            d="M 76 184 C 90 197, 99 202, 110 205 C 121 202, 130 197, 144 184"
            fill="none"
            stroke={bright}
            strokeWidth="2.2"
            strokeLinecap="round"
            filter={isOffline ? undefined : 'url(#face-neon-glow)'}
            opacity={isOffline ? 0.2 : 0.95}
          />
        </svg>
      </button>
    </div>
  );
}

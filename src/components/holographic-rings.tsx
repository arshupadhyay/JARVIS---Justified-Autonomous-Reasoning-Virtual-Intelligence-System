import { useEffect, useRef } from 'react';
import type { JarvisVisualState } from '../types';

interface HolographicRingsProps {
  visualState: JarvisVisualState;
  audioAmplitude: number;
}

interface Particle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  drift: number;
}

function getStatePalette(state: JarvisVisualState) {
  switch (state) {
    case 'OFFLINE':
      return {
        primary: '#334155',
        secondary: '#1e293b',
        bright: '#64748b',
        glow: 'rgba(56, 189, 248, 0.05)',
        particleRgb: '100, 116, 139',
      };
    case 'ERROR':
      return {
        primary: '#ef4444',
        secondary: '#f97316',
        bright: '#fca5a5',
        glow: 'rgba(239, 68, 68, 0.36)',
        particleRgb: '248, 113, 113',
      };
    case 'THINKING':
      return {
        primary: '#0ea5e9',
        secondary: '#38bdf8',
        bright: '#bae6fd',
        glow: 'rgba(56, 189, 248, 0.42)',
        particleRgb: '56, 189, 248',
      };
    case 'LISTENING':
      return {
        primary: '#00d8ff',
        secondary: '#38bdf8',
        bright: '#e0faff',
        glow: 'rgba(0, 216, 255, 0.46)',
        particleRgb: '34, 211, 238',
      };
    case 'SPEAKING':
      return {
        primary: '#00c8ff',
        secondary: '#38bdf8',
        bright: '#ccf6ff',
        glow: 'rgba(0, 200, 255, 0.48)',
        particleRgb: '103, 232, 249',
      };
    case 'ONLINE':
    default:
      return {
        primary: '#00b8ff',
        secondary: '#38bdf8',
        bright: '#a5f3fc',
        glow: 'rgba(0, 184, 255, 0.32)',
        particleRgb: '56, 189, 248',
      };
  }
}

export function HolographicRings({ visualState, audioAmplitude }: HolographicRingsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(visualState);
  stateRef.current = visualState;
  const ampRef = useRef(audioAmplitude);
  ampRef.current = audioAmplitude;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const width = 440;
    const height = 360;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const particles: Particle[] = Array.from({ length: 30 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 30 + Math.random() * 0.4,
      radius: 112 + Math.random() * 68,
      speed: (0.0018 + Math.random() * 0.0038) * (i % 2 === 0 ? 1 : -1),
      size: 1 + Math.random() * 1.6,
      alpha: 0.25 + Math.random() * 0.6,
      drift: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let frame = 0;

    const draw = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);
      const currentState = stateRef.current;
      const palette = getStatePalette(currentState);
      const cx = width / 2;
      const cy = height / 2;

      const speedMultiplier =
        currentState === 'OFFLINE'
          ? 0.12
          : currentState === 'THINKING'
            ? 2.8
            : currentState === 'SPEAKING'
              ? 1.6 + ampRef.current * 1.4
              : currentState === 'LISTENING'
                ? 1.4
                : currentState === 'ERROR'
                  ? 0.55
                  : 0.8;

      const opacityMultiplier = currentState === 'OFFLINE' ? 0.22 : 1;

      for (const p of particles) {
        if (!prefersReduced) {
          p.angle += p.speed * speedMultiplier;
          p.drift += 0.018 * speedMultiplier;
        }
        const radialOffset = Math.sin(p.drift) * (3 + ampRef.current * 8);
        const r = p.radius + radialOffset;
        const x = cx + Math.cos(p.angle) * r;
        const y = cy + Math.sin(p.angle) * r;

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${palette.particleRgb}, ${(p.alpha * opacityMultiplier).toFixed(3)})`;
        ctx.fill();
      }

      if (currentState === 'THINKING' && !prefersReduced) {
        const sweepAngle = (frame * 0.055) % (Math.PI * 2);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(sweepAngle) * 102, cy + Math.sin(sweepAngle) * 102);
        ctx.lineTo(cx + Math.cos(sweepAngle) * 164, cy + Math.sin(sweepAngle) * 164);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const palette = getStatePalette(visualState);
  const isOffline = visualState === 'OFFLINE';

  const outerRingClass =
    visualState === 'OFFLINE'
      ? ''
      : visualState === 'THINKING'
        ? 'animate-ring-cw-fast'
        : visualState === 'SPEAKING'
          ? 'animate-ring-cw-speaking'
          : 'animate-ring-cw-slow';

  const middleRingClass =
    visualState === 'OFFLINE'
      ? ''
      : visualState === 'THINKING'
        ? 'animate-ring-ccw-fast'
        : visualState === 'SPEAKING'
          ? 'animate-ring-ccw-speaking'
          : 'animate-ring-ccw-slow';

  const innerRingClass =
    visualState === 'OFFLINE'
      ? ''
      : visualState === 'THINKING'
        ? 'animate-ring-cw-fast'
        : visualState === 'LISTENING'
          ? 'animate-ring-cw-mid'
          : 'animate-ring-cw-slow';

  const haloScale =
    1 + (visualState === 'SPEAKING' || visualState === 'LISTENING' ? audioAmplitude * 0.08 : 0);

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {/* Ambient Electric-Blue Holographic Bloom */}
      <div
        className={`absolute h-80 w-80 rounded-full transition-opacity duration-500 ${
          visualState === 'LISTENING' ? 'animate-halo-pulse' : ''
        }`}
        style={{
          background: `radial-gradient(circle, ${palette.glow} 0%, rgba(5, 8, 15, 0) 70%)`,
          transform: `scale(${haloScale.toFixed(3)})`,
          opacity: isOffline ? 0.2 : 1,
        }}
      />

      {/* Floating Holographic Micro-Particles */}
      <canvas
        ref={canvasRef}
        className="absolute h-[360px] w-[440px] max-w-full"
        aria-hidden="true"
      />

      {/* Three Concentric Holographic Rings + Horizontal Stabilizer Wings */}
      <svg
        viewBox="0 0 440 360"
        className="relative h-[330px] w-[404px] max-w-full sm:h-[360px] sm:w-[440px]"
        aria-hidden="true"
      >
        <defs>
          <filter id="jarvis-ring-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="wing-left" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.primary} stopOpacity="0" />
            <stop offset="55%" stopColor={palette.primary} stopOpacity="0.85" />
            <stop offset="100%" stopColor={palette.bright} stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wing-right" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.bright} stopOpacity="1" />
            <stop offset="45%" stopColor={palette.primary} stopOpacity="0.85" />
            <stop offset="100%" stopColor={palette.primary} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Horizontal Holographic Side Wing Stabilizers */}
        <g opacity={isOffline ? 0.22 : 0.92} filter="url(#jarvis-ring-glow)">
          {/* Left Wing */}
          <line x1="12" y1="180" x2="62" y2="180" stroke="url(#wing-left)" strokeWidth="1.5" />
          <line x1="26" y1="172" x2="58" y2="172" stroke="url(#wing-left)" strokeWidth="2.4" />
          <circle cx="16" cy="172" r="1.2" fill={palette.bright} opacity="0.7" />
          <circle cx="21" cy="172" r="1.2" fill={palette.bright} opacity="0.85" />
          <line x1="42" y1="186" x2="63" y2="186" stroke="url(#wing-left)" strokeWidth="1" opacity="0.7" />

          {/* Right Wing */}
          <line x1="378" y1="180" x2="428" y2="180" stroke="url(#wing-right)" strokeWidth="1.5" />
          <line x1="382" y1="172" x2="414" y2="172" stroke="url(#wing-right)" strokeWidth="2.4" />
          <circle cx="419" cy="172" r="1.2" fill={palette.bright} opacity="0.85" />
          <circle cx="424" cy="172" r="1.2" fill={palette.bright} opacity="0.7" />
          <line x1="377" y1="186" x2="398" y2="186" stroke="url(#wing-right)" strokeWidth="1" opacity="0.7" />
        </g>

        {/* Ring 1: Outer Perimeter Halo & Segmented Arcs */}
        <g
          className={outerRingClass}
          style={{ transformOrigin: '220px 180px' }}
          opacity={isOffline ? 0.26 : 0.94}
        >
          {/* Delicate outer whisper arcs */}
          <circle
            cx="220"
            cy="180"
            r="164"
            fill="none"
            stroke={palette.primary}
            strokeWidth="1.1"
            strokeDasharray="44 68 22 92"
            opacity="0.55"
          />
          {/* Continuous crisp perimeter rail */}
          <circle
            cx="220"
            cy="180"
            r="153"
            fill="none"
            stroke={palette.primary}
            strokeWidth="1.3"
            opacity="0.7"
          />
          {/* Four glowing outer arc highlights */}
          <circle
            cx="220"
            cy="180"
            r="153"
            fill="none"
            stroke={palette.bright}
            strokeWidth="4"
            strokeDasharray="52 188 46 194"
            strokeDashoffset="26"
            filter="url(#jarvis-ring-glow)"
          />
        </g>

        {/* Ring 2: Dense Calibration Ticks & Bold Segmented Orbital Blocks */}
        <g
          className={middleRingClass}
          style={{ transformOrigin: '220px 180px' }}
          opacity={isOffline ? 0.25 : 0.96}
        >
          {/* Fine 72-tick radial calibration dial */}
          {Array.from({ length: 72 }, (_, idx) => {
            const deg = idx * 5;
            const major = idx % 6 === 0;
            return (
              <line
                key={deg}
                x1="220"
                y1={major ? '36' : '39'}
                x2="220"
                y2="45"
                stroke={major ? palette.bright : palette.primary}
                strokeWidth={major ? '1.6' : '0.9'}
                opacity={major ? '0.9' : '0.45'}
                transform={`rotate(${deg} 220 180)`}
              />
            );
          })}
          {/* Recessed orbital groove */}
          <circle
            cx="220"
            cy="180"
            r="130"
            fill="none"
            stroke={palette.primary}
            strokeWidth="1.4"
            opacity="0.6"
          />
          {/* Bold segmented glowing orbital blocks (matching uploaded HUD ring) */}
          <circle
            cx="220"
            cy="180"
            r="125"
            fill="none"
            stroke={palette.secondary}
            strokeWidth="7"
            strokeDasharray="78 118 58 138 66 126 52 150"
            strokeDashoffset="44"
            filter="url(#jarvis-ring-glow)"
          />
          <circle
            cx="220"
            cy="180"
            r="125"
            fill="none"
            stroke={palette.bright}
            strokeWidth="2.2"
            strokeDasharray="74 122 54 142 62 130 48 154"
            strokeDashoffset="42"
            opacity="0.85"
          />
        </g>

        {/* Ring 3: Inner Core Aperture & Crown Highlight */}
        <g
          className={innerRingClass}
          style={{ transformOrigin: '220px 180px' }}
          opacity={isOffline ? 0.28 : 0.96}
        >
          <circle
            cx="220"
            cy="180"
            r="112"
            fill="none"
            stroke={palette.primary}
            strokeWidth="1.5"
            opacity="0.72"
          />
          <circle
            cx="220"
            cy="180"
            r="107"
            fill="none"
            stroke={palette.bright}
            strokeWidth="3.2"
            strokeDasharray="64 114 48 128 56 262"
            strokeDashoffset="32"
            filter="url(#jarvis-ring-glow)"
          />
          <circle
            cx="220"
            cy="180"
            r="102"
            fill="none"
            stroke={palette.primary}
            strokeWidth="0.9"
            strokeDasharray="3 7"
            opacity="0.5"
          />
        </g>
      </svg>

      {/* Holographic Scanning Sweep Line across the Face Aperture */}
      {!isOffline && (
        <div className="absolute h-52 w-52 overflow-hidden rounded-full">
          <div
            className={`h-14 w-full ${
              visualState === 'THINKING' ? 'animate-scan-fast' : 'animate-scan-slow'
            }`}
            style={{
              background:
                visualState === 'ERROR'
                  ? 'linear-gradient(180deg, transparent 0%, rgba(239, 68, 68, 0.3) 50%, transparent 100%)'
                  : 'linear-gradient(180deg, transparent 0%, rgba(0, 216, 255, 0.26) 50%, transparent 100%)',
            }}
          />
        </div>
      )}
    </div>
  );
}

'use client';

import { forwardRef, useId } from 'react';

import { rng, type NailIdea, type NailPaint, type NailShape } from '@/lib/nail-ideas';

// Dedos de menique a pulgar: posicion, altura de la punta y ancho (sobre un lienzo de 300).
const FINGERS = [
  { x: 44, top: 132, w: 40 },
  { x: 96, top: 96, w: 45 },
  { x: 150, top: 80, w: 47 },
  { x: 204, top: 96, w: 45 },
  { x: 256, top: 138, w: 40 },
];
const LENGTH = { cortas: 1.2, medias: 1.6, largas: 2.1 } as const;

function nailPath(shape: NailShape, w: number, h: number): string {
  const r = w * 0.3; // esquina de la base (cuticula)
  const base = `L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r}`;
  if (shape === 'cuadrada') {
    const c = w * 0.1;
    return `M 0 ${c} Q 0 0 ${c} 0 L ${w - c} 0 Q ${w} 0 ${w} ${c} ${base} Z`;
  }
  if (shape === 'redonda') {
    return `M 0 ${w / 2} A ${w / 2} ${w / 2} 0 0 1 ${w} ${w / 2} ${base} Z`;
  }
  if (shape === 'stiletto') {
    return `M 0 ${h * 0.55} Q ${w * 0.12} ${h * 0.2} ${w / 2} 0 Q ${w * 0.88} ${h * 0.2} ${w} ${h * 0.55} ${base} Z`;
  }
  // almendra
  return `M 0 ${h * 0.5} C 0 ${h * 0.18} ${w * 0.25} 0 ${w / 2} 0 C ${w * 0.75} 0 ${w} ${h * 0.18} ${w} ${h * 0.5} ${base} Z`;
}

type R = () => number;
const between = (r: R, min: number, max: number) => min + r() * (max - min);

/** Flor de petalos redondeados o margarita de petalos finos, con su centro. */
function Flower({ cx, cy, size, color, daisy, rot }: { cx: number; cy: number; size: number; color: string; daisy: boolean; rot: number }) {
  const n = daisy ? 8 : 5;
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${rot})`}>
      {Array.from({ length: n }, (_, i) => (
        <ellipse
          key={i}
          cx={0}
          cy={-size * 0.58}
          rx={size * (daisy ? 0.17 : 0.34)}
          ry={size * 0.46}
          fill={color}
          stroke="#000"
          strokeOpacity={0.08}
          strokeWidth={0.4}
          transform={`rotate(${(i * 360) / n})`}
        />
      ))}
      <circle r={size * (daisy ? 0.24 : 0.2)} fill={daisy ? '#F2B441' : '#FFF3C4'} stroke="#000" strokeOpacity={0.12} strokeWidth={0.4} />
    </g>
  );
}

function Leaf({ x, y, len, angle, color }: { x: number; y: number; len: number; angle: number; color: string }) {
  return (
    <path
      d={`M0 0 Q ${len * 0.5} ${-len * 0.34} ${len} 0 Q ${len * 0.5} ${len * 0.34} 0 0 Z`}
      fill={color}
      transform={`translate(${x} ${y}) rotate(${angle})`}
    />
  );
}

const heart = (s: number) =>
  `M0 ${s * 0.3} C ${-s * 0.1} ${-s * 0.2} ${-s} ${-s * 0.25} ${-s} ${s * 0.35} C ${-s} ${s * 0.95} ${-s * 0.2} ${s * 1.25} 0 ${s * 1.7} C ${s * 0.2} ${s * 1.25} ${s} ${s * 0.95} ${s} ${s * 0.35} C ${s} ${-s * 0.25} ${s * 0.1} ${-s * 0.2} 0 ${s * 0.3} Z`;

/** Destello de cuatro puntas. */
const sparkle = (s: number) =>
  `M0 ${-s} Q ${s * 0.14} ${-s * 0.14} ${s} 0 Q ${s * 0.14} ${s * 0.14} 0 ${s} Q ${-s * 0.14} ${s * 0.14} ${-s} 0 Q ${-s * 0.14} ${-s * 0.14} 0 ${-s} Z`;

function Decoration({ p, w, h, id, r, shape }: { p: NailPaint; w: number; h: number; id: string; r: R; shape: NailShape }) {
  switch (p.kind) {
    case 'french': {
      // Linea de sonrisa: clasica, profunda en V (puntiagudas) o doble.
      const style = r();
      const pointed = shape === 'stiletto' || shape === 'almendra';
      const t = h * between(r, 0.2, 0.28);
      if (pointed && style < 0.4) {
        return <path d={`M0 0 H${w} V${t * 0.9} L${w / 2} ${t * 2.1} L0 ${t * 0.9} Z`} fill={p.accent} />;
      }
      const smile = (y: number, depth: number) => `M0 ${y - depth} Q ${w / 2} ${y + depth} ${w} ${y - depth}`;
      return (
        <>
          <path d={`${smile(t, t * 0.55)} V0 H0 Z`} fill={p.accent} />
          {style > 0.75 && <path d={smile(t + h * 0.09, t * 0.55)} fill="none" stroke={p.accent} strokeWidth={1.1} />}
        </>
      );
    }
    case 'ombre':
      return <rect width={w} height={h} fill={`url(#${id}-g)`} />;
    case 'aura':
      return <rect width={w} height={h} fill={`url(#${id}-a)`} />;
    case 'brillo':
      return (
        <>
          <rect width={w} height={h} fill={`url(#${id}-s)`} />
          {Array.from({ length: 60 }, (_, i) => {
            const y = Math.pow(r(), 1.9) * h;
            return <circle key={i} cx={r() * w} cy={y} r={between(r, 0.5, 1.6)} fill={r() < 0.4 ? '#ffffff' : p.accent} opacity={between(r, 0.7, 1)} />;
          })}
          {[0, 1].map((k) => (
            <path key={k} d={sparkle(w * between(r, 0.09, 0.14))} fill="#fff" transform={`translate(${between(r, 0.25, 0.75) * w} ${between(r, 0.12, 0.5) * h})`} />
          ))}
        </>
      );
    case 'flores': {
      const daisy = r() < 0.5;
      const big = r() < 0.5; // una flor grande con hojas, o un ramito de varias
      const green = '#6FA27C';
      if (big) {
        const cx = w * between(r, 0.42, 0.58);
        const cy = h * between(r, 0.4, 0.55);
        const size = w * 0.3;
        return (
          <>
            <Leaf x={cx} y={cy} len={size * 1.5} angle={between(r, 110, 140)} color={green} />
            <Leaf x={cx} y={cy} len={size * 1.4} angle={between(r, 30, 60)} color={green} />
            <Flower cx={cx} cy={cy} size={size} color={p.accent} daisy={daisy} rot={r() * 72} />
          </>
        );
      }
      return (
        <>
          {[0.26, 0.52, 0.78].map((ty, i) => {
            const cx = w * (i % 2 ? between(r, 0.58, 0.72) : between(r, 0.28, 0.42));
            return <Flower key={i} cx={cx} cy={h * ty} size={w * between(r, 0.15, 0.2)} color={p.accent} daisy={daisy} rot={r() * 72} />;
          })}
          {[0, 1, 2, 3].map((i) => (
            <circle key={`d${i}`} cx={r() * w} cy={between(r, 0.15, 0.9) * h} r={w * 0.025} fill={p.accent} opacity={0.8} />
          ))}
        </>
      );
    }
    case 'hojas': {
      // Rama que sube en diagonal con hojas a ambos lados.
      const x0 = w * between(r, 0.2, 0.35);
      const x1 = w * between(r, 0.6, 0.78);
      const y0 = h * 0.9;
      const y1 = h * 0.2;
      const angle = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
      return (
        <>
          <path d={`M${x0} ${y0} Q ${w * 0.3} ${h * 0.5} ${x1} ${y1}`} fill="none" stroke={p.accent} strokeWidth={1} strokeLinecap="round" />
          {[0.2, 0.38, 0.56, 0.74, 0.9].map((t, i) => {
            const x = x0 + (x1 - x0) * t - (1 - t) * t * w * 0.25;
            const y = y0 + (y1 - y0) * t;
            return <Leaf key={i} x={x} y={y} len={w * between(r, 0.2, 0.28)} angle={angle + (i % 2 ? 50 : -50)} color={p.accent} />;
          })}
        </>
      );
    }
    case 'corazones': {
      if (r() < 0.45) {
        const s = w * 0.2;
        return <path d={heart(s)} fill={p.accent} transform={`translate(${w / 2} ${h * 0.5 - s * 0.8})`} />;
      }
      return (
        <>
          {[0.2, 0.45, 0.7].map((ty, i) => (
            <path
              key={i}
              d={heart(w * between(r, 0.07, 0.11))}
              fill={p.accent}
              transform={`translate(${w * (i % 2 ? between(r, 0.6, 0.72) : between(r, 0.28, 0.4))} ${h * ty}) rotate(${between(r, -20, 20)})`}
            />
          ))}
        </>
      );
    }
    case 'estrellas':
      return (
        <>
          <path d={sparkle(w * 0.22)} fill={p.accent} transform={`translate(${w * between(r, 0.4, 0.6)} ${h * between(r, 0.35, 0.5)})`} />
          {[0, 1, 2].map((i) => (
            <path key={i} d={sparkle(w * between(r, 0.07, 0.11))} fill={p.accent} transform={`translate(${between(r, 0.18, 0.82) * w} ${between(r, 0.15, 0.88) * h})`} />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <circle key={`d${i}`} cx={between(r, 0.15, 0.85) * w} cy={between(r, 0.12, 0.9) * h} r={w * 0.022} fill={p.accent} />
          ))}
        </>
      );
    case 'ondas': {
      const filled = r() < 0.5;
      const wave = (y: number, a: number) =>
        `M${-2} ${y} C ${w * 0.25} ${y - a} ${w * 0.35} ${y + a} ${w / 2} ${y} S ${w * 0.75} ${y - a} ${w + 2} ${y}`;
      if (filled) {
        const y = h * between(r, 0.4, 0.55);
        return (
          <>
            <path d={`${wave(y, h * 0.12)} V${h} H-2 Z`} fill={p.accent} />
            <path d={wave(y - h * 0.08, h * 0.12)} fill="none" stroke={p.accent} strokeWidth={1} opacity={0.7} />
          </>
        );
      }
      return (
        <>
          {[0.3, 0.48, 0.66].map((t) => (
            <path key={t} d={wave(h * t, h * 0.07)} fill="none" stroke={p.accent} strokeWidth={1.6} strokeLinecap="round" />
          ))}
        </>
      );
    }
    case 'lineas': {
      const style = r();
      if (style < 0.34) {
        return (
          <>
            {[0.36, 0.5, 0.64].map((t) => (
              <line key={t} x1={0} y1={h * (t + 0.1)} x2={w} y2={h * (t - 0.1)} stroke={p.accent} strokeWidth={1.6} />
            ))}
          </>
        );
      }
      if (style < 0.67) {
        return (
          <>
            <line x1={w / 2} y1={0} x2={w / 2} y2={h} stroke={p.accent} strokeWidth={1.8} />
            <circle cx={w / 2} cy={h * 0.82} r={w * 0.07} fill={p.accent} />
          </>
        );
      }
      // Curva de espacio negativo que cruza la una.
      return <path d={`M0 ${h * 0.75} Q ${w * 0.9} ${h * 0.6} ${w * 0.75} 0`} fill="none" stroke={p.accent} strokeWidth={2} strokeLinecap="round" />;
    }
    case 'marmol':
      return (
        <>
          {[0, 1, 2].map((k) => {
            let x = between(r, 0.1, 0.9) * w;
            let d = `M${x.toFixed(1)} 0`;
            for (let i = 1; i <= 5; i++) {
              const nx = x + (r() - 0.5) * w * 0.55;
              d += ` Q ${(x + (r() - 0.5) * w * 0.3).toFixed(1)} ${(((i - 0.5) * h) / 5).toFixed(1)} ${nx.toFixed(1)} ${((i * h) / 5).toFixed(1)}`;
              x = nx;
            }
            return <path key={k} d={d} fill="none" stroke={p.accent} strokeWidth={k === 0 ? 1.4 : 0.6} opacity={k === 0 ? 0.85 : 0.5} strokeLinecap="round" />;
          })}
        </>
      );
    case 'puntos': {
      if (r() < 0.5) {
        // Puntos que se van haciendo pequenos hacia la punta.
        return (
          <>
            {[0.85, 0.68, 0.53, 0.4, 0.29].map((t, i) => (
              <circle key={t} cx={w / 2} cy={h * t} r={w * (0.085 - i * 0.012)} fill={p.accent} />
            ))}
          </>
        );
      }
      return (
        <>
          {[0.24, 0.42, 0.6, 0.78].flatMap((ty, row) =>
            (row % 2 ? [0.5] : [0.28, 0.72]).map((tx) => <circle key={`${ty}-${tx}`} cx={w * tx} cy={h * ty} r={w * 0.06} fill={p.accent} />),
          )}
        </>
      );
    }
    default:
      // Liso: a veces lleva una piedrita junto a la cuticula.
      return r() < 0.2 ? (
        <circle cx={w / 2} cy={h * 0.86} r={w * 0.07} fill="#FFFDF5" stroke="#C9A24A" strokeWidth={0.8} />
      ) : null;
  }
}

/** Dibujo de una mano con la idea de unas. Es una ilustracion orientativa, no una foto. */
export const NailArt = forwardRef<SVGSVGElement, { idea: NailIdea; className?: string }>(function NailArt(
  { idea, className },
  ref,
) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const random = rng(idea.seed * 31 + 7);
  const bgTop = '#FBF3F1';
  const bgBottom = '#F1DFDD';
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 300 300"
      className={className}
      role="img"
      aria-label="Idea de diseño de uñas"
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={bgTop} />
          <stop offset="1" stopColor={bgBottom} />
        </linearGradient>
        {idea.nails.map((p, i) => (
          <linearGradient key={i} id={`${uid}-${i}-g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.accent} />
            <stop offset="0.85" stopColor={p.base} />
          </linearGradient>
        ))}
        {idea.nails.map((p, i) => (
          <radialGradient key={`a${i}`} id={`${uid}-${i}-a`} cx="0.5" cy="0.52" r="0.55">
            <stop offset="0" stopColor={p.accent} />
            <stop offset="0.45" stopColor={p.accent} stopOpacity={0.75} />
            <stop offset="1" stopColor={p.accent} stopOpacity={0} />
          </radialGradient>
        ))}
        {idea.nails.map((p, i) => (
          <linearGradient key={`s${i}`} id={`${uid}-${i}-s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.accent} stopOpacity={0.55} />
            <stop offset="0.7" stopColor={p.accent} stopOpacity={0} />
          </linearGradient>
        ))}
      </defs>
      <rect width="300" height="300" fill={`url(#${uid}-bg)`} />
      {FINGERS.map((f, i) => (
        <rect key={`s${i}`} x={f.x - f.w / 2 + 5} y={f.top + 6} width={f.w} height={320} rx={f.w / 2} fill="#000" opacity={0.07} />
      ))}
      {FINGERS.map((f, i) => {
        const p = idea.nails[i];
        const w = f.w * 0.84;
        const h = w * LENGTH[idea.length];
        const cuticle = f.top + f.w * 1.42; // donde nace la una; las largas sobresalen del dedo
        const d = nailPath(idea.shape, w, h);
        const id = `${uid}-${i}`;
        return (
          <g key={i}>
            <rect x={f.x - f.w / 2} y={f.top} width={f.w} height={320} rx={f.w / 2} fill={idea.skin} stroke="#000" strokeOpacity={0.12} strokeWidth={1} />
            <line x1={f.x - f.w / 2 + 7} y1={f.top + f.w * 2.6} x2={f.x + f.w / 2 - 7} y2={f.top + f.w * 2.62} stroke="#000" strokeOpacity={0.1} strokeWidth={1} />
            <g transform={`translate(${f.x - w / 2} ${cuticle - h})`}>
              <clipPath id={`${id}-c`}>
                <path d={d} />
              </clipPath>
              <g clipPath={`url(#${id}-c)`}>
                <rect width={w} height={h} fill={p.base} />
                <Decoration p={p} w={w} h={h} id={id} r={random} shape={idea.shape} />
                <ellipse cx={w * 0.27} cy={h * 0.5} rx={w * 0.09} ry={h * 0.3} fill="#fff" opacity={0.28} />
              </g>
              <path d={d} fill="none" stroke="#000" strokeOpacity={0.08} strokeWidth={0.8} />
            </g>
          </g>
        );
      })}
    </svg>
  );
});

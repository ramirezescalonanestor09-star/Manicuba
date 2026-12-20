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

function Decoration({ p, w, h, id, r }: { p: NailPaint; w: number; h: number; id: string; r: () => number }) {
  switch (p.kind) {
    case 'french':
      return <ellipse cx={w / 2} cy={h * 0.04} rx={w * 0.75} ry={h * 0.24} fill={p.accent} />;
    case 'ombre':
      return <rect width={w} height={h} fill={`url(#${id}-g)`} />;
    case 'brillo':
      return (
        <>
          {Array.from({ length: 46 }, (_, i) => {
            const y = Math.pow(r(), 1.7) * h;
            return (
              <circle
                key={i}
                cx={r() * w}
                cy={y}
                r={0.6 + r() * 1.5}
                fill={r() < 0.35 ? '#ffffff' : p.accent}
                opacity={0.75 + r() * 0.25}
              />
            );
          })}
        </>
      );
    case 'flores':
      return (
        <>
          {[0, 1].map((k) => {
            const cx = w * (0.3 + r() * 0.4);
            const cy = h * (0.28 + k * 0.38 + r() * 0.08);
            const rad = w * 0.13;
            return (
              <g key={k}>
                {[0, 1, 2, 3, 4].map((i) => {
                  const a = (i * 2 * Math.PI) / 5;
                  return <circle key={i} cx={cx + Math.cos(a) * rad} cy={cy + Math.sin(a) * rad} r={rad * 0.72} fill={p.accent} />;
                })}
                <circle cx={cx} cy={cy} r={rad * 0.5} fill="#F7DC6F" />
              </g>
            );
          })}
        </>
      );
    case 'lineas':
      return (
        <>
          {[0.34, 0.52, 0.7].map((t) => (
            <line key={t} x1={w * 0.1} y1={h * t} x2={w * 0.9} y2={h * (t - 0.1)} stroke={p.accent} strokeWidth={1.8} strokeLinecap="round" />
          ))}
        </>
      );
    case 'marmol':
      return (
        <>
          {[0, 1, 2, 3].map((k) => {
            let x = r() * w;
            const pts = [`${x.toFixed(1)},0`];
            for (let i = 1; i <= 6; i++) {
              x += (r() - 0.5) * w * 0.5;
              pts.push(`${x.toFixed(1)},${((i * h) / 6).toFixed(1)}`);
            }
            return <polyline key={k} points={pts.join(' ')} fill="none" stroke={p.accent} strokeWidth={0.7 + r() * 1.1} opacity={0.8} />;
          })}
        </>
      );
    case 'puntos':
      return (
        <>
          {[0.28, 0.5, 0.72].flatMap((ty, row) =>
            (row % 2 ? [0.5] : [0.3, 0.7]).map((tx) => (
              <circle key={`${ty}-${tx}`} cx={w * tx} cy={h * ty} r={w * 0.075} fill={p.accent} />
            )),
          )}
        </>
      );
    default:
      return null;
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
      aria-label="Idea de diseno de unas"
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
                <Decoration p={p} w={w} h={h} id={id} r={random} />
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

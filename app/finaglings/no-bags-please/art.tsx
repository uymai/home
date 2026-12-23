// Simple inline-SVG drawings of every item. viewBox is 120 × 140; the floor is at y = 130.

import type { ReactNode } from 'react';

const S = { stroke: '#1f2937', strokeWidth: 2, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

function Wheel({ x, y = 128 }: { x: number; y?: number }) {
  return <circle cx={x} cy={y} r={5} fill="#111827" {...S} />;
}

function GuitarBag({ floppy, lumpy }: { floppy?: boolean; lumpy?: boolean }) {
  return (
    <g {...S}>
      <path
        d={
          floppy
            ? 'M60 20 q8 0 8 10 l-1 30 q18 6 16 30 q-4 30 -23 38 q-22 -6 -24 -36 q2 -22 16 -30 l-1 -32 q1 -10 9 -10z'
            : 'M60 18 q8 0 8 10 l0 30 q22 6 22 34 q0 34 -30 36 q-30 -2 -30 -36 q0 -28 22 -34 l0 -30 q0 -10 8 -10z'
        }
        fill="#334155"
        transform={floppy ? 'rotate(8 60 80)' : undefined}
      />
      <path d="M52 58 q8 4 16 0" fill="none" stroke="#94a3b8" />
      {lumpy && (
        <>
          <circle cx={48} cy={96} r={8} fill="#475569" />
          <circle cx={72} cy={104} r={10} fill="#475569" />
          <ellipse cx={60} cy={80} rx={9} ry={6} fill="#475569" />
        </>
      )}
    </g>
  );
}

const ART: Record<string, ReactNode> = {
  backpack: (
    <g {...S}>
      <rect x={30} y={40} width={60} height={86} rx={18} fill="#2563eb" />
      <rect x={40} y={80} width={40} height={32} rx={8} fill="#1d4ed8" />
      <path d="M44 40 q16 -22 32 0" fill="none" strokeWidth={5} stroke="#1e3a8a" />
      <line x1={42} y1={86} x2={78} y2={86} stroke="#fbbf24" />
      <circle cx={84} cy={70} r={6} fill="#92400e" />
    </g>
  ),
  purse: (
    <g {...S}>
      <path d="M38 76 q22 -56 44 0" fill="none" strokeWidth={4} stroke="#7c2d12" />
      <path d="M26 76 h68 l-8 50 h-52z" fill="#db2777" />
      <rect x={54} y={80} width={12} height={8} rx={2} fill="#fbbf24" />
    </g>
  ),
  tote: (
    <g {...S}>
      <path d="M44 60 q0 -26 10 -26 M76 60 q0 -26 -10 -26" fill="none" strokeWidth={4} stroke="#a16207" />
      <path d="M30 58 h60 l4 70 h-68z" fill="#fef3c7" />
      <circle cx={60} cy={92} r={14} fill="none" stroke="#dc2626" strokeWidth={3} />
      <path d="M54 92 l6 -8 l6 8" fill="none" stroke="#dc2626" />
    </g>
  ),
  duffel: (
    <g {...S}>
      <path d="M36 78 q24 -30 48 0" fill="none" strokeWidth={4} />
      <rect x={14} y={76} width={92} height={50} rx={24} fill="#065f46" />
      <line x1={26} y1={86} x2={94} y2={86} stroke="#a7f3d0" />
      <path d="M50 104 q6 -8 12 0" fill="none" stroke="#6ee7b7" />
    </g>
  ),
  'fanny-pack': (
    <g {...S}>
      <path d="M6 96 q54 -18 108 0" fill="none" strokeWidth={5} stroke="#111827" />
      <path d="M34 90 q26 -12 52 0 l-4 26 q-22 8 -44 0z" fill="#a855f7" />
      <path d="M38 100 q22 -6 44 0" fill="none" stroke="#f0abfc" />
    </g>
  ),
  'hockey-bag': (
    <g {...S}>
      <path d="M30 70 q30 -24 60 0" fill="none" strokeWidth={5} />
      <rect x={6} y={68} width={108} height={60} rx={12} fill="#111827" />
      <rect x={6} y={90} width={108} height={8} fill="#dc2626" />
      <line x1={70} y1={30} x2={110} y2={128} strokeWidth={4} stroke="#78350f" />
    </g>
  ),
  'shopping-bag': (
    <g {...S}>
      <path d="M44 56 q0 -24 16 -24 q16 0 16 24" fill="none" strokeWidth={4} />
      <path d="M28 56 h64 l-4 72 h-56z" fill="#dc2626" />
      <polygon points="60,74 76,86 70,104 50,104 44,86" fill="#fde047" />
      <polygon points="60,80 70,88 66,100 54,100 50,88" fill="#16a34a" />
    </g>
  ),
  milk: (
    <g {...S}>
      <path d="M38 50 q22 -10 44 0 l8 70 q-30 14 -60 0z" fill="#f8fafc" />
      <path d="M34 82 q26 8 52 0" fill="none" stroke="#3b82f6" strokeWidth={4} />
      <text x={60} y={104} textAnchor="middle" fontSize={14} fontWeight={700} fill="#2563eb" stroke="none">2%</text>
    </g>
  ),
  suitcase: (
    <g {...S}>
      <path d="M50 46 v-30 h20 v30" fill="none" strokeWidth={4} stroke="#6b7280" />
      <rect x={28} y={46} width={64} height={76} rx={8} fill="#0ea5e9" />
      <line x1={46} y1={52} x2={46} y2={116} stroke="#0369a1" />
      <line x1={74} y1={52} x2={74} y2={116} stroke="#0369a1" />
      <Wheel x={38} />
      <Wheel x={82} />
    </g>
  ),
  'empty-gig-bag': <GuitarBag floppy />,
  'grocery-gig-bag': <GuitarBag lumpy />,
  'guitar-gig-bag': <GuitarBag />,
  cello: (
    <g {...S}>
      <path d="M60 6 q10 0 10 12 l0 26 q26 10 26 38 q0 22 -12 32 q4 14 -24 16 q-28 -2 -24 -16 q-12 -10 -12 -32 q0 -28 26 -38 l0 -26 q0 -12 10 -12z" fill="#e5e7eb" />
      <path d="M54 30 l12 0" stroke="#6b7280" />
      <path d="M40 70 l40 0" stroke="#9ca3af" />
      <rect x={52} y={84} width={16} height={6} rx={2} fill="#6b7280" />
    </g>
  ),
  violin: (
    <g {...S}>
      <path d="M20 96 q0 -20 24 -20 h40 q16 0 16 10 l0 20 q0 10 -16 10 h-40 q-24 0 -24 -20z" fill="#1f2937" transform="rotate(-20 60 96)" />
      <rect x={52} y={78} width={14} height={4} rx={2} fill="#9ca3af" transform="rotate(-20 60 96)" />
    </g>
  ),
  trombone: (
    <g {...S}>
      <path d="M14 104 l26 -14 h56 q14 0 14 14 q0 14 -14 14 h-56z" fill="#57534e" />
      <circle cx={92} cy={104} r={10} fill="#44403c" />
      <rect x={50} y={88} width={14} height={4} rx={2} fill="#d6d3d1" />
    </g>
  ),
  accordion: (
    <g {...S}>
      <rect x={18} y={52} width={18} height={70} rx={3} fill="#dc2626" />
      <rect x={84} y={52} width={18} height={70} rx={3} fill="#dc2626" />
      <path d="M36 54 l6 6 l-6 6 l6 6 l-6 6 l6 6 l-6 6 l6 6 l-6 6 l6 6 l-6 6 M84 54 l-6 6 l6 6 l-6 6 l6 6 l-6 6 l6 6 l-6 6 l6 6 l-6 6 l6 6" fill="none" />
      <rect x={36} y={54} width={48} height={66} fill="#fca5a5" opacity={0.6} stroke="none" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={20} y={56 + i * 9} width={10} height={7} fill="#f8fafc" strokeWidth={1} />
      ))}
    </g>
  ),
  bagpipes: (
    <g {...S}>
      <line x1={46} y1={70} x2={30} y2={10} strokeWidth={5} stroke="#3f2a14" />
      <line x1={58} y1={66} x2={52} y2={14} strokeWidth={5} stroke="#3f2a14" />
      <line x1={70} y1={66} x2={76} y2={22} strokeWidth={5} stroke="#3f2a14" />
      <ellipse cx={58} cy={92} rx={36} ry={26} fill="#166534" />
      <path d="M30 80 l56 28 M28 96 l52 -22 M40 112 l44 -34" stroke="#dc2626" strokeWidth={3} />
      <line x1={70} y1={110} x2={74} y2={134} strokeWidth={5} stroke="#3f2a14" />
    </g>
  ),
  'drum-kit': (
    <g {...S}>
      <circle cx={60} cy={22} r={10} fill="#fcd34d" />
      <ellipse cx={60} cy={96} rx={26} ry={30} fill="#b91c1c" />
      <circle cx={60} cy={96} r={14} fill="#fef2f2" />
      <rect x={18} y={60} width={22} height={18} rx={3} fill="#b91c1c" />
      <rect x={80} y={60} width={22} height={18} rx={3} fill="#b91c1c" />
      <ellipse cx={14} cy={42} rx={14} ry={3} fill="#eab308" />
      <ellipse cx={106} cy={38} rx={14} ry={3} fill="#eab308" />
      <ellipse cx={60} cy={44} rx={12} ry={3} fill="#eab308" />
      <line x1={46} y1={30} x2={30} y2={8} stroke="#78350f" strokeWidth={3} />
      <line x1={74} y1={30} x2={92} y2={6} stroke="#78350f" strokeWidth={3} />
    </g>
  ),
  piano: (
    <g {...S}>
      <path d="M4 62 h66 q46 0 46 30 v12 h-112z" fill="#111827" />
      <path d="M8 62 l40 -40" stroke="#111827" strokeWidth={3} />
      <rect x={4} y={78} width={44} height={10} fill="#f8fafc" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <rect key={i} x={6 + i * 5.2} y={78} width={2.5} height={6} fill="#111827" stroke="none" />
      ))}
      <rect x={4} y={110} width={112} height={8} fill="#a16207" />
      <Wheel x={14} />
      <Wheel x={44} />
      <Wheel x={76} />
      <Wheel x={106} />
    </g>
  ),
  harp: (
    <g {...S}>
      <path d="M30 128 l10 -116 q40 -6 56 20 q-20 16 -26 40 l-40 56z" fill="none" stroke="#ca8a04" strokeWidth={5} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <line key={i} x1={40 + i * 4} y1={18 + i * 4} x2={36 + i * 3} y2={124 - i * 6} stroke="#fde68a" strokeWidth={1} />
      ))}
      <rect x={24} y={124} width={30} height={6} fill="#ca8a04" />
    </g>
  ),
  'upright-bass': (
    <g {...S}>
      <path d="M60 4 v34" strokeWidth={5} stroke="#3f2a14" />
      <path d="M60 36 q24 6 24 30 q-10 10 0 22 q8 30 -24 34 q-32 -4 -24 -34 q10 -12 0 -22 q0 -24 24 -30z" fill="#92400e" />
      <path d="M50 80 q-3 4 0 8 M70 80 q3 4 0 8" fill="none" />
      <line x1={60} y1={122} x2={60} y2={132} strokeWidth={3} />
      <circle cx={60} cy={4} r={4} fill="#3f2a14" />
    </g>
  ),
  sousaphone: (
    <g {...S}>
      <circle cx={52} cy={88} r={32} fill="none" stroke="#eab308" strokeWidth={9} />
      <path d="M78 66 q20 -30 10 -56" fill="none" stroke="#eab308" strokeWidth={9} />
      <ellipse cx={90} cy={14} rx={26} ry={10} fill="#fde047" />
      <circle cx={52} cy={88} r={8} fill="#fcd34d" />
    </g>
  ),
  'cello-hockey-bag': (
    <g {...S}>
      <path d="M30 70 q30 -24 60 0" fill="none" strokeWidth={5} />
      <path d="M6 76 q0 -8 12 -8 h28 q14 -30 28 -30 q14 0 14 30 h14 q12 0 12 8 v44 q0 8 -12 8 h-84 q-12 0 -12 -8z" fill="#111827" />
      <rect x={6} y={92} width={108} height={8} fill="#dc2626" />
      <text x={98} y={40} fontSize={14} fill="#a855f7" stroke="none">♪</text>
      <text x={14} y={54} fontSize={10} fill="#a855f7" stroke="none">♫</text>
    </g>
  ),
};

export function ItemArt({ id, className }: { id: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      <ellipse cx={60} cy={134} rx={50} ry={4} fill="#000" opacity={0.15} />
      {ART[id] ?? <rect x={30} y={40} width={60} height={86} rx={8} fill="#9ca3af" />}
    </svg>
  );
}

export const ART_IDS = Object.keys(ART);

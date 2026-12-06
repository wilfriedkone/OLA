'use client';

import { useState } from 'react';
import { fmtDay, fmtInt, fmtLiters, fmtXof } from '@/lib/format';

export interface DayPoint {
  day: string;
  liters: number;
  amountXof: number;
  passages: number;
}

/** Échelle « ronde » : 0, pas réguliers, maximum atteint ou dépassé. */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001 || ticks.length < 2; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/**
 * Litres de carburant fidélité par jour : une seule série, une seule couleur (pas de légende,
 * le titre la nomme), barres fines arrondies en haut, grille discrète, détail au survol ou au toucher.
 */
export function DailyChart({ data }: { data: DayPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 240;
  const pad = { top: 14, right: 8, bottom: 30, left: 52 };
  const ticks = niceTicks(Math.max(...data.map((d) => d.liters), 0));
  const top = ticks[ticks.length - 1];
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const slot = plotW / Math.max(data.length, 1);
  const barW = Math.max(4, Math.min(36, slot * 0.6));
  const y = (v: number) => pad.top + plotH - (v / top) * plotH;
  const labelEvery = Math.ceil(data.length / 10);
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Litres de carburant enregistrés pour des clients, par jour">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#C9D0C6' : '#EEF0EB'} strokeWidth={1} />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={13} fill="#4A5A52" className="tabular">
              {fmtInt(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.left + i * slot + (slot - barW) / 2;
          const bh = Math.max(d.liters > 0 ? 2 : 0, (d.liters / top) * plotH);
          const r = Math.min(4, barW / 2, bh);
          const yTop = pad.top + plotH - bh;
          const path = bh > 0 ? `M${x},${yTop + bh} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${yTop + bh} Z` : '';
          return (
            <g key={d.day}>
              {path && <path d={path} fill={hover === i ? '#07402F' : '#0B5D4B'} />}
              {i % labelEvery === 0 && (
                <text x={pad.left + i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize={13} fill="#4A5A52">
                  {fmtDay(d.day)}
                </text>
              )}
              {/* zone de survol plus large que la barre */}
              <rect
                x={pad.left + i * slot}
                y={pad.top}
                width={slot}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => setHover(i)}
              >
                <title>{`${fmtDay(d.day)} : ${fmtLiters(d.liters)}, ${fmtXof(d.amountXof)}, ${d.passages} passage(s)`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-xl bg-ola-ink px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: `clamp(0px, calc(${((pad.left + hover * slot + slot / 2) / W) * 100}% - 70px), calc(100% - 150px))` }}
        >
          <p className="font-bold">{fmtDay(h.day)}</p>
          <p className="tabular">{fmtLiters(h.liters)}</p>
          <p className="tabular">
            {fmtXof(h.amountXof)} · {h.passages} passage(s)
          </p>
        </div>
      )}
    </div>
  );
}

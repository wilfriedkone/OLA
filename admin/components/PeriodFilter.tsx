'use client';

import { daysAgo, isoDay } from '@/lib/format';

export interface Period {
  from: string;
  to: string;
}

const PRESETS = [
  { label: "Aujourd'hui", days: 0 },
  { label: '7 jours', days: 6 },
  { label: '30 jours', days: 29 },
];

export const defaultPeriod = (): Period => ({ from: daysAgo(6), to: isoDay() });

/** Période : raccourcis + dates libres. */
export function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Période">
      {PRESETS.map((p) => {
        const selected = value.to === isoDay() && value.from === daysAgo(p.days);
        return (
          <button
            key={p.label}
            onClick={() => onChange({ from: daysAgo(p.days), to: isoDay() })}
            aria-pressed={selected}
            className={`h-10 rounded-xl px-3 text-sm font-bold ${selected ? 'bg-ola-ink text-white' : 'bg-white text-ola-ink ring-1 ring-ola-line hover:bg-ola-ground'}`}
          >
            {p.label}
          </button>
        );
      })}
      <label className="sr-only" htmlFor="period-from">
        Du
      </label>
      <input
        id="period-from"
        type="date"
        value={value.from}
        max={value.to}
        onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
        className="h-10 rounded-xl border-2 border-ola-line bg-white px-2 text-sm"
      />
      <span className="text-sm text-ola-muted">au</span>
      <label className="sr-only" htmlFor="period-to">
        Au
      </label>
      <input
        id="period-to"
        type="date"
        value={value.to}
        min={value.from}
        max={isoDay()}
        onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
        className="h-10 rounded-xl border-2 border-ola-line bg-white px-2 text-sm"
      />
    </div>
  );
}

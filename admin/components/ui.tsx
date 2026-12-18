'use client';

import { ReactNode, useEffect, useRef } from 'react';
import { STATUS_LABELS } from '@/lib/format';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[26px] font-extrabold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ola-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: string; action?: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-white p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-[15px] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; busy?: boolean };
export function Button({ variant = 'primary', busy, className = '', children, disabled, ...rest }: ButtonProps) {
  const styles = {
    primary: 'bg-ola-brand text-white hover:bg-ola-brand-dark',
    secondary: 'border-2 border-ola-brand bg-white text-ola-brand hover:bg-ola-brand-soft',
    danger: 'bg-ola-red-soft text-ola-red hover:bg-[#f6d6d2]',
    ghost: 'text-ola-brand hover:bg-ola-brand-soft',
  }[variant];
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    >
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({ label, children, hint, htmlFor }: { label: string; children: ReactNode; hint?: string; htmlFor: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <span className="text-xs text-ola-muted">{hint}</span>}
    </div>
  );
}

const inputCls = 'h-10 rounded-xl border-2 border-ola-line bg-white px-3 text-sm focus:border-ola-brand focus:outline-none';
/** Pleine largeur par défaut ; une largeur passée en classe (w-40, w-auto…) la remplace. */
const width = (c?: string) => (c && /(^|\s)w-/.test(c) ? '' : 'w-full');
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${width(p.className)} ${p.className ?? ''}`} />;
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} pr-8 ${width(p.className)} ${p.className ?? ''}`} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={`w-full rounded-xl border-2 border-ola-line bg-white px-3 py-2 text-sm focus:border-ola-brand focus:outline-none ${p.className ?? ''}`} />
);

const TONES = {
  green: 'bg-ola-success-soft text-ola-success',
  amber: 'bg-ola-accent-soft text-ola-accent-text',
  red: 'bg-ola-red-soft text-[#8C1D18]',
  blue: 'bg-ola-info-soft text-ola-info',
  gray: 'bg-ola-ground text-ola-muted',
} as const;
export function Badge({ tone = 'gray', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONES[tone]}`}>{children}</span>;
}

const STATUS_TONES: Record<string, keyof typeof TONES> = {
  VALIDATED: 'green', ACTIVE: 'green', RESOLVED: 'green', PUBLISHED: 'green', CLOSED: 'gray',
  REJECTED: 'red', CANCELLED: 'gray', BLOCKED: 'red', NEW: 'red', OPEN: 'red',
  IN_PROGRESS: 'amber', ACKNOWLEDGED: 'amber', DRAFT: 'amber', DISMISSED: 'gray', ARCHIVED: 'gray',
};
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS_TONES[status] ?? 'gray'}>{STATUS_LABELS[status] ?? status}</Badge>;

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="whitespace-nowrap font-bold" aria-label={`${rating} sur 5`}>
      <span className="text-ola-accent">{'★'.repeat(rating)}</span>
      <span className="text-ola-line">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}

export function Table({ children, minWidth = 640 }: { children: ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" style={{ minWidth }}>{children}</table>
    </div>
  );
}
export const Th = ({ children, right }: { children?: ReactNode; right?: boolean }) => (
  <th className={`border-b border-ola-line px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ola-muted ${right ? 'text-right' : 'text-left'}`}>{children}</th>
);
export const Td = ({ children, right, className = '' }: { children?: ReactNode; right?: boolean; className?: string }) => (
  <td className={`border-b border-ola-ground px-3 py-2.5 align-top ${right ? 'tabular text-right' : ''} ${className}`}>{children}</td>
);

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-bold">{title}</p>
      {text && <p className="mt-1 text-sm text-ola-muted">{text}</p>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center gap-2 px-2 py-8 text-sm text-ola-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-ola-brand border-t-transparent" aria-hidden /> Chargement…
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return <p className="rounded-xl bg-ola-red-soft px-3 py-2 text-sm font-semibold text-ola-red">{message}</p>;
}

export function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  if (pages <= 1) return <p className="mt-3 text-xs text-ola-muted">{total} résultat(s)</p>;
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-sm">
      <span className="text-ola-muted">
        {total} résultats · page {page} sur {pages}
      </span>
      <div className="flex gap-2">
        <Button variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          ← Précédente
        </Button>
        <Button variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Suivante →
        </Button>
      </div>
    </div>
  );
}

/** Fenêtre de dialogue accessible (Échap pour fermer, focus dans la fenêtre). */
export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer" className="rounded-lg px-2 py-1 text-xl text-ola-muted hover:bg-ola-ground">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

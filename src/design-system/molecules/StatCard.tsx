import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import type { Tone } from '@/lib/labels';

export function StatCard({ label, value, tone = 'slate', hint, onClick }: { label: string; value: number | string; tone?: Tone; hint?: string; onClick?: () => void }) {
  // Cor só no número, e só quando o estado pede atenção. Rótulo primeiro, valor depois.
  const accent: Record<Tone, string> = {
    green: 'text-emerald-700', amber: 'text-amber-700', blue: 'text-brand-700', red: 'text-red-700',
    slate: 'text-slate-900', violet: 'text-violet-700', orange: 'text-orange-700',
  };
  const inner = <>
    <span className="block text-13 text-slate-500">{label}</span>
    <span className={clsx('mt-1 block text-2xl font-semibold tabular-nums leading-8 tracking-[-0.02em]', accent[tone])}>{value}</span>
    {hint && <span className="block text-xs text-slate-500">{hint}</span>}
  </>;
  const base = 'block rounded-lg border border-line bg-white px-5 py-4 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={clsx(base, 'w-full transition-colors hover:bg-slate-50')}>{inner}</button>
    : <div className={base}>{inner}</div>;
}
export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900 wrap-anywhere">{value || '—'}</dd>
    </div>
  );
}

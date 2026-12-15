import { clsx } from 'clsx';
import type { Tone } from '@/lib/labels';

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
/* Alvo de toque: 44px no celular, 36px a partir de 640px (acima do mínimo WCAG de 24px). */
export const target = 'min-h-11 sm:min-h-9';
export const fieldBase = clsx(target,
  'w-full rounded-md border border-control bg-white px-3 py-1.5 text-slate-900 shadow-xs transition-colors duration-fast',
  'placeholder:text-slate-500 hover:border-slate-600',
  'focus:border-brand-500 focus:outline-none focus:ring-[3px] focus:ring-brand-500/15',
  'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500',
  'aria-[invalid=true]:border-red-600 aria-[invalid=true]:focus:ring-red-100');
export const toneClass: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800',
  amber: 'bg-amber-50 text-amber-800',
  blue: 'bg-brand-50 text-brand-700',
  red: 'bg-red-50 text-red-700',
  slate: 'bg-slate-100 text-slate-700',
  violet: 'bg-violet-50 text-violet-700',
  orange: 'bg-orange-50 text-orange-800',
};

import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { type Variant, target } from '../shared';

export function Button({ variant = 'primary', loading, className, children, disabled, type = 'button', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      type={type}
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        target,
        'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-[background-color,border-color,color,transform] duration-fast active:translate-y-px',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:shrink-0',
        variant === 'primary' && 'bg-brand-900 text-white hover:bg-brand-800',
        variant === 'secondary' && 'border border-slate-200 bg-white text-slate-900 shadow-xs hover:border-slate-300 hover:bg-slate-50',
        variant === 'ghost' && 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        variant === 'danger' && 'border border-red-200 bg-white text-red-700 shadow-xs hover:border-red-300 hover:bg-red-50',
        variant === 'success' && 'bg-emerald-700 text-white hover:bg-emerald-800',
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
/** Botão só com ícone: o nome acessível é obrigatório. */
export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest}
      className={clsx('inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 transition-colors duration-fast hover:bg-slate-100 hover:text-slate-900 sm:h-9 sm:w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]', className)}>
      {children}
    </button>
  );
}

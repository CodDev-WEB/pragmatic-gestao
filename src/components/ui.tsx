import { clsx } from 'clsx';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import {
  Children, cloneElement, isValidElement, useEffect, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactElement,
  type ReactNode, type RefObject, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import type { Tone } from '@/lib/labels';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

/* Alvo de toque: 44px no celular, 36px a partir de 640px (acima do mínimo WCAG de 24px). */
const target = 'min-h-11 sm:min-h-9';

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
        'inline-flex select-none items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:shrink-0',
        variant === 'primary' && 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900',
        variant === 'secondary' && 'border border-control bg-white text-slate-700 hover:bg-slate-50 active:bg-slate-100',
        variant === 'ghost' && 'text-slate-700 hover:bg-slate-100 active:bg-slate-200',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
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
      className={clsx('inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:h-10 sm:w-10 [&_svg]:h-5 [&_svg]:w-5', className)}>
      {children}
    </button>
  );
}

const fieldBase = clsx(target,
  'w-full rounded-md border border-control bg-white px-3 py-2 text-slate-900 transition-colors',
  'placeholder:text-slate-500 hover:border-slate-500',
  'focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200',
  'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500',
  'aria-[invalid=true]:border-red-600 aria-[invalid=true]:focus:ring-red-100');

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(fieldBase, props.className)} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(fieldBase, 'pr-8', props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={clsx(fieldBase, 'min-h-0 sm:min-h-0', props.className)} />;
}

/**
 * Rótulo visível ligado ao campo (htmlFor), dica e erro ligados por aria-describedby,
 * aria-invalid quando há erro. O erro fica logo abaixo do campo.
 */
export function Field({ label, required, error, hint, children, className }:
  { label: string; required?: boolean; error?: string | null; hint?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  // Um único campo: liga rótulo, dica e erro. Vários elementos: renderiza como veio.
  const child = Children.count(children) === 1 ? Children.toArray(children)[0] : children;
  const describedBy = error ? `${id}-erro` : hint ? `${id}-dica` : undefined;
  const control = isValidElement(child)
    ? cloneElement(child as ReactElement<Record<string, unknown>>, {
        id: (child.props as { id?: string }).id ?? id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
      })
    : child;
  const controlId = isValidElement(child) ? ((child.props as { id?: string }).id ?? id) : undefined;
  return (
    <div className={clsx('block', className)}>
      <label htmlFor={controlId} className="mb-1.5 block text-sm font-medium text-slate-700 sm:text-xs">
        {label}{required && <span className="text-red-600" aria-hidden> *</span>}
      </label>
      {control}
      {error ? <p id={`${id}-erro`} role="alert" className="mt-1.5 flex items-start gap-1 text-xs font-medium text-red-700"><AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{error}</p>
        : hint ? <p id={`${id}-dica`} className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={clsx('min-w-0 rounded-md border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2">
          {title ? <h2 className="text-sm font-semibold text-slate-900">{title}</h2> : <span />}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const toneClass: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  blue: 'bg-sky-50 text-sky-800 ring-sky-600/25',
  red: 'bg-red-50 text-red-700 ring-red-600/25',
  slate: 'bg-slate-100 text-slate-700 ring-slate-500/25',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  orange: 'bg-orange-50 text-orange-800 ring-orange-600/25',
};
/** O texto sempre acompanha a cor: a cor nunca é o único sinal. */
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={clsx('inline-flex items-center whitespace-nowrap rounded px-1.5 py-px text-xs font-medium ring-1 ring-inset', toneClass[tone])}>
      {children}
    </span>
  );
}

export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

/** Esmaece o conteúdo enquanto novos dados chegam (nunca mostra dado velho sem aviso). */
export function Busy({ busy, children, className }: { busy: boolean; children: ReactNode; className?: string }) {
  return (
    <div aria-busy={busy} className={clsx('relative transition-opacity duration-150', busy && 'pointer-events-none opacity-60', className)}>
      {busy && <span className="sr-only" role="status">Atualizando…</span>}
      {children}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="flex-1 wrap-anywhere">{msg}</div>
      {onRetry && <button type="button" onClick={onRetry} className="min-h-11 font-medium underline sm:min-h-0">Tentar novamente</button>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-2 text-slate-400 [&_svg]:h-6 [&_svg]:w-6" aria-hidden>{icon}</div>}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Diálogos: foco preso dentro, Esc fecha (só o de cima), fundo inerte, foco volta à origem
// -----------------------------------------------------------------------------
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const dialogStack: symbol[] = [];

export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void, active = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!active) return;
    const me = Symbol('dialog');
    dialogStack.push(me);
    const previous = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root');
    const overflow = document.body.style.overflow;
    root?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';

    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]')
      ?? el?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])')
      ?? el;
    requestAnimationFrame(() => first?.focus({ preventScroll: true }));

    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== me || !el) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!items.length) { e.preventDefault(); el.focus(); return; }
      const a = items[0], z = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      dialogStack.splice(dialogStack.indexOf(me), 1);
      if (!dialogStack.length) { root?.removeAttribute('inert'); document.body.style.overflow = overflow; }
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [ref, active]);
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' | 'xl' }) {
  if (!open) return null;
  return <ModalInner onClose={onClose} title={title} footer={footer} size={size}>{children}</ModalInner>;
}

function ModalInner({ onClose, title, children, footer, size }:
  { onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size: 'md' | 'lg' | 'xl' }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(ref, onClose);
  return createPortal(
    <div className="fixed inset-0 z-modal flex items-end justify-center sm:items-center sm:p-4">
      <div className="animate-fade-in absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onMouseDown={onClose} aria-hidden />
      <div
        ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={clsx('animate-pop-in relative flex max-h-[92vh] w-full flex-col rounded-t-lg bg-white shadow-overlay outline-none supports-[height:100dvh]:max-h-[92dvh] sm:rounded-lg',
          size === 'md' && 'sm:max-w-lg', size === 'lg' && 'sm:max-w-2xl', size === 'xl' && 'sm:max-w-4xl')}
      >
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 pl-5 pr-2">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}><X aria-hidden /></IconButton>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-b-lg">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Abas com teclado: ← → Home End. */
export function Tabs<T extends string>({ tabs, value, onChange, label = 'Seções' }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: ReactKeyboardEvent, i: number) {
    const last = tabs.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault(); onChange(tabs[next].id); refs.current[next]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1 [scrollbar-width:thin]">
      {tabs.map((t, i) => {
        const selected = value === t.id;
        return (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" aria-selected={selected} tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}
            className={clsx('-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors',
              selected ? 'border-brand-700 text-brand-800' : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900')}>
            {t.label}
            {t.count !== undefined && <span className={clsx('ml-1.5 rounded px-1.5 text-xs tabular-nums', selected ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return <p className="px-1 pt-3 text-xs text-slate-500">{total} registro(s)</p>;
  return (
    <nav aria-label="Paginação" className="flex items-center justify-between gap-3 px-1 pt-3 text-sm text-slate-600">
      <span className="text-xs tabular-nums" aria-live="polite">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total}</span>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</Button>
        <Button variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Próxima</Button>
      </div>
    </nav>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-brand-900">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, tone = 'slate', hint, onClick }: { label: string; value: number | string; tone?: Tone; hint?: string; onClick?: () => void }) {
  // Cor só no número, e só quando o estado pede atenção. Rótulo primeiro, valor depois.
  const accent: Record<Tone, string> = {
    green: 'text-emerald-700', amber: 'text-amber-700', blue: 'text-brand-700', red: 'text-red-700',
    slate: 'text-slate-900', violet: 'text-violet-700', orange: 'text-orange-700',
  };
  const inner = <>
    <span className="block text-[13px] leading-5 text-slate-600">{label}</span>
    <span className={clsx('mt-0.5 block text-2xl font-semibold tabular-nums leading-8', accent[tone])}>{value}</span>
    {hint && <span className="block text-xs text-slate-500">{hint}</span>}
  </>;
  const base = 'block rounded-md border border-line bg-white px-4 py-3 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={clsx(base, 'w-full transition-colors hover:bg-slate-50')}>{inner}</button>
    : <div className={base}>{inner}</div>;
}

/** Agrupa indicadores do mesmo assunto numa faixa única com divisórias (em vez de vários cartões soltos). */
export function StatGroup({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('min-w-0 overflow-hidden rounded-md border border-line', className)}>
      {title && <h2 className="border-b border-line bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700">{title}</h2>}
      <div className="-mb-px -mr-px grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] [&>*]:rounded-none [&>*]:border-0 [&>*]:border-b [&>*]:border-r [&>*]:border-line">{children}</div>
    </section>
  );
}

export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900 wrap-anywhere">{value || '—'}</dd>
    </div>
  );
}

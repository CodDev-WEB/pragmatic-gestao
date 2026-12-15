import { clsx } from 'clsx';
import { useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';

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
              selected ? 'border-brand-900 text-slate-900' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900')}>
            {t.label}
            {t.count !== undefined && <span className={clsx('ml-1.5 rounded px-1.5 text-xs tabular-nums', selected ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

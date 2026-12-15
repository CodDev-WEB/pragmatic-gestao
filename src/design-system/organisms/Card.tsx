import { clsx } from 'clsx';
import type { ReactNode } from 'react';

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={clsx('min-w-0 rounded-lg border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-2">
          {title ? <h2 className="text-sm font-medium text-slate-900">{title}</h2> : <span />}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
/** Agrupa indicadores do mesmo assunto numa faixa única com divisórias (em vez de vários cartões soltos). */
export function StatGroup({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('flex min-w-0 flex-col overflow-hidden rounded-lg border border-line', className)}>
      {title && <h2 className="border-b border-line px-5 py-2.5 text-13 font-medium text-slate-600">{title}</h2>}
      <div className="-mb-px -mr-px grid flex-1 auto-rows-fr max-sm:grid-cols-2 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] [&>*]:rounded-none [&>*]:border-0 [&>*]:border-b [&>*]:border-r [&>*]:border-line">{children}</div>
    </section>
  );
}

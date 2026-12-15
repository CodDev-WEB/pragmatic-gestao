import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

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

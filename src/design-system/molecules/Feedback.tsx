import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';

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

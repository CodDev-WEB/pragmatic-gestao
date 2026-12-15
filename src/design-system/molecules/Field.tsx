import { clsx } from 'clsx';
import { AlertTriangle } from 'lucide-react';
import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';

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

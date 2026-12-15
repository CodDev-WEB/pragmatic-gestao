import type { ReactNode } from 'react';

/** Tecla de atalho (Nielsen #7: aceleradores visíveis para quem usa muito). */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-slate-200 bg-slate-50 px-1 font-sans text-xs font-medium text-slate-500">
      {children}
    </kbd>
  );
}

import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import type { Tone } from '@/lib/labels';
import { toneClass } from '../shared';

/** O texto sempre acompanha a cor: a cor nunca é o único sinal. */
export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={clsx('inline-flex h-5 items-center whitespace-nowrap rounded px-1.5 text-xs font-medium', toneClass[tone])}>
      {children}
    </span>
  );
}

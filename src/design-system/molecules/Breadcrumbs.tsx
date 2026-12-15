import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export type Crumb = { label: string; to?: string };

/** Onde estou e como volto (Nielsen #6: reconhecer em vez de lembrar). O último item é a página atual. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Caminho" className="mb-3 min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-13 text-slate-500">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex min-w-0 items-center gap-1">
              {c.to && !last
                ? <Link to={c.to} className="inline-flex min-h-11 items-center rounded hover:text-slate-900 sm:min-h-0">{c.label}</Link>
                : <span aria-current={last ? 'page' : undefined} className={last ? 'truncate text-slate-700' : undefined}>{c.label}</span>}
              {!last && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

import { Button } from '../atoms/Button';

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

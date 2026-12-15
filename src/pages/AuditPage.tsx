import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import { Card, ErrorBox, Input, PageHeader, Pagination, Select, Spinner } from '@/components/ui';
import { ACTION_LABEL, TABLE_LABEL } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { useStaff } from '@/lib/queries';
import type { AuditLog } from '@/lib/types';

const PAGE = 50;

export default function AuditPage() {
  const staff = useStaff();
  const [table, setTable] = useState('');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ['audit-all', table, action, actor, from, page],
    queryFn: async () => {
      let q = supabase.from('audit_logs').select('*', { count: 'exact' }).order('occurred_at', { ascending: false });
      if (table) q = q.eq('table_name', table);
      if (action) q = q.eq('action', action);
      if (actor === 'system') q = q.is('actor_id', null); else if (actor) q = q.eq('actor_id', actor);
      if (from) q = q.gte('occurred_at', `${from}T00:00:00-03:00`);
      const res = await q.range((page - 1) * PAGE, page * PAGE - 1);
      return { rows: unwrap(res) as AuditLog[], total: res.count ?? 0 };
    },
  });
  const name = (id: string | null) => id ? staff.data?.find((p) => p.id === id)?.full_name ?? id.slice(0, 8) : 'Sistema';
  const summary = (l: AuditLog) => {
    const d = (l.new_data ?? l.old_data ?? {}) as Record<string, unknown>;
    const keys = Object.keys(d).filter((k) => !['id', 'created_at', 'updated_at'].includes(k));
    if (l.action === 'UPDATE') return keys.map((k) => `${k}: ${JSON.stringify(l.old_data?.[k])} → ${JSON.stringify(d[k])}`).join('; ');
    return String(d.title ?? d.razao_social ?? d.file_name ?? d.name ?? d.email ?? '');
  };

  return (
    <>
      <PageHeader title="Auditoria" subtitle="Registro imutável de operações: quem fez, quando e o que mudou" />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <Select value={table} onChange={(e) => { setTable(e.target.value); setPage(1); }}>
            <option value="">Todos os registros</option>
            {Object.entries(TABLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">Todas as ações</option>
            {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={actor} onChange={(e) => { setActor(e.target.value); setPage(1); }}>
            <option value="">Todos os usuários</option>
            <option value="system">Sistema (rotinas)</option>
            {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="A partir de" />
        </div>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : (
          <>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-2.5">Data</th><th className="px-3 py-2.5">Usuário</th><th className="px-3 py-2.5">Ação</th><th className="px-3 py-2.5">Registro</th><th className="px-5 py-2.5">Detalhes</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.rows.map((l) => (
                    <tr key={l.id} className="align-top">
                      <td className="whitespace-nowrap px-5 py-2.5 text-slate-600">{formatDateTime(l.occurred_at)}</td>
                      <td className="px-3 py-2.5">{name(l.actor_id)}</td>
                      <td className="px-3 py-2.5">{ACTION_LABEL[l.action] ?? l.action}</td>
                      <td className="px-3 py-2.5 text-slate-600">{TABLE_LABEL[l.table_name] ?? l.table_name}</td>
                      <td className="max-w-md break-words px-5 py-2.5 text-xs text-slate-500">{summary(l)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={data!.total} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}

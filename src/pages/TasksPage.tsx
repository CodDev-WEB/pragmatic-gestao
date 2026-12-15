import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Card, EmptyState, ErrorBox, Input, PageHeader, Pagination, Select, Spinner } from '@/components/ui';
import { PriorityBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { formatDate, todayISO } from '@/lib/format';
import { MODE_LABEL, OPEN_TASK_STATUSES, PRIORITY, TASK_STATUS } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import { useAuth } from '@/contexts/AuthContext';
import type { TaskView } from '@/lib/types';

const PAGE = 25;

export default function TasksPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const staff = useStaff();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? 'abertas';
  const assignee = params.get('resp') ?? '';
  const priority = params.get('prioridade') ?? '';
  const overdue = params.get('atrasadas') === '1';
  const page = Number(params.get('p') ?? 1);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!('p' in patch)) next.delete('p');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['tasks', { q, status, assignee, priority, overdue, page }],
    queryFn: async () => {
      let query = supabase.from('v_tasks').select('*', { count: 'exact' });
      if (status === 'abertas') query = query.in('status', OPEN_TASK_STATUSES);
      else if (status) query = query.eq('status', status);
      if (assignee === 'me') query = query.eq('assignee_id', profile!.id);
      else if (assignee === 'none') query = query.is('assignee_id', null);
      else if (assignee) query = query.eq('assignee_id', assignee);
      if (priority) query = query.eq('priority', priority);
      if (overdue) query = query.in('status', OPEN_TASK_STATUSES).lt('due_date', todayISO());
      const term = q.trim().replace(/[,()%]/g, ' ');
      if (term) query = query.or(`document_title.ilike.%${term}%,razao_social.ilike.%${term}%`);
      const res = await query.order('due_date', { ascending: true }).range((page - 1) * PAGE, page * PAGE - 1);
      return { rows: unwrap(res) as TaskView[], total: res.count ?? 0 };
    },
  });

  return (
    <>
      <PageHeader title="Central de tarefas" subtitle="Renovações criadas automaticamente pelas regras de vencimento e tarefas manuais" />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input className="lg:col-span-2" placeholder="Documento ou empresa" value={q} onChange={(e) => update({ q: e.target.value })} />
          <Select value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="abertas">Em aberto</option>
            <option value="">Todas</option>
            {Object.entries(TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={assignee} onChange={(e) => update({ resp: e.target.value })}>
            <option value="">Todos os responsáveis</option>
            <option value="me">Minhas tarefas</option>
            <option value="none">Sem responsável</option>
            {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
          <div className="flex gap-2">
            <Select value={priority} onChange={(e) => update({ prioridade: e.target.value })}>
              <option value="">Prioridade</option>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
            <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" checked={overdue} onChange={(e) => update({ atrasadas: e.target.checked ? '1' : '' })} /> Atrasadas
            </label>
          </div>
        </div>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} onRetry={refetch} /> : data!.rows.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-10 w-10" />} title="Nenhuma tarefa encontrada"
            description="As tarefas de renovação são criadas pela rotina diária conforme a regra de cada documento." />
        ) : (
          <>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-2.5">Documento / empresa</th><th className="px-3 py-2.5">Vencimento</th><th className="px-3 py-2.5">Prazo</th><th className="px-3 py-2.5">Responsável</th><th className="px-3 py-2.5">Prioridade</th><th className="px-5 py-2.5">Situação</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.rows.map((t) => (
                    <tr key={t.id} onClick={() => navigate(`/tarefas/${t.id}`)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-800">{t.document_title}</p>
                        <p className="text-xs text-slate-500">{t.razao_social} · {MODE_LABEL[t.renewal_mode].split(' · ')[1]}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDate(t.document_expiry_date)}</td>
                      <td className={`whitespace-nowrap px-3 py-3 ${t.is_overdue ? 'font-medium text-red-600' : 'text-slate-600'}`}>{formatDate(t.due_date)}{t.is_overdue && <span className="block text-xs">atrasada</span>}</td>
                      <td className="px-3 py-3 text-slate-600">{t.assignee_name ?? <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-3"><PriorityBadge priority={t.priority} /></td>
                      <td className="px-5 py-3"><TaskStatusBadge status={t.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={data!.total} onChange={(p) => update({ p: String(p) })} />
          </>
        )}
      </Card>
    </>
  );
}

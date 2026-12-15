import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CalendarClock, RefreshCw } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, StatCard } from '@/components/ui';
import { DocStatusBadge, PriorityBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { DOC_STATUS } from '@/lib/labels';
import { daysLabel, formatDate, formatDateTime } from '@/lib/format';
import type { DashboardSummary, DocumentStatus, DocumentView, TaskView } from '@/lib/types';
import { usePermissions } from '@/contexts/AuthContext';

const STATUS_COLOR: Record<string, string> = {
  valido: '#059669', proximo_vencimento: '#d97706', renovacao_programada: '#0284c7', aguardando_emissao: '#ea580c',
  aguardando_regularizacao: '#7c3aed', vencido: '#dc2626', renovado: '#10b981', suspenso: '#94a3b8', dispensado: '#cbd5e1',
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { isStaff } = usePermissions();

  const summary = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => unwrap(await supabase.rpc('dashboard_summary')) as DashboardSummary,
  });

  const alerts = useQuery({
    queryKey: ['dashboard-alerts'],
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').is('archived_at', null)
      .in('status', ['vencido', 'aguardando_emissao', 'proximo_vencimento', 'renovacao_programada', 'aguardando_regularizacao'])
      .order('expiry_date', { ascending: true }).limit(12)) as DocumentView[],
  });

  const tasks = useQuery({
    queryKey: ['dashboard-tasks'],
    queryFn: async () => unwrap(await supabase.from('v_tasks').select('*')
      .not('status', 'in', '(concluida,nao_emitida,cancelada)')
      .order('due_date', { ascending: true }).limit(8)) as TaskView[],
  });

  const runCheck = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('run_daily_renewal_check')),
    onSuccess: () => qc.invalidateQueries(),
  });

  if (summary.isLoading) return <Spinner />;
  if (summary.error) return <ErrorBox error={summary.error} onRetry={() => summary.refetch()} />;
  const s = summary.data!;
  const pie = Object.entries(s.by_status).map(([k, v]) => ({ key: k, name: DOC_STATUS[k as DocumentStatus].label, value: v }));
  const lastJob = s.last_job;

  return (
    <>
      <PageHeader
        title="Painel geral"
        subtitle={lastJob
          ? `Última verificação de vencimentos: ${formatDateTime(lastJob.finished_at ?? lastJob.started_at)}${lastJob.result ? ` · ${(lastJob.result as { tasks_created?: number }).tasks_created ?? 0} tarefa(s) criada(s)` : ''}`
          : 'A verificação automática de vencimentos ainda não foi executada.'}
        actions={isStaff && (
          <Button variant="secondary" loading={runCheck.isPending} onClick={() => runCheck.mutate()}>
            <RefreshCw className="h-4 w-4" /> Verificar vencimentos agora
          </Button>
        )}
      />
      {runCheck.error && <div className="mb-4"><ErrorBox error={runCheck.error} /></div>}
      {runCheck.data != null && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          Verificação concluída: {(runCheck.data as { tasks_created: number }).tasks_created} tarefa(s) nova(s), {(runCheck.data as { notifications: number }).notifications} notificação(ões).
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Empresas cadastradas" value={s.companies_total} hint={`${s.companies_active} ativas`} onClick={() => navigate('/empresas')} />
        <StatCard label="Documentos armazenados" value={s.documents_total} onClick={() => navigate('/documentos')} />
        <StatCard label="Documentos válidos" value={s.documents_valid} tone="green" onClick={() => navigate('/documentos?status=valido')} />
        <StatCard label="A vencer / programados" value={s.documents_expiring} tone="amber" onClick={() => navigate('/certidoes?status=a_vencer')} />
        <StatCard label="Vencidos" value={s.documents_expired} tone="red" onClick={() => navigate('/certidoes?status=vencidos')} />
        <StatCard label="Aguardando regularização" value={s.documents_regularization} tone="violet" onClick={() => navigate('/documentos?status=aguardando_regularizacao')} />
        <StatCard label="Renovações pendentes" value={s.tasks_open} tone="blue" onClick={() => navigate('/tarefas')} />
        <StatCard label="Tarefas atrasadas" value={s.tasks_overdue} tone={s.tasks_overdue ? 'red' : 'slate'} onClick={() => navigate('/tarefas?atrasadas=1')} />
        <StatCard label="Renovações concluídas (30 dias)" value={s.tasks_done_30d} tone="green" />
        <StatCard label="Solicitações em aberto" value={s.requests_open} tone={s.requests_open ? 'blue' : 'slate'}
          hint={s.requests_unassigned ? `${s.requests_unassigned} sem responsável` : undefined} onClick={() => navigate('/solicitacoes')} />
        <StatCard label="Solicitações atendidas (30 dias)" value={s.requests_done_30d} tone="green" onClick={() => navigate('/solicitacoes?status=')} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Alertas prioritários</span>}
          actions={<Button variant="ghost" onClick={() => navigate('/certidoes')}>Ver todos</Button>}>
          {alerts.isLoading ? <Spinner /> : alerts.error ? <ErrorBox error={alerts.error} /> : alerts.data!.length === 0 ? (
            <EmptyState title="Nenhum alerta no momento" description="Documentos vencidos, a vencer ou aguardando regularização aparecerão aqui." />
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {alerts.data!.map((d) => (
                <li key={d.id}>
                  <button onClick={() => navigate(`/documentos/${d.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left hover:bg-slate-50 sm:flex-nowrap">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">{d.title} · <span className="font-normal text-slate-600">{d.razao_social}</span></span>
                      <span className="block text-xs text-slate-500">Validade {formatDate(d.expiry_date)} · {daysLabel(d.days_to_expiry)}</span>
                    </span>
                    <DocStatusBadge status={d.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Situação dos documentos">
          {pie.length === 0 ? <EmptyState title="Sem documentos cadastrados" /> : (
            <>
              <div className="h-48">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={pie} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2}>
                      {pie.map((p) => <Cell key={p.key} fill={STATUS_COLOR[p.key]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1 text-xs">
                {pie.map((p) => (
                  <li key={p.key} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLOR[p.key] }} />{p.name}</span>
                    <span className="font-medium tabular-nums">{p.value}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-sky-600" /> Próximas renovações</span>}
          actions={<Button variant="ghost" onClick={() => navigate('/tarefas')}>Central de tarefas</Button>}>
          {tasks.isLoading ? <Spinner /> : tasks.error ? <ErrorBox error={tasks.error} /> : tasks.data!.length === 0 ? (
            <EmptyState title="Nenhuma tarefa aberta" description="As tarefas são criadas automaticamente conforme as regras de renovação." />
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {tasks.data!.map((t) => (
                <li key={t.id}>
                  <button onClick={() => navigate(`/tarefas/${t.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left hover:bg-slate-50 sm:flex-nowrap">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{t.document_title} · <span className="font-normal text-slate-600">{t.razao_social}</span></span>
                      <span className={`block text-xs ${t.is_overdue ? 'font-medium text-red-600' : 'text-slate-500'}`}>
                        Prazo {formatDate(t.due_date)}{t.is_overdue && ' · atrasada'} · {t.assignee_name ?? 'sem responsável'}
                      </span>
                    </span>
                    <span className="flex gap-1.5"><PriorityBadge priority={t.priority} /><TaskStatusBadge status={t.status} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Documentos por categoria">
          {s.by_category.length === 0 ? <EmptyState title="Sem dados" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={s.by_category} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="#f1f5f9" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Documentos" fill="#264b7a" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Solicitações por semana">
          {s.requests_by_week.every((w) => !w.abertas && !w.atendidas) ? <EmptyState title="Nenhuma solicitação nas últimas 8 semanas" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={s.requests_by_week}>
                  <CartesianGrid vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="abertas" name="Abertas" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="atendidas" name="Atendidas" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Empresas com mais pendências">
          {s.top_pending_companies.length === 0 ? <EmptyState title="Nenhuma empresa com pendências" /> : (
            <ul className="divide-y divide-slate-100">
              {s.top_pending_companies.map((c) => (
                <li key={c.id}>
                  <button onClick={() => navigate(`/empresas/${c.id}`)} className="flex w-full items-center justify-between py-2 text-left text-sm hover:bg-slate-50">
                    <span className="truncate">{c.name}</span>
                    <span className="ml-3 rounded-full bg-amber-50 px-2 text-xs font-semibold text-amber-800">{c.total}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Produtividade da equipe (renovações)">
          {s.productivity.length === 0 ? <EmptyState title="Sem tarefas registradas" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={s.productivity}>
                  <CartesianGrid vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="done" name="Concluídas (30 dias)" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="open" name="Em aberto" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

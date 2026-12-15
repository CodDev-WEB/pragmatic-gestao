import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CalendarClock, RefreshCw } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, StatCard, StatGroup } from '@/components/ui';
import { DocStatusBadge, PriorityBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { DOC_STATUS } from '@/lib/labels';
import { daysLabel, formatDate, formatDateTime } from '@/lib/format';
import type { DashboardSummary, DocumentStatus, DocumentView, TaskView } from '@/lib/types';
import { usePermissions } from '@/contexts/AuthContext';

const STATUS_COLOR: Record<string, string> = {
  valido: '#059669', proximo_vencimento: '#d97706', renovacao_programada: '#0284c7', aguardando_emissao: '#ea580c',
  aguardando_regularizacao: '#7c3aed', vencido: '#dc2626', renovado: '#9a6b33', suspenso: '#64748b', dispensado: '#334155',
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
        title="Painel"
        subtitle={lastJob
          ? `Última verificação de vencimentos: ${formatDateTime(lastJob.finished_at ?? lastJob.started_at)}${lastJob.result ? ` · ${(lastJob.result as { tasks_created?: number }).tasks_created ?? 0} tarefa(s) criada(s)` : ''}`
          : 'A rotina de vencimentos ainda não rodou.'}
        actions={isStaff && (
          <Button variant="secondary" loading={runCheck.isPending} onClick={() => runCheck.mutate()}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Rodar verificação
          </Button>
        )}
      />
      {runCheck.error && <div className="mb-4"><ErrorBox error={runCheck.error} /></div>}
      {runCheck.data != null && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          Verificação concluída: {(runCheck.data as { tasks_created: number }).tasks_created} tarefa(s) nova(s), {(runCheck.data as { notifications: number }).notifications} notificação(ões).
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <StatGroup title="Documentos" className="lg:col-span-2">
          <StatCard label="Empresas" value={s.companies_total} hint={`${s.companies_active} ativas`} onClick={() => navigate('/empresas')} />
          <StatCard label="Armazenados" value={s.documents_total} onClick={() => navigate('/documentos')} />
          <StatCard label="Válidos" value={s.documents_valid} onClick={() => navigate('/documentos?status=valido')} />
          <StatCard label="A vencer ou programados" value={s.documents_expiring} tone={s.documents_expiring ? 'amber' : 'slate'} onClick={() => navigate('/certidoes?status=a_vencer')} />
          <StatCard label="Vencidos" value={s.documents_expired} tone={s.documents_expired ? 'red' : 'slate'} onClick={() => navigate('/certidoes?status=vencidos')} />
          <StatCard label="Em regularização" value={s.documents_regularization} tone={s.documents_regularization ? 'amber' : 'slate'} onClick={() => navigate('/documentos?status=aguardando_regularizacao')} />
        </StatGroup>
        <StatGroup title="Renovações">
          <StatCard label="Pendentes" value={s.tasks_open} onClick={() => navigate('/tarefas')} />
          <StatCard label="Atrasadas" value={s.tasks_overdue} tone={s.tasks_overdue ? 'red' : 'slate'} onClick={() => navigate('/tarefas?atrasadas=1')} />
          <StatCard label="Concluídas em 30 dias" value={s.tasks_done_30d} />
        </StatGroup>
        <StatGroup title="Solicitações de clientes">
          <StatCard label="Em aberto" value={s.requests_open}
            hint={s.requests_unassigned ? `${s.requests_unassigned} sem responsável` : undefined} onClick={() => navigate('/solicitacoes')} />
          <StatCard label="Atendidas em 30 dias" value={s.requests_done_30d} onClick={() => navigate('/solicitacoes?status=')} />
        </StatGroup>
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden /> Requer atenção</span>}
          actions={<Button variant="ghost" onClick={() => navigate('/certidoes')}>Ver todos</Button>}>
          {alerts.isLoading ? <Spinner /> : alerts.error ? <ErrorBox error={alerts.error} /> : alerts.data!.length === 0 ? (
            <EmptyState title="Nenhum alerta no momento" description="Documentos vencidos, a vencer ou aguardando regularização aparecerão aqui." />
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {alerts.data!.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => navigate(`/documentos/${d.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left hover:bg-slate-50 sm:flex-nowrap">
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
              <div className="h-48" role="img" aria-label={`Situação dos documentos: ${pie.map((p) => `${p.name} ${p.value}`).join(', ')}.`}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={pie} dataKey="value" nameKey="name" innerRadius={52} outerRadius={72} animationDuration={500} paddingAngle={2} stroke="#fff" strokeWidth={2}>
                      {pie.map((p) => <Cell key={p.key} fill={STATUS_COLOR[p.key]} />)}
                    </Pie>
                    <Tooltip cursor={{ fill: '#eef4f8' }} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 13 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1 text-xs" aria-label="Legenda">
                {pie.map((p) => (
                  <li key={p.key} className="flex items-center justify-between">
                    <span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLOR[p.key] }} />{p.name}</span>
                    <span className="font-medium tabular-nums">{p.value}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-sky-600" aria-hidden /> Próximas renovações</span>}
          actions={<Button variant="ghost" onClick={() => navigate('/tarefas')}>Central de tarefas</Button>}>
          {tasks.isLoading ? <Spinner /> : tasks.error ? <ErrorBox error={tasks.error} /> : tasks.data!.length === 0 ? (
            <EmptyState title="Nenhuma tarefa aberta" description="As tarefas são criadas automaticamente conforme as regras de renovação." />
          ) : (
            <ul className="-my-2 divide-y divide-slate-100">
              {tasks.data!.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => navigate(`/tarefas/${t.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 py-2.5 text-left hover:bg-slate-50 sm:flex-nowrap">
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
            <div className="h-64" role="img" aria-label={`Documentos por categoria: ${s.by_category.map((c) => `${c.name} ${c.total}`).join(', ')}.`}>
              <ResponsiveContainer>
                <BarChart data={s.by_category} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="#eef1f4" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#eef4f8' }} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 13 }} />
                  <Bar dataKey="total" name="Documentos" fill="#1b4a6b" radius={[0, 4, 4, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Solicitações por semana">
          {s.requests_by_week.every((w) => !w.abertas && !w.atendidas) ? <EmptyState title="Nenhuma solicitação nas últimas 8 semanas" /> : (
            <div className="h-64" role="img" aria-label={`Solicitações nas últimas ${s.requests_by_week.length} semanas: ${s.requests_by_week.reduce((a, w) => a + w.abertas, 0)} abertas e ${s.requests_by_week.reduce((a, w) => a + w.atendidas, 0)} atendidas.`}>
              <ResponsiveContainer>
                <BarChart data={s.requests_by_week}>
                  <CartesianGrid vertical={false} stroke="#eef1f4" />
                  <XAxis dataKey="week" tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#eef4f8' }} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 13 }} />
                  <Bar dataKey="abertas" name="Abertas" fill="#1b4a6b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="atendidas" name="Atendidas" fill="#9a6b33" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: '#334155' }}>{v}</span>} />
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
                  <button type="button" onClick={() => navigate(`/empresas/${c.id}`)} className="flex w-full items-center justify-between min-h-11 py-2 text-left text-sm hover:bg-slate-50">
                    <span className="truncate">{c.name}</span>
                    <span className="ml-3 text-sm font-semibold tabular-nums text-slate-900">{c.total}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Produtividade da equipe (renovações)">
          {s.productivity.length === 0 ? <EmptyState title="Sem tarefas registradas" /> : (
            <div className="h-64" role="img" aria-label={`Produtividade: ${s.productivity.map((p) => `${p.name}, ${p.done} concluídas e ${p.open} em aberto`).join('; ')}.`}>
              <ResponsiveContainer>
                <BarChart data={s.productivity}>
                  <CartesianGrid vertical={false} stroke="#eef1f4" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5f6a76' }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#eef4f8' }} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 13 }} />
                  <Bar dataKey="done" name="Concluídas (30 dias)" fill="#1b4a6b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="open" name="Em aberto" fill="#9a6b33" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: '#334155' }}>{v}</span>} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

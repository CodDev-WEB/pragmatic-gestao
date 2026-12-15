import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import { Card, Field, Input, PageHeader, Select, Spinner, StatCard, Tabs } from '@/components/ui';
import { ReportShell } from '@/components/ReportShell';
import { usePermissions } from '@/contexts/AuthContext';
import { ACTION_LABEL, DOC_STATUS, GROUP_LABEL, MODE_LABEL, REQUEST_STATUS } from '@/lib/labels';
import { formatCnpj, formatDate, formatDateTime, todayISO } from '@/lib/format';
import type { ReportColumn } from '@/lib/export/types';
import type { CategoryGroup, Company, DocumentView, RequestStatus, RequestView } from '@/lib/types';

type Tab = 'vencimentos' | 'dossie' | 'produtividade' | 'solicitacoes' | 'whatsapp' | 'acessos';

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const GROUPS = Object.keys(GROUP_LABEL) as CategoryGroup[];

function useCompanies() {
  return useQuery({
    queryKey: ['companies-report'],
    queryFn: async () => unwrap(await supabase.from('companies').select('id, razao_social, cnpj, regime_tributario, municipio, uf, contract_status').order('razao_social')) as
      Pick<Company, 'id' | 'razao_social' | 'cnpj' | 'regime_tributario' | 'municipio' | 'uf' | 'contract_status'>[],
    staleTime: 60_000,
  });
}

function CompanySelect({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  const companies = useCompanies();
  return (
    <Field label="Empresa" required={required}>
      <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={companies.isLoading}>
        <option value="">{required ? 'Selecione…' : 'Todas'}</option>
        {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
      </Select>
    </Field>
  );
}

function companyName(id: string, list?: { id: string; razao_social: string }[]) {
  return id ? list?.find((c) => c.id === id)?.razao_social ?? 'empresa selecionada' : 'todas';
}

function Period({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return <>
    <Field label="De"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
    <Field label="Até"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
  </>;
}

export default function ReportsPage() {
  const { isAdmin } = usePermissions();
  const [tab, setTab] = useState<Tab>('vencimentos');
  return (
    <>
      <PageHeader title="Relatórios" subtitle="Dados reais do sistema, com os mesmos acessos das telas. Exporte em Excel ou PDF; cada exportação fica registrada." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'vencimentos', label: 'Vencimentos' },
        { id: 'dossie', label: 'Situação por empresa' },
        { id: 'produtividade', label: 'Tarefas e produtividade' },
        { id: 'solicitacoes', label: 'Solicitações' },
        { id: 'whatsapp', label: 'WhatsApp' },
        ...(isAdmin ? [{ id: 'acessos' as Tab, label: 'Acessos e downloads' }] : []),
      ]} />
      <div className="mt-6">
        {tab === 'vencimentos' && <ExpirationsReport />}
        {tab === 'dossie' && <CompanyReport />}
        {tab === 'produtividade' && <ProductivityReport />}
        {tab === 'solicitacoes' && <RequestsReport />}
        {tab === 'whatsapp' && <WhatsAppReport />}
        {tab === 'acessos' && isAdmin && <AccessReport />}
      </div>
      {isAdmin && <ExportsLog />}
    </>
  );
}

// ------------------------------------------------------------------ Vencimentos
const WINDOWS = {
  vencidos: 'Somente vencidos',
  '7': 'Vencidos e a vencer em até 7 dias',
  '15': 'Vencidos e a vencer em até 15 dias',
  '30': 'Vencidos e a vencer em até 30 dias',
  '60': 'Vencidos e a vencer em até 60 dias',
  '90': 'Vencidos e a vencer em até 90 dias',
  sem_validade: 'Sem data de validade cadastrada',
} as const;
type Win = keyof typeof WINDOWS;

const docColumns: ReportColumn<DocumentView>[] = [
  { key: 'empresa', label: 'Empresa', width: 36, value: (d) => d.razao_social },
  { key: 'cnpj', label: 'CNPJ', width: 20, value: (d) => formatCnpj(d.cnpj) },
  { key: 'documento', label: 'Documento', width: 32, value: (d) => d.title },
  { key: 'categoria', label: 'Categoria', width: 24, value: (d) => d.category_name },
  { key: 'grupo', label: 'Grupo', value: (d) => GROUP_LABEL[d.category_group] },
  { key: 'validade', label: 'Validade', type: 'date', value: (d) => d.expiry_date },
  { key: 'dias', label: 'Dias p/ vencer', type: 'number', value: (d) => d.days_to_expiry },
  { key: 'situacao', label: 'Situação', width: 22, value: (d) => DOC_STATUS[d.status].label },
  { key: 'renovacao', label: 'Renovação', width: 26, value: (d) => MODE_LABEL[d.renewal_mode] },
];

function ExpirationsReport() {
  const [win, setWin] = useState<Win>('30');
  const [company, setCompany] = useState('');
  const [group, setGroup] = useState<CategoryGroup | ''>('');
  const companies = useCompanies();
  const today = todayISO();
  const q = useQuery({
    queryKey: ['report', 'vencimentos', win, company, group],
    queryFn: async () => {
      let s = supabase.from('v_documents').select('*').is('archived_at', null).order('expiry_date', { ascending: true, nullsFirst: false }).limit(10000);
      if (win === 'sem_validade') s = s.is('expiry_date', null);
      else if (win === 'vencidos') s = s.lt('expiry_date', today);
      else s = s.lte('expiry_date', addDays(today, Number(win)));
      if (company) s = s.eq('company_id', company);
      if (group) s = s.eq('category_group', group);
      return unwrap(await s) as DocumentView[];
    },
  });
  const columns = win === 'sem_validade' ? docColumns.filter((c) => !['validade', 'dias'].includes(c.key)) : docColumns;
  return (
    <ReportShell reportKey="vencimentos" title="Vencimentos de documentos"
      description="Documentos ativos (não arquivados) por janela de vencimento, do mais urgente ao mais distante."
      lines={[`Janela: ${WINDOWS[win]} (referência ${formatDate(today)})`, `Empresa: ${companyName(company, companies.data)}`, `Grupo: ${group ? GROUP_LABEL[group] : 'todos os que você acessa'}`]}
      filterValues={{ janela: win, empresa: company || null, grupo: group || null, referencia: today }}
      columns={columns} rows={q.data} loading={q.isLoading} error={q.error}
      filters={<div className="grid gap-3 md:grid-cols-3">
        <Field label="Janela"><Select value={win} onChange={(e) => setWin(e.target.value as Win)}>
          {(Object.keys(WINDOWS) as Win[]).map((k) => <option key={k} value={k}>{WINDOWS[k]}</option>)}</Select></Field>
        <CompanySelect value={company} onChange={setCompany} />
        <Field label="Grupo"><Select value={group} onChange={(e) => setGroup(e.target.value as CategoryGroup | '')}>
          <option value="">Todos</option>{GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}</Select></Field>
      </div>} />
  );
}

// ------------------------------------------------------------------ Situação por empresa
function CompanyReport() {
  const [company, setCompany] = useState('');
  const companies = useCompanies();
  const c = companies.data?.find((x) => x.id === company);
  const q = useQuery({
    queryKey: ['report', 'dossie', company],
    enabled: !!company,
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('company_id', company).is('archived_at', null)
      .order('category_group').order('title').limit(5000)) as DocumentView[],
  });
  const rows = q.data;
  const count = (f: (d: DocumentView) => boolean) => rows?.filter(f).length ?? 0;
  const columns: ReportColumn<DocumentView>[] = [
    { key: 'grupo', label: 'Grupo', value: (d) => GROUP_LABEL[d.category_group] },
    { key: 'documento', label: 'Documento', width: 32, value: (d) => d.title },
    { key: 'numero', label: 'Número', width: 18, value: (d) => d.document_number },
    { key: 'emissao', label: 'Emissão', type: 'date', value: (d) => d.issue_date },
    { key: 'validade', label: 'Validade', type: 'date', value: (d) => d.expiry_date },
    { key: 'situacao', label: 'Situação', width: 22, value: (d) => DOC_STATUS[d.status].label },
    { key: 'arquivo', label: 'Arquivo atual', width: 30, value: (d) => d.current_file_name ? `${d.current_file_name} (v${d.current_version_number})` : 'Sem arquivo' },
  ];
  const lines = c ? [
    `Empresa: ${c.razao_social} · CNPJ ${formatCnpj(c.cnpj)}`,
    [c.regime_tributario, c.municipio && `${c.municipio}/${c.uf ?? ''}`].filter(Boolean).join(' · ') || 'Regime e município não informados',
    `Resumo: ${rows?.length ?? 0} documento(s) · ${count((d) => d.status === 'valido')} válido(s) · ${count((d) => d.status === 'vencido')} vencido(s) · ${count((d) => !d.current_version_id)} sem arquivo`,
  ] : [];
  return (
    <ReportShell reportKey="dossie" title="Situação documental da empresa"
      description="Todos os documentos ativos de uma empresa, com validade, situação e arquivo atual. Ideal para enviar ao cliente ou anexar a um processo."
      notReady={company ? null : 'Escolha uma empresa para gerar o relatório.'}
      lines={lines} filterValues={{ empresa: company }} columns={columns} rows={rows} loading={q.isLoading && !!company} error={q.error}
      filters={<div className="grid gap-3 md:grid-cols-2"><CompanySelect value={company} onChange={setCompany} required /></div>} />
  );
}

// ------------------------------------------------------------------ Produtividade
interface ProdRow { assignee_id: string | null; assignee_name: string; concluidas: number; concluidas_no_prazo: number; nao_emitidas: number; abertas: number; atrasadas: number; media_dias_conclusao: number | null }

function ProductivityReport() {
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [group, setGroup] = useState<CategoryGroup | ''>('');
  const q = useQuery({
    queryKey: ['report', 'produtividade', from, to, group],
    queryFn: async () => unwrap(await supabase.rpc('report_productivity', { p_from: from, p_to: to, p_group: group || null })) as ProdRow[],
  });
  const tot = (k: keyof ProdRow) => (q.data ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const columns: ReportColumn<ProdRow>[] = [
    { key: 'responsavel', label: 'Responsável', width: 30, value: (r) => r.assignee_name },
    { key: 'concluidas', label: 'Concluídas', type: 'number', value: (r) => Number(r.concluidas) },
    { key: 'no_prazo', label: 'No prazo', type: 'number', value: (r) => Number(r.concluidas_no_prazo) },
    { key: 'pct', label: '% no prazo', type: 'percent', value: (r) => Number(r.concluidas) ? (Number(r.concluidas_no_prazo) / Number(r.concluidas)) * 100 : null },
    { key: 'media', label: 'Média de dias p/ concluir', type: 'number', width: 24, value: (r) => r.media_dias_conclusao === null ? null : Number(r.media_dias_conclusao) },
    { key: 'nao_emitidas', label: 'Não emitidas', type: 'number', value: (r) => Number(r.nao_emitidas) },
    { key: 'abertas', label: 'Abertas hoje', type: 'number', value: (r) => Number(r.abertas) },
    { key: 'atrasadas', label: 'Atrasadas hoje', type: 'number', value: (r) => Number(r.atrasadas) },
  ];
  return (
    <ReportShell reportKey="produtividade" title="Tarefas e produtividade"
      description="Tarefas concluídas e não emitidas no período, por responsável, com o retrato atual das abertas e atrasadas."
      lines={[`Período: ${formatDate(from)} a ${formatDate(to)}`, `Grupo: ${group ? GROUP_LABEL[group] : 'todos os que você acessa'}`,
        `Totais: ${tot('concluidas')} concluída(s), ${tot('nao_emitidas')} não emitida(s), ${tot('abertas')} aberta(s), ${tot('atrasadas')} atrasada(s)`]}
      filterValues={{ de: from, ate: to, grupo: group || null }}
      columns={columns} rows={q.data} loading={q.isLoading} error={q.error}
      summary={q.data && <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Concluídas no período" value={tot('concluidas')} tone="green" />
        <StatCard label="Concluídas no prazo" value={tot('concluidas') ? `${Math.round((tot('concluidas_no_prazo') / tot('concluidas')) * 100)}%` : '—'} tone="blue" />
        <StatCard label="Abertas hoje" value={tot('abertas')} />
        <StatCard label="Atrasadas hoje" value={tot('atrasadas')} tone="red" />
      </div>}
      filters={<div className="grid gap-3 md:grid-cols-3"><Period from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <Field label="Grupo"><Select value={group} onChange={(e) => setGroup(e.target.value as CategoryGroup | '')}>
          <option value="">Todos</option>{GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}</Select></Field></div>} />
  );
}

// ------------------------------------------------------------------ Solicitações
interface ReqSummary { status: RequestStatus; channel: string; quantidade: number; encerradas: number; media_horas_atendimento: number | null }

function RequestsReport() {
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [company, setCompany] = useState('');
  const companies = useCompanies();
  const list = useQuery({
    queryKey: ['report', 'solicitacoes', from, to, company],
    queryFn: async () => {
      let s = supabase.from('v_requests').select('*').gte('created_at', `${from}T00:00:00-03:00`).lte('created_at', `${to}T23:59:59-03:00`)
        .order('created_at', { ascending: false }).limit(10000);
      if (company) s = s.eq('company_id', company);
      return unwrap(await s) as RequestView[];
    },
  });
  const summary = useQuery({
    queryKey: ['report', 'solicitacoes-resumo', from, to, company],
    queryFn: async () => unwrap(await supabase.rpc('report_requests_summary', { p_from: from, p_to: to, p_company: company || null })) as ReqSummary[],
  });
  const s = summary.data ?? [];
  const total = s.reduce((a, r) => a + Number(r.quantidade), 0);
  const closed = s.reduce((a, r) => a + Number(r.encerradas), 0);
  const avgH = closed ? s.reduce((a, r) => a + Number(r.media_horas_atendimento ?? 0) * Number(r.encerradas), 0) / closed : null;
  const portal = s.filter((r) => r.channel === 'portal').reduce((a, r) => a + Number(r.quantidade), 0);
  const hours = (r: RequestView) => r.closed_at ? Math.round(((+new Date(r.closed_at) - +new Date(r.created_at)) / 36e5) * 10) / 10 : null;
  const columns: ReportColumn<RequestView>[] = [
    { key: 'protocolo', label: 'Protocolo', width: 18, value: (r) => r.protocol },
    { key: 'empresa', label: 'Empresa', width: 34, value: (r) => r.razao_social },
    { key: 'documento', label: 'Documento', width: 28, value: (r) => r.document_label },
    { key: 'canal', label: 'Canal', value: (r) => r.channel === 'portal' ? 'Portal' : 'Equipe' },
    { key: 'aberta', label: 'Aberta em', type: 'datetime', width: 18, value: (r) => r.created_at },
    { key: 'situacao', label: 'Situação', width: 24, value: (r) => REQUEST_STATUS[r.status].label },
    { key: 'encerrada', label: 'Encerrada em', type: 'datetime', width: 18, value: (r) => r.closed_at },
    { key: 'horas', label: 'Horas até encerrar', type: 'number', value: hours },
    { key: 'responsavel', label: 'Responsável', width: 24, value: (r) => r.assignee_name },
  ];
  return (
    <ReportShell reportKey="solicitacoes" title="Solicitações de documentos"
      description="Solicitações abertas no período, com canal, situação e tempo até o encerramento."
      lines={[`Período de abertura: ${formatDate(from)} a ${formatDate(to)}`, `Empresa: ${companyName(company, companies.data)}`,
        `Resumo: ${total} solicitação(ões), ${closed} encerrada(s), ${portal} pelo portal, tempo médio de atendimento ${avgH === null ? '—' : `${avgH.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`}`]}
      filterValues={{ de: from, ate: to, empresa: company || null }}
      columns={columns} rows={list.data} loading={list.isLoading} error={list.error ?? summary.error}
      summary={summary.isLoading ? <Spinner /> : <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Solicitações no período" value={total} />
        <StatCard label="Encerradas" value={closed} tone="green" />
        <StatCard label="Pelo portal do cliente" value={portal} tone="blue" />
        <StatCard label="Tempo médio até encerrar" value={avgH === null ? '—' : `${avgH.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`} />
      </div>}
      filters={<div className="grid gap-3 md:grid-cols-3"><Period from={from} to={to} setFrom={setFrom} setTo={setTo} /><CompanySelect value={company} onChange={setCompany} /></div>} />
  );
}

// ------------------------------------------------------------------ WhatsApp
interface WaRow { prepared_by: string | null; prepared_by_name: string; preparadas: number; confirmadas: number; descartadas: number; pendentes: number; links: number; acessos_aos_links: number }

function WhatsAppReport() {
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [company, setCompany] = useState('');
  const companies = useCompanies();
  const q = useQuery({
    queryKey: ['report', 'whatsapp', from, to, company],
    queryFn: async () => unwrap(await supabase.rpc('report_whatsapp_summary', { p_from: from, p_to: to, p_company: company || null })) as WaRow[],
  });
  const tot = (k: keyof WaRow) => (q.data ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const columns: ReportColumn<WaRow>[] = [
    { key: 'pessoa', label: 'Preparada por', width: 28, value: (r) => r.prepared_by_name },
    { key: 'preparadas', label: 'Mensagens', type: 'number', value: (r) => Number(r.preparadas) },
    { key: 'confirmadas', label: 'Envio confirmado pelo usuário', type: 'number', width: 28, value: (r) => Number(r.confirmadas) },
    { key: 'descartadas', label: 'Descartadas', type: 'number', value: (r) => Number(r.descartadas) },
    { key: 'pendentes', label: 'Sem confirmação', type: 'number', value: (r) => Number(r.pendentes) },
    { key: 'links', label: 'Links gerados', type: 'number', value: (r) => Number(r.links) },
    { key: 'acessos', label: 'Acessos aos links', type: 'number', value: (r) => Number(r.acessos_aos_links) },
  ];
  return (
    <ReportShell reportKey="whatsapp" title="Envios por WhatsApp"
      description="Mensagens preparadas no período. Envio manual: 'confirmado' significa que a pessoa declarou ter enviado; o sistema não verifica entrega nem leitura."
      lines={[`Período: ${formatDate(from)} a ${formatDate(to)}`, `Empresa: ${companyName(company, companies.data)}`,
        `Totais: ${tot('preparadas')} mensagem(ns), ${tot('confirmadas')} com envio confirmado pelo usuário, ${tot('descartadas')} descartada(s), ${tot('pendentes')} sem confirmação`,
        'Envio manual pelo WhatsApp Web: o sistema não confirma entrega nem leitura.']}
      filterValues={{ de: from, ate: to, empresa: company || null }}
      columns={columns} rows={q.data} loading={q.isLoading} error={q.error}
      filters={<div className="grid gap-3 md:grid-cols-3"><Period from={from} to={to} setFrom={setFrom} setTo={setTo} /><CompanySelect value={company} onChange={setCompany} /></div>} />
  );
}

// ------------------------------------------------------------------ Acessos (admin)
interface AccessRow { id: number; occurred_at: string; action: string; actor_id: string | null; company_id: string | null; context: string | null; new_data: { file_name?: string; portal?: boolean; version_number?: number } | null }

function AccessReport() {
  const [from, setFrom] = useState(addDays(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [company, setCompany] = useState('');
  const companies = useCompanies();
  const people = useQuery({
    queryKey: ['profiles-all'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('id, full_name, email')) as { id: string; full_name: string; email: string }[],
  });
  const q = useQuery({
    queryKey: ['report', 'acessos', from, to, company],
    queryFn: async () => {
      let s = supabase.from('audit_logs').select('id, occurred_at, action, actor_id, company_id, context, new_data')
        .in('action', ['DOWNLOAD', 'VIEW']).gte('occurred_at', `${from}T00:00:00-03:00`).lte('occurred_at', `${to}T23:59:59-03:00`)
        .order('occurred_at', { ascending: false }).limit(10000);
      if (company) s = s.eq('company_id', company);
      return unwrap(await s) as AccessRow[];
    },
  });
  const who = useMemo(() => new Map((people.data ?? []).map((p) => [p.id, p.full_name || p.email])), [people.data]);
  const comp = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c.razao_social])), [companies.data]);
  const columns: ReportColumn<AccessRow>[] = [
    { key: 'quando', label: 'Data e hora', type: 'datetime', width: 18, value: (r) => r.occurred_at },
    { key: 'acao', label: 'Ação', value: (r) => ACTION_LABEL[r.action] ?? r.action },
    { key: 'arquivo', label: 'Arquivo', width: 30, value: (r) => r.new_data?.file_name ? `${r.new_data.file_name}${r.new_data.version_number ? ` (v${r.new_data.version_number})` : ''}` : null },
    { key: 'empresa', label: 'Empresa', width: 32, value: (r) => (r.company_id && comp.get(r.company_id)) || null },
    { key: 'quem', label: 'Quem', width: 26, value: (r) => r.actor_id ? who.get(r.actor_id) ?? 'Usuário removido' : r.context === 'Link enviado por WhatsApp' ? 'Destinatário do link' : 'Sistema' },
    { key: 'origem', label: 'Origem', width: 24, value: (r) => r.context === 'Link enviado por WhatsApp' ? 'Link de WhatsApp' : r.new_data?.portal ? 'Portal do cliente' : 'Sistema interno' },
  ];
  return (
    <ReportShell reportKey="acessos" title="Acessos e downloads de arquivos"
      description="Quem visualizou ou baixou arquivos, por onde e quando. Útil para pedidos de titulares de dados (LGPD) e auditorias."
      lines={[`Período: ${formatDate(from)} a ${formatDate(to)}`, `Empresa: ${companyName(company, companies.data)}`]}
      filterValues={{ de: from, ate: to, empresa: company || null }}
      columns={columns} rows={q.data} loading={q.isLoading || people.isLoading} error={q.error ?? people.error}
      filters={<div className="grid gap-3 md:grid-cols-3"><Period from={from} to={to} setFrom={setFrom} setTo={setTo} /><CompanySelect value={company} onChange={setCompany} /></div>} />
  );
}

// ------------------------------------------------------------------ Registro de exportações (admin)
const REPORT_NAME: Record<string, string> = {
  vencimentos: 'Vencimentos', dossie: 'Situação por empresa', produtividade: 'Tarefas e produtividade',
  solicitacoes: 'Solicitações', whatsapp: 'WhatsApp', acessos: 'Acessos e downloads',
};

function ExportsLog() {
  const q = useQuery({
    queryKey: ['report-exports'],
    queryFn: async () => unwrap(await supabase.from('report_exports').select('*, profiles:exported_by(full_name)').order('exported_at', { ascending: false }).limit(20)) as
      { id: number; report: string; format: string; row_count: number; exported_at: string; filters: Record<string, unknown>; profiles: { full_name: string } | null }[],
  });
  return (
    <Card title="Exportações recentes" className="mt-6">
      {q.isLoading ? <Spinner /> : !q.data?.length ? <p className="text-sm text-slate-500">Nenhuma exportação registrada.</p> : (
        <ul className="divide-y divide-slate-100 text-sm">
          {q.data.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="text-slate-700">{REPORT_NAME[e.report] ?? e.report} · {e.format.toUpperCase()} · {e.row_count} linha(s)</span>
              <span className="text-xs text-slate-500">{e.profiles?.full_name ?? '—'} · {formatDateTime(e.exported_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

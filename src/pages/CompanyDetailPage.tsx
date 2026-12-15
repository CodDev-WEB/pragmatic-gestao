import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, Pencil, Plus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, EmptyState, ErrorBox, InfoRow, Spinner, Tabs } from '@/components/ui';
import { DocStatusBadge, PriorityBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { DocumentsTable } from '@/components/DocumentsTable';
import { DocumentFormModal } from '@/components/DocumentFormModal';
import { CompanyFormModal } from '@/components/CompanyFormModal';
import { ContactsPanel } from '@/components/ContactsPanel';
import { CompanyAccessPanel } from '@/components/CompanyAccessPanel';
import { AuditTimeline } from '@/components/AuditTimeline';
import { daysLabel, formatCnpj, formatDate, formatPhone } from '@/lib/format';
import { CONTRACT_LABEL } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import { usePermissions } from '@/contexts/AuthContext';
import type { Company, DocumentView, RequestView, TaskView } from '@/lib/types';
import { RequestsTable } from './RequestsPage';
import { NewRequestModal } from '@/components/NewRequestModal';
import { WhatsAppSendModal } from '@/components/WhatsAppSendModal';
import { WhatsAppHistory } from '@/components/WhatsAppHistory';

type Tab = 'visao' | 'documentos' | 'certidoes' | 'licencas' | 'tarefas' | 'solicitacoes' | 'historico' | 'contatos' | 'whatsapp' | 'config';

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { canManageCompanies, isAdmin } = usePermissions();
  const staff = useStaff();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('aba') as Tab) || 'visao');
  const [sending, setSending] = useState(false);
  useEffect(() => { const a = params.get('aba') as Tab | null; if (a) setTab(a); }, [params]);
  const [editing, setEditing] = useState(false);
  const [newDoc, setNewDoc] = useState(false);

  const company = useQuery({
    queryKey: ['company', id],
    queryFn: async () => unwrap(await supabase.from('companies').select('*').eq('id', id!).maybeSingle()) as Company | null,
  });
  const docs = useQuery({
    queryKey: ['documents', 'company', id],
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('company_id', id!).is('archived_at', null)
      .order('expiry_date', { ascending: true, nullsFirst: false })) as DocumentView[],
  });
  const tasks = useQuery({
    queryKey: ['tasks', 'company', id],
    queryFn: async () => unwrap(await supabase.from('v_tasks').select('*').eq('company_id', id!).order('created_at', { ascending: false }).limit(100)) as TaskView[],
  });

  const requests = useQuery({
    queryKey: ['requests', 'company', id],
    queryFn: async () => unwrap(await supabase.from('v_requests').select('*').eq('company_id', id!).order('created_at', { ascending: false }).limit(100)) as RequestView[],
  });
  const [newRequest, setNewRequest] = useState(false);

  const stats = useMemo(() => {
    const rows = docs.data ?? [];
    return {
      valid: rows.filter((d) => d.status === 'valido').length,
      expiring: rows.filter((d) => ['proximo_vencimento', 'renovacao_programada'].includes(d.status)).length,
      expired: rows.filter((d) => ['vencido', 'aguardando_emissao'].includes(d.status)).length,
      regularization: rows.filter((d) => d.status === 'aguardando_regularizacao').length,
    };
  }, [docs.data]);

  if (company.isLoading) return <Spinner />;
  if (company.error) return <ErrorBox error={company.error} onRetry={() => company.refetch()} />;
  const c = company.data;
  if (!c) return <ErrorBox error="Empresa não encontrada ou sem permissão de acesso." />;

  const certificates = docs.data?.filter((d) => d.is_certificate) ?? [];
  const licenses = docs.data?.filter((d) => d.is_license) ?? [];
  const monitored = (docs.data ?? []).filter((d) => d.expiry_date);
  const openTasks = (tasks.data ?? []).filter((t) => !['concluida', 'nao_emitida', 'cancelada'].includes(t.status));
  const owner = staff.data?.find((p) => p.id === c.internal_owner_id)?.full_name;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'visao', label: 'Dossiê' },
    { id: 'documentos', label: 'Documentos', count: docs.data?.length },
    { id: 'certidoes', label: 'Certidões', count: certificates.length },
    { id: 'licencas', label: 'Licenças e alvarás', count: licenses.length },
    { id: 'tarefas', label: 'Tarefas', count: openTasks.length },
    { id: 'solicitacoes', label: 'Solicitações', count: requests.data?.filter((r) => !['documento_disponivel', 'concluida', 'nao_emitida'].includes(r.status)).length },
    { id: 'historico', label: 'Histórico' },
    { id: 'contatos', label: 'Contatos' },
    { id: 'whatsapp', label: 'WhatsApp' },
    ...(isAdmin ? [{ id: 'config' as Tab, label: 'Acesso do cliente' }] : []),
  ];

  const address = [c.logradouro, c.numero, c.complemento, c.bairro].filter(Boolean).join(', ');

  return (
    <>
      <button onClick={() => navigate('/empresas')} className="mb-4 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" /> Empresas</button>
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{c.razao_social}</h1>
            {c.is_demo && <Badge tone="violet">Demonstração</Badge>}
            <Badge tone={c.contract_status === 'ativo' ? 'green' : 'slate'}>{CONTRACT_LABEL[c.contract_status]}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">CNPJ {formatCnpj(c.cnpj)}{c.nome_fantasia && ` · ${c.nome_fantasia}`}{c.regime_tributario && ` · ${c.regime_tributario}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageCompanies && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Editar cadastro</Button>}
          <Button onClick={() => setNewDoc(true)}><Plus className="h-4 w-4" /> Novo documento</Button>
        </div>
      </div>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mt-6">
        {tab === 'visao' && (
          <div className="grid gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-2">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat value={stats.valid} label="Válidos" cls="text-emerald-700" />
                <Stat value={stats.expiring} label="A vencer" cls="text-amber-700" />
                <Stat value={stats.expired} label="Vencidos" cls="text-red-700" />
                <Stat value={stats.regularization} label="Aguard. regularização" cls="text-violet-700" />
              </div>
              <Card title="Situação documental (documentos com validade)">
                {docs.isLoading ? <Spinner /> : monitored.length === 0 ? (
                  <EmptyState title="Nenhum documento com validade cadastrado" action={<Button onClick={() => setNewDoc(true)}><Plus className="h-4 w-4" /> Cadastrar documento</Button>} />
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2">
                    {monitored.map((d) => (
                      <li key={d.id}>
                        <Link to={`/documentos/${d.id}`} className="block rounded-xl border border-slate-200 p-4 transition hover:border-brand-300 hover:shadow-sm">
                          <p className="font-medium text-slate-800">{d.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">Validade: {formatDate(d.expiry_date)} · {daysLabel(d.days_to_expiry)}</p>
                          <div className="mt-2"><DocStatusBadge status={d.status} /></div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              {openTasks.length > 0 && (
                <Card title="Renovações em andamento">
                  <TaskList tasks={openTasks} />
                </Card>
              )}
            </div>
            <Card title="Dados cadastrais">
              <dl className="space-y-3">
                <InfoRow label="Inscrição estadual / municipal" value={`${c.inscricao_estadual ?? '—'} / ${c.inscricao_municipal ?? '—'}`} />
                <InfoRow label="Natureza jurídica · porte" value={[c.natureza_juridica, c.porte].filter(Boolean).join(' · ')} />
                <InfoRow label="CNAE principal" value={c.cnae_principal} />
                {c.cnaes_secundarios.length > 0 && <InfoRow label="CNAEs secundários" value={c.cnaes_secundarios.join('; ')} />}
                <InfoRow label="Endereço" value={address ? `${address} — ${c.municipio ?? ''}/${c.uf ?? ''} ${c.cep ? `· CEP ${c.cep}` : ''}` : null} />
                <InfoRow label="Responsável" value={c.responsavel_nome} />
                {c.responsavel_tecnico && <InfoRow label="Responsável técnico" value={c.responsavel_tecnico} />}
                <InfoRow label="Contato" value={[formatPhone(c.telefone), formatPhone(c.whatsapp) && `WhatsApp ${formatPhone(c.whatsapp)}`, c.email].filter(Boolean).join(' · ')} />
                {c.socios.length > 0 && (
                  <InfoRow label="Sócios" value={<ul>{c.socios.map((s, i) => <li key={i}>{s.nome}{s.qualificacao && ` — ${s.qualificacao}`}{s.participacao && ` (${s.participacao}%)`}</li>)}</ul>} />
                )}
                <InfoRow label="Responsável PRAGMATIC" value={owner} />
                <InfoRow label="Início do atendimento" value={formatDate(c.service_start_date)} />
                {c.internal_notes && <div className="rounded-lg bg-amber-50 p-3"><InfoRow label="Observações internas" value={c.internal_notes} /></div>}
              </dl>
            </Card>
          </div>
        )}
        {tab === 'documentos' && <DocsCard rows={docs.data} loading={docs.isLoading} error={docs.error} onNew={() => setNewDoc(true)} />}
        {tab === 'certidoes' && <DocsCard rows={certificates} loading={docs.isLoading} error={docs.error} onNew={() => setNewDoc(true)} />}
        {tab === 'licencas' && <DocsCard rows={licenses} loading={docs.isLoading} error={docs.error} onNew={() => setNewDoc(true)} />}
        {tab === 'tarefas' && (
          <Card>{tasks.isLoading ? <Spinner /> : !tasks.data?.length ? <EmptyState title="Nenhuma tarefa para esta empresa" /> : <TaskList tasks={tasks.data} />}</Card>
        )}
        {tab === 'solicitacoes' && (
          <Card actions={<Button onClick={() => setNewRequest(true)}><Plus className="h-4 w-4" /> Registrar solicitação</Button>} title="Solicitações da empresa">
            {requests.isLoading ? <Spinner /> : !requests.data?.length ? <EmptyState title="Nenhuma solicitação" /> : <RequestsTable rows={requests.data} showCompany={false} />}
          </Card>
        )}
        {tab === 'historico' && <Card><AuditTimeline companyId={c.id} /></Card>}
        {tab === 'contatos' && <Card><ContactsPanel companyId={c.id} /></Card>}
        {tab === 'whatsapp' && (
          <Card title="Mensagens de WhatsApp" actions={<Button onClick={() => setSending(true)}><MessageCircle className="h-4 w-4" /> Nova mensagem</Button>}>
            <WhatsAppHistory filter={{ companyId: c.id }} showCompany={false} emptyHint="Nenhuma mensagem preparada para esta empresa." />
          </Card>
        )}
        {tab === 'config' && isAdmin && <Card><CompanyAccessPanel companyId={c.id} /></Card>}
      </div>

      {sending && <WhatsAppSendModal ctx={{ companyId: c.id, companyName: c.razao_social, purpose: 'livre' }} onClose={() => setSending(false)} />}
      {newRequest && <NewRequestModal mode="staff" companyId={c.id} onClose={() => setNewRequest(false)} onCreated={(rid) => navigate(`/solicitacoes/${rid}`)} />}
      {editing && <CompanyFormModal open company={c} onClose={() => setEditing(false)} />}
      {newDoc && <DocumentFormModal open companyId={c.id} onClose={() => setNewDoc(false)} onSaved={(docId) => navigate(`/documentos/${docId}`)} />}
    </>
  );
}

function Stat({ value, label, cls }: { value: number; label: string; cls: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className={`text-2xl font-semibold tabular-nums ${cls}`}>{String(value).padStart(2, '0')}</p>
      <p className="text-xs font-medium text-slate-500">{label}</p>
    </div>
  );
}

function DocsCard({ rows, loading, error, onNew }: { rows?: DocumentView[]; loading: boolean; error: unknown; onNew: () => void }) {
  return (
    <Card>
      {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : !rows?.length ? (
        <EmptyState title="Nenhum documento nesta seção" action={<Button onClick={onNew}><Plus className="h-4 w-4" /> Novo documento</Button>} />
      ) : <DocumentsTable rows={rows} showCompany={false} />}
    </Card>
  );
}

function TaskList({ tasks }: { tasks: TaskView[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link to={`/tarefas/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
            <span>
              <span className="block text-sm font-medium text-slate-800">{t.document_title}</span>
              <span className={`block text-xs ${t.is_overdue ? 'text-red-600' : 'text-slate-500'}`}>Prazo {formatDate(t.due_date)} · {t.assignee_name ?? 'sem responsável'}</span>
            </span>
            <span className="flex gap-1.5"><PriorityBadge priority={t.priority} /><TaskStatusBadge status={t.status} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, Download, ExternalLink, Eye, Pencil, Upload, ClipboardPlus, CheckCircle2, XCircle, MessageCircle } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { openVersion } from '@/lib/files';
import { Badge, Button, Card, ErrorBox, Field, InfoRow, Input, Modal, Spinner, Textarea } from '@/components/ui';
import { DocStatusBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { DocumentFormModal } from '@/components/DocumentFormModal';
import { UploadVersionModal } from '@/components/UploadVersionModal';
import { AuditTimeline } from '@/components/AuditTimeline';
import { WhatsAppSendModal } from '@/components/WhatsAppSendModal';
import { WhatsAppHistory } from '@/components/WhatsAppHistory';
import { daysLabel, formatBytes, formatCnpj, formatDate, formatDateTime, todayISO } from '@/lib/format';
import { GROUP_LABEL, MODE_HELP, MODE_LABEL } from '@/lib/labels';
import { useStaff, useWritableGroups } from '@/lib/queries';
import type { DocumentVersion, DocumentView, TaskView } from '@/lib/types';

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const staff = useStaff();
  const writable = useWritableGroups();
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [conditionModal, setConditionModal] = useState<null | boolean>(null);
  const [taskModal, setTaskModal] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const doc = useQuery({
    queryKey: ['document', id],
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('id', id!).maybeSingle()) as DocumentView | null,
  });
  const versions = useQuery({
    queryKey: ['document', id, 'versions'],
    queryFn: async () => unwrap(await supabase.from('document_versions').select('*').eq('document_id', id!).order('version_number', { ascending: false })) as DocumentVersion[],
  });
  const tasks = useQuery({
    queryKey: ['document', id, 'tasks'],
    queryFn: async () => unwrap(await supabase.from('v_tasks').select('*').eq('document_id', id!).order('created_at', { ascending: false })) as TaskView[],
  });

  const archive = useMutation({
    mutationFn: async () => unwrap(await supabase.from('documents').update({ archived_at: new Date().toISOString() }).eq('id', id!)),
    onSuccess: () => { qc.invalidateQueries(); navigate(-1); },
  });

  if (doc.isLoading) return <Spinner />;
  if (doc.error) return <ErrorBox error={doc.error} onRetry={() => doc.refetch()} />;
  const d = doc.data;
  if (!d) return <ErrorBox error="Documento não encontrado ou sem permissão de acesso." />;

  const canWrite = writable.data?.includes(d.category_group) ?? false;
  const openTask = tasks.data?.find((t) => !['concluida', 'nao_emitida', 'cancelada'].includes(t.status));
  const assignee = staff.data?.find((p) => p.id === d.renewal_assignee_id)?.full_name;
  const versionIds = (versions.data ?? []).map((v) => v.id);

  async function open(v: DocumentVersion, mode: 'VIEW' | 'DOWNLOAD') {
    setFileError(null);
    try { await openVersion(v.id, v.storage_path, v.file_name, mode); } catch (e) { setFileError((e as Error).message); }
  }

  return (
    <>
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" /> Voltar</button>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{GROUP_LABEL[d.category_group]} · {d.category_name}</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{d.title}</h1>
          <Link to={`/empresas/${d.company_id}`} className="text-sm text-brand-700 hover:underline">{d.razao_social} · {formatCnpj(d.cnpj)}</Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <DocStatusBadge status={d.status} />
            {d.restricted && <Badge tone="red">Restrito</Badge>}
            {!d.client_visible && <Badge>Oculto no portal</Badge>}
            {d.archived_at && <Badge>Arquivado</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {d.issuer_portal_url && (
            <a href={d.issuer_portal_url} target="_blank" rel="noopener noreferrer"><Button variant="secondary"><ExternalLink className="h-4 w-4" /> Portal do emissor</Button></a>
          )}
          {!d.archived_at && <Button variant="secondary" onClick={() => setSending(true)}><MessageCircle className="h-4 w-4" /> Enviar por WhatsApp</Button>}
          {canWrite && !d.archived_at && <>
            <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Editar</Button>
            {!openTask && <Button variant="secondary" onClick={() => setTaskModal(true)}><ClipboardPlus className="h-4 w-4" /> Criar tarefa</Button>}
            <Button onClick={() => setUploading(true)}><Upload className="h-4 w-4" /> Anexar nova versão</Button>
          </>}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Dados do documento">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <InfoRow label="Emissão" value={formatDate(d.issue_date)} />
              <InfoRow label="Validade" value={<>{formatDate(d.expiry_date)}{d.days_to_expiry !== null && <span className="block text-xs text-slate-500">{daysLabel(d.days_to_expiry)}</span>}</>} />
              <InfoRow label="Número" value={d.document_number} />
              <InfoRow label="Órgão emissor" value={d.issuer} />
              <InfoRow label="Versão atual" value={d.current_version_number ? `v${d.current_version_number} de ${d.version_count}` : <span className="text-red-600">Sem arquivo anexado</span>} />
              <InfoRow label="Atualizado em" value={formatDateTime(d.updated_at)} />
              {d.description && <div className="col-span-full"><InfoRow label="Descrição" value={d.description} /></div>}
              {d.notes && <div className="col-span-full rounded-lg bg-amber-50 p-3"><InfoRow label="Observações internas" value={d.notes} /></div>}
            </dl>
          </Card>

          <Card title="Histórico de versões" actions={<span className="text-xs text-slate-500">Nenhuma versão é sobrescrita</span>}>
            {fileError && <div className="mb-3"><ErrorBox error={fileError} /></div>}
            {versions.isLoading ? <Spinner /> : !versions.data?.length ? (
              <p className="text-sm text-slate-500">Nenhum arquivo anexado. {canWrite && 'Use “Anexar nova versão”.'}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {versions.data.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
                        v{v.version_number} · <span className="truncate">{v.file_name}</span>
                        {v.is_current ? <Badge tone="green">Atual</Badge> : <Badge>Substituída</Badge>}
                      </p>
                      <p className="text-xs text-slate-500">
                        Emissão {formatDate(v.issue_date)} · validade {formatDate(v.expiry_date)} · {formatBytes(v.size_bytes)} · enviado em {formatDateTime(v.uploaded_at)} por {staff.data?.find((p) => p.id === v.uploaded_by)?.full_name ?? '—'}
                      </p>
                      {v.notes && <p className="text-xs text-slate-600">{v.notes}</p>}
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" onClick={() => open(v, 'VIEW')}><Eye className="h-4 w-4" /> Ver</Button>
                      <Button variant="ghost" onClick={() => open(v, 'DOWNLOAD')}><Download className="h-4 w-4" /> Baixar</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Histórico de alterações">
            <AuditTimeline recordIds={[d.id, ...versionIds]} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Regra de renovação">
            <p className="text-sm font-medium text-slate-800">{MODE_LABEL[d.renewal_mode]}</p>
            <p className="mt-1 text-xs text-slate-500">{MODE_HELP[d.renewal_mode]}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <InfoRow label="Antecedência" value={`${d.effective_lead_days} dias${d.lead_days === null ? ' (padrão)' : ''}`} />
              <InfoRow label="Alerta" value={`${d.effective_alert_days} dias${d.alert_days === null ? ' (padrão)' : ''}`} />
              <InfoRow label={d.renewal_mode === 'apos_vencimento' ? 'Emissão liberada em' : 'Tarefa abre em'}
                value={d.renewal_mode === 'sem_renovacao' ? 'Sem tarefa automática' : formatDate(d.renewal_opens_on)} />
              <InfoRow label="Responsável" value={assignee ?? 'Padrão'} />
            </dl>
            {d.renewal_mode === 'condicional' && (
              <div className={`mt-4 rounded-lg p-3 ${d.condition_met ? 'bg-emerald-50' : 'bg-violet-50'}`}>
                <p className="text-xs font-medium text-slate-600">Condição necessária</p>
                <p className="text-sm text-slate-800">{d.renewal_condition}</p>
                <p className={`mt-1 text-xs font-medium ${d.condition_met ? 'text-emerald-700' : 'text-violet-700'}`}>
                  {d.condition_met ? 'Condição atendida — tarefa liberada' : 'Condição pendente — tarefa bloqueada'}
                </p>
                {canWrite && (
                  <Button variant="secondary" className="mt-2 w-full" onClick={() => setConditionModal(!d.condition_met)}>
                    {d.condition_met ? <><XCircle className="h-4 w-4" /> Marcar como pendente</> : <><CheckCircle2 className="h-4 w-4" /> Marcar condição como atendida</>}
                  </Button>
                )}
              </div>
            )}
          </Card>

          <Card title="WhatsApp">
            <WhatsAppHistory filter={{ documentId: d.id }} showCompany={false} emptyHint="Nenhuma mensagem deste documento foi preparada." />
          </Card>

          <Card title="Tarefas de renovação">
            {tasks.isLoading ? <Spinner /> : !tasks.data?.length ? <p className="text-sm text-slate-500">Nenhuma tarefa registrada.</p> : (
              <ul className="space-y-2">
                {tasks.data.map((t) => (
                  <li key={t.id}>
                    <Link to={`/tarefas/${t.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">Prazo {formatDate(t.due_date)}</span>
                        <TaskStatusBadge status={t.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{t.origin === 'automatica' ? `Ciclo de vencimento ${formatDate(t.cycle_expiry_date)}` : 'Tarefa manual'} · {t.assignee_name ?? 'sem responsável'}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {canWrite && !d.archived_at && (
            <Card title="Arquivamento">
              <p className="text-xs text-slate-500">Documentos não são excluídos. Ao arquivar, ele deixa de ser monitorado, mas o histórico e os arquivos são preservados.</p>
              <Button variant="secondary" className="mt-3 w-full" loading={archive.isPending}
                onClick={() => { if (confirm('Arquivar este documento? Ele deixará de gerar alertas e tarefas.')) archive.mutate(); }}>
                <Archive className="h-4 w-4" /> Arquivar documento
              </Button>
              {archive.error && <p className="mt-2 text-xs text-red-600">{(archive.error as Error).message}</p>}
            </Card>
          )}
        </div>
      </div>

      {editing && <DocumentFormModal open onClose={() => setEditing(false)} document={d} />}
      {uploading && <UploadVersionModal open onClose={() => setUploading(false)} doc={d} />}
      {conditionModal !== null && <ConditionModal documentId={d.id} met={conditionModal} onClose={() => setConditionModal(null)} />}
      {taskModal && <ManualTaskModal doc={d} onClose={() => setTaskModal(false)} />}
      {sending && <WhatsAppSendModal ctx={{ companyId: d.company_id, companyName: d.razao_social, documentId: d.id }} onClose={() => setSending(false)} />}
    </>
  );
}

function ConditionModal({ documentId, met, onClose }: { documentId: string; met: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('set_renewal_condition', { p_document_id: documentId, p_met: met, p_note: note })),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title={met ? 'Condição atendida' : 'Condição pendente'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={!note.trim()} loading={save.isPending} onClick={() => save.mutate()}>Confirmar</Button></>}>
      {save.error && <p className="mb-3 text-sm text-red-600">{(save.error as Error).message}</p>}
      <Field label="Como foi verificado?" required hint="Ex.: guia paga em 10/01, comprovante enviado pelo cliente.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}

function ManualTaskModal({ doc, onClose }: { doc: DocumentView; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const staff = useStaff();
  const [due, setDue] = useState(doc.expiry_date && doc.expiry_date > todayISO() ? doc.expiry_date : todayISO());
  const [assignee, setAssignee] = useState(doc.renewal_assignee_id ?? '');
  const [instructions, setInstructions] = useState('');
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.from('renewal_tasks').insert({
      document_id: doc.id, company_id: doc.company_id, origin: 'manual', renewal_mode: doc.renewal_mode,
      status: 'pendente', priority: 'media', assignee_id: assignee || null, opens_on: todayISO(), due_date: due,
      instructions: instructions || null,
    }).select('id').single()) as { id: string },
    onSuccess: (row) => { qc.invalidateQueries(); navigate(`/tarefas/${row.id}`); },
  });
  return (
    <Modal open onClose={onClose} title="Criar tarefa manual"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} disabled={!due || due < todayISO()} onClick={() => save.mutate()}>Criar tarefa</Button></>}>
      {save.error && <p className="mb-3 text-sm text-red-600">{(save.error as Error).message}</p>}
      <div className="space-y-3">
        <Field label="Prazo" required><Input type="date" min={todayISO()} value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Responsável">
          <select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Sem responsável</option>
            {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </Field>
        <Field label="Instruções"><Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

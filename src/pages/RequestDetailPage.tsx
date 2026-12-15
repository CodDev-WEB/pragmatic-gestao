import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, ErrorBox, Field, InfoRow, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';
import { DocStatusBadge, RequestStatusBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { RequestThread } from '@/components/RequestThread';
import { WhatsAppSendModal } from '@/components/WhatsAppSendModal';
import { WhatsAppHistory } from '@/components/WhatsAppHistory';
import { formatCnpj, formatDate, formatDateTime } from '@/lib/format';
import { CLOSED_REQUEST_STATUSES, PRIORITY, REQUEST_STATUS } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import type { DocumentView, RequestStatus, RequestView, TaskPriority, TaskView } from '@/lib/types';

const MANUAL_STATUSES: RequestStatus[] = ['em_analise', 'em_emissao', 'aguardando_regularizacao', 'aguardando_cliente', 'documento_disponivel', 'concluida', 'nao_emitida'];
const NEEDS_MESSAGE: RequestStatus[] = ['nao_emitida', 'aguardando_cliente', 'aguardando_regularizacao'];

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const staff = useStaff();
  const [statusModal, setStatusModal] = useState(false);
  const [sending, setSending] = useState(false);

  const req = useQuery({
    queryKey: ['request', id],
    queryFn: async () => unwrap(await supabase.from('v_requests').select('*').eq('id', id!).maybeSingle()) as RequestView | null,
  });
  const doc = useQuery({
    queryKey: ['document', req.data?.document_id],
    enabled: !!req.data?.document_id,
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('id', req.data!.document_id!).maybeSingle()) as DocumentView | null,
  });
  const task = useQuery({
    queryKey: ['task', req.data?.task_id],
    enabled: !!req.data?.task_id,
    queryFn: async () => unwrap(await supabase.from('v_tasks').select('*').eq('id', req.data!.task_id!).maybeSingle()) as TaskView | null,
  });
  const update = useMutation({
    mutationFn: async (patch: { assignee_id?: string | null; priority?: TaskPriority; due_date?: string | null }) =>
      unwrap(await supabase.from('document_requests').update(patch).eq('id', id!)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['request', id] }),
  });

  if (req.isLoading) return <Spinner />;
  if (req.error) return <ErrorBox error={req.error} />;
  const r = req.data;
  if (!r) return <ErrorBox error="Solicitação não encontrada." />;
  const closed = CLOSED_REQUEST_STATUSES.includes(r.status);

  return (
    <>
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" /> Voltar</button>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="font-mono text-xs text-slate-500">Protocolo {r.protocol}</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{r.document_label}</h1>
          <Link to={`/empresas/${r.company_id}`} className="text-sm text-brand-700 hover:underline">{r.razao_social} · {formatCnpj(r.cnpj)}</Link>
          <div className="mt-2"><RequestStatusBadge status={r.status} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSending(true)}><MessageCircle className="h-4 w-4" /> Enviar por WhatsApp</Button>
          <Button variant="secondary" onClick={() => setStatusModal(true)}>Atualizar situação</Button>
        </div>
      </div>
      {update.error && <div className="mb-4"><ErrorBox error={update.error} /></div>}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Conversa com o cliente">
          <RequestThread requestId={r.id} mode="staff" canWrite staff={staff.data} clientName={r.requester_role === 'cliente' ? r.requester_name : null} />
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="mb-1 text-sm font-semibold text-slate-700">WhatsApp</p>
            <WhatsAppHistory filter={{ requestId: r.id }} showCompany={false} emptyHint="Nenhuma mensagem desta solicitação foi preparada." />
          </div>
        </Card>
        <div className="space-y-6">
          <Card title="Solicitação">
            <dl className="space-y-3">
              <InfoRow label="Aberta em" value={`${formatDateTime(r.created_at)} · ${r.channel === 'portal' ? 'portal do cliente' : 'registrada pela equipe'}`} />
              <InfoRow label="Solicitante" value={r.requester_name} />
              {r.client_notes && <InfoRow label="Observações do cliente" value={<span className="whitespace-pre-line">{r.client_notes}</span>} />}
              {r.closed_at && <InfoRow label="Encerrada em" value={formatDateTime(r.closed_at)} />}
            </dl>
          </Card>
          <Card title="Atendimento">
            <div className="space-y-3">
              <Field label="Responsável">
                <Select value={r.assignee_id ?? ''} disabled={closed} onChange={(e) => update.mutate({ assignee_id: e.target.value || null })}>
                  <option value="">Sem responsável</option>
                  {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Prioridade">
                <Select value={r.priority} disabled={closed} onChange={(e) => update.mutate({ priority: e.target.value as TaskPriority })}>
                  {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
              </Field>
              <Field label="Prazo de atendimento">
                <Input type="date" value={r.due_date ?? ''} disabled={closed} onChange={(e) => update.mutate({ due_date: e.target.value || null })} />
              </Field>
            </div>
          </Card>
          <Card title="Documento e tarefa vinculados">
            {!r.document_id ? (
              <p className="text-sm text-slate-500">Sem documento vinculado (pedido de “outro documento”). Cadastre o documento na empresa e conclua a solicitação quando ele estiver disponível.</p>
            ) : (
              <div className="space-y-3">
                {doc.data && (
                  <Link to={`/documentos/${doc.data.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand-300">
                    <p className="text-sm font-medium">{doc.data.title}</p>
                    <p className="text-xs text-slate-500">Validade {formatDate(doc.data.expiry_date)} {!doc.data.current_version_id && '· sem arquivo'}</p>
                    <div className="mt-1"><DocStatusBadge status={doc.data.status} /></div>
                  </Link>
                )}
                {task.data && (
                  <Link to={`/tarefas/${task.data.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand-300">
                    <p className="text-sm font-medium">Tarefa de emissão</p>
                    <p className="text-xs text-slate-500">Prazo {formatDate(task.data.due_date)} · {task.data.assignee_name ?? 'sem responsável'}</p>
                    <div className="mt-1"><TaskStatusBadge status={task.data.status} /></div>
                  </Link>
                )}
                <p className="text-xs text-slate-500">A situação desta solicitação acompanha a tarefa: ao anexar o documento emitido, ela é concluída e o cliente é avisado.</p>
              </div>
            )}
          </Card>
        </div>
      </div>
      {statusModal && <StatusModal request={r} onClose={() => setStatusModal(false)} />}
      {sending && <WhatsAppSendModal onClose={() => setSending(false)}
        ctx={{ companyId: r.company_id, companyName: r.razao_social, documentId: r.document_id, request: { id: r.id, protocol: r.protocol, label: r.document_label } }} />}
    </>
  );
}

function StatusModal({ request, onClose }: { request: RequestView; onClose: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RequestStatus>(request.status);
  const [message, setMessage] = useState('');
  const needs = NEEDS_MESSAGE.includes(status);
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('update_request_status', { p_request_id: request.id, p_status: status, p_message: message.trim() || null })),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Atualizar situação"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button disabled={status === request.status || (needs && !message.trim())} loading={save.isPending} onClick={() => save.mutate()}>Salvar e avisar o cliente</Button></>}>
      <div className="space-y-3">
        {save.error && <p className="text-sm text-red-600">{(save.error as Error).message}</p>}
        <Field label="Nova situação">
          <Select value={status} onChange={(e) => setStatus(e.target.value as RequestStatus)}>
            {MANUAL_STATUSES.map((s) => <option key={s} value={s}>{REQUEST_STATUS[s].label}</option>)}
          </Select>
        </Field>
        <Field label="Mensagem ao cliente" required={needs} hint="Aparece no portal e gera notificação ao cliente.">
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
        </Field>
      </div>
    </Modal>
  );
}

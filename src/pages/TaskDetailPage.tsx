import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Building2, ExternalLink, Play, Upload } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, ErrorBox, Field, InfoRow, Input, Modal, Select, Spinner, Textarea } from '@/components/ui';
import { DocStatusBadge, PriorityBadge, TaskStatusBadge } from '@/components/StatusBadge';
import { UploadVersionModal } from '@/components/UploadVersionModal';
import { formatCnpj, formatDate, formatDateTime, todayISO } from '@/lib/format';
import { MODE_HELP, MODE_LABEL, PRIORITY, TASK_STATUS } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import { useAuth } from '@/contexts/AuthContext';
import type { DocumentView, TaskEvent, TaskPriority, TaskStatus, TaskView } from '@/lib/types';

const RESULT_STATUSES: TaskStatus[] = ['em_andamento', 'aguardando_cliente', 'aguardando_orgao', 'aguardando_pagamento', 'nao_emitida', 'cancelada'];

export default function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { profile } = useAuth();
  const staff = useStaff();
  const [uploading, setUploading] = useState(false);
  const [resultModal, setResultModal] = useState(false);
  const [note, setNote] = useState('');

  const task = useQuery({
    queryKey: ['task', id],
    queryFn: async () => unwrap(await supabase.from('v_tasks').select('*').eq('id', id!).maybeSingle()) as TaskView | null,
  });
  const doc = useQuery({
    queryKey: ['document', task.data?.document_id],
    enabled: !!task.data,
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('id', task.data!.document_id).single()) as DocumentView,
  });
  const events = useQuery({
    queryKey: ['task', id, 'events'],
    queryFn: async () => unwrap(await supabase.from('task_events').select('*').eq('task_id', id!).order('created_at', { ascending: false })) as TaskEvent[],
  });

  const update = useMutation({
    mutationFn: async (patch: Partial<Pick<TaskView, 'status' | 'assignee_id' | 'priority' | 'due_date' | 'result_notes'>>) =>
      unwrap(await supabase.from('renewal_tasks').update(patch).eq('id', id!)),
    onSuccess: () => qc.invalidateQueries(),
  });
  const addNote = useMutation({
    mutationFn: async () => unwrap(await supabase.from('task_events').insert({ task_id: id, event: 'nota', note: note.trim(), actor_id: profile!.id })),
    onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['task', id, 'events'] }); },
  });

  if (task.isLoading) return <Spinner />;
  if (task.error) return <ErrorBox error={task.error} />;
  const t = task.data;
  if (!t) return <ErrorBox error="Tarefa não encontrada ou sem permissão de acesso." />;

  const open = !['concluida', 'nao_emitida', 'cancelada'].includes(t.status);
  const blockedByCondition = t.status === 'aguardando_condicao';
  const blockedByDate = t.renewal_mode === 'apos_vencimento' && !!t.document_expiry_date && t.document_expiry_date >= todayISO();
  const actor = (uid: string | null) => uid ? staff.data?.find((p) => p.id === uid)?.full_name ?? 'Usuário' : 'Sistema';

  const steps = [
    { done: t.status !== 'pendente' && t.status !== 'aguardando_condicao', label: 'Abrir a tarefa e assumir a renovação' },
    { done: false, label: 'Consultar os dados da empresa', link: `/empresas/${t.company_id}` },
    { done: false, label: 'Acessar o portal do órgão emissor e emitir o documento', href: t.issuer_portal_url },
    { done: !open && t.status === 'concluida', label: 'Anexar o arquivo e informar a nova validade' },
    { done: !open, label: 'Registrar o resultado e finalizar' },
  ];

  return (
    <>
      <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" /> Voltar</button>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Tarefa de renovação · {t.origin === 'automatica' ? 'criada automaticamente' : 'manual'}</p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">{t.document_title}</h1>
          <Link to={`/empresas/${t.company_id}`} className="text-sm text-brand-700 hover:underline">{t.razao_social} · {formatCnpj(t.cnpj)}</Link>
          <div className="mt-2 flex flex-wrap gap-2"><TaskStatusBadge status={t.status} /><PriorityBadge priority={t.priority} />{t.is_overdue && <span className="text-xs font-medium text-red-600">Atrasada</span>}</div>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2">
            {t.status === 'pendente' && (
              <Button variant="secondary" loading={update.isPending}
                onClick={() => update.mutate({ status: 'em_andamento', assignee_id: t.assignee_id ?? profile!.id })}
                disabled={blockedByDate}><Play className="h-4 w-4" /> Iniciar</Button>
            )}
            <Button variant="secondary" onClick={() => setResultModal(true)}>Registrar resultado</Button>
            <Button onClick={() => setUploading(true)} disabled={blockedByCondition || blockedByDate || !doc.data}><Upload className="h-4 w-4" /> Anexar documento emitido</Button>
          </div>
        )}
      </div>

      {update.error && <div className="mb-4"><ErrorBox error={update.error} /></div>}
      {blockedByCondition && (
        <p className="mb-4 rounded-lg bg-violet-50 p-3 text-sm text-violet-800">
          <strong>Renovação condicional bloqueada.</strong> Condição: {t.renewal_condition}. Marque a condição como atendida na <Link className="underline" to={`/documentos/${t.document_id}`}>página do documento</Link> para liberar a emissão.
        </p>
      )}
      {blockedByDate && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <strong>Renovação somente após o vencimento.</strong> A emissão fica liberada a partir de {formatDate(t.document_expiry_date ? addDay(t.document_expiry_date) : null)}.
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Roteiro de execução">
            <ol className="space-y-2">
              {steps.map((s, i) => (
                <li key={i} className="flex items-start gap-3 text-sm">
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{i + 1}</span>
                  <span className="text-slate-700">
                    {s.label}
                    {s.link && <Link to={s.link} className="ml-2 inline-flex items-center gap-1 text-brand-700 hover:underline"><Building2 className="h-3.5 w-3.5" /> abrir cadastro</Link>}
                    {s.href && <a href={s.href} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-brand-700 hover:underline"><ExternalLink className="h-3.5 w-3.5" /> portal oficial</a>}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">A emissão é feita pelo funcionário no portal oficial. O sistema não emite certidões: aqui você anexa o arquivo emitido e acompanha o prazo.</p>
            {t.instructions && <div className="mt-4"><p className="text-xs font-medium text-slate-500">Instruções</p><p className="whitespace-pre-line text-sm text-slate-700">{t.instructions}</p></div>}
            {t.result_notes && <div className="mt-4"><p className="text-xs font-medium text-slate-500">Resultado</p><p className="whitespace-pre-line text-sm text-slate-700">{t.result_notes}</p></div>}
          </Card>

          <Card title="Histórico da tarefa">
            {open && (
              <div className="mb-4 flex gap-2">
                <Input placeholder="Adicionar anotação…" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && note.trim()) addNote.mutate(); }} />
                <Button variant="secondary" disabled={!note.trim()} loading={addNote.isPending} onClick={() => addNote.mutate()}>Anotar</Button>
              </div>
            )}
            {addNote.error && <p className="mb-2 text-sm text-red-600">{(addNote.error as Error).message}</p>}
            {events.isLoading ? <Spinner /> : (
              <ol className="space-y-3 border-l border-slate-200 pl-4">
                {events.data?.map((e) => (
                  <li key={e.id} className="text-sm">
                    <p className="text-slate-800">
                      {e.event === 'criada' && 'Tarefa criada'}
                      {e.event === 'status' && <>Situação: {e.from_status && TASK_STATUS[e.from_status].label} → <strong className="font-medium">{e.to_status && TASK_STATUS[e.to_status].label}</strong></>}
                      {e.event === 'responsavel' && <>Responsável: <strong className="font-medium">{e.note}</strong></>}
                      {e.event === 'nota' && e.note}
                      {e.event === 'versao_anexada' && <>Documento anexado: {e.note}</>}
                      {e.event === 'condicao' && e.note}
                    </p>
                    {e.event === 'status' && e.note && <p className="text-xs text-slate-600">{e.note}</p>}
                    {e.event === 'criada' && e.note && <p className="text-xs text-slate-600">{e.note}</p>}
                    <p className="text-xs text-slate-500">{formatDateTime(e.created_at)} · {actor(e.actor_id)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Documento">
            <dl className="space-y-3">
              <InfoRow label="Categoria" value={t.category_name} />
              <InfoRow label="Vencimento" value={formatDate(t.document_expiry_date)} />
              <InfoRow label="Situação do documento" value={<DocStatusBadge status={t.document_status} />} />
              <InfoRow label="Regra" value={<>{MODE_LABEL[t.renewal_mode]}<span className="block text-xs text-slate-500">{MODE_HELP[t.renewal_mode]}</span></>} />
              <InfoRow label="Abertura" value={formatDate(t.opens_on)} />
            </dl>
            <Link to={`/documentos/${t.document_id}`} className="mt-4 block text-sm font-medium text-brand-700 hover:underline">Abrir documento e versões →</Link>
          </Card>
          <Card title="Atribuição">
            <div className="space-y-3">
              <Field label="Responsável">
                <Select value={t.assignee_id ?? ''} disabled={!open} onChange={(e) => update.mutate({ assignee_id: e.target.value || null })}>
                  <option value="">Sem responsável</option>
                  {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Prioridade">
                <Select value={t.priority} disabled={!open} onChange={(e) => update.mutate({ priority: e.target.value as TaskPriority })}>
                  {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
              </Field>
              <Field label="Prazo">
                <Input type="date" value={t.due_date} min={t.opens_on} disabled={!open} onChange={(e) => e.target.value && update.mutate({ due_date: e.target.value })} />
              </Field>
              {!open && <InfoRow label="Finalizada em" value={formatDateTime(t.completed_at)} />}
            </div>
          </Card>
        </div>
      </div>

      {uploading && doc.data && <UploadVersionModal open doc={doc.data} taskId={t.id} onClose={() => setUploading(false)} />}
      {resultModal && <ResultModal task={t} onClose={() => setResultModal(false)} />}
    </>
  );
}

function addDay(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function ResultModal({ task, onClose }: { task: TaskView; onClose: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<TaskStatus>(task.status === 'pendente' ? 'em_andamento' : task.status);
  const [notes, setNotes] = useState('');
  const needsNote = status === 'nao_emitida' || status === 'cancelada';
  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.from('renewal_tasks').update({
      status, result_notes: notes.trim() ? notes.trim() : task.result_notes,
    }).eq('id', task.id)),
    onSuccess: () => { qc.invalidateQueries(); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Registrar resultado"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button loading={save.isPending} disabled={needsNote && !notes.trim()} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="space-y-3">
        {save.error && <p className="text-sm text-red-600">{(save.error as Error).message}</p>}
        <p className="text-xs text-slate-500">Para concluir a tarefa, use “Anexar documento emitido”. Aqui você registra andamentos ou a impossibilidade de emissão.</p>
        <Field label="Nova situação">
          <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
            {RESULT_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS[s].label}</option>)}
          </Select>
        </Field>
        <Field label="Resultado / motivo" required={needsNote}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

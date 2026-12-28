import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Textarea } from './ui';
import { registerVersion, uploadDocumentFile, validateFile } from '@/lib/files';
import { useSettings } from '@/lib/queries';
import { formatDate, todayISO } from '@/lib/format';
import type { DocumentView } from '@/lib/types';

/** Anexa uma nova versão. A versão anterior é preservada e arquivada. */
export function UploadVersionModal({ open, onClose, doc, taskId, onDone }:
  { open: boolean; onClose: () => void; doc: DocumentView; taskId?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const settings = useSettings();
  const [file, setFile] = useState<File | null>(null);
  const first = !doc.current_version_id; // primeiro arquivo: aproveita as datas do cadastro
  const [issue, setIssue] = useState(first ? doc.issue_date ?? todayISO() : todayISO());
  const [expiry, setExpiry] = useState(first ? doc.expiry_date ?? '' : '');
  const [number, setNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A regra B só vale para renovar: o primeiro arquivo de um documento é sempre aceito.
  const blockedUntil = doc.renewal_mode === 'apos_vencimento' && doc.current_version_id && doc.expiry_date && doc.expiry_date >= todayISO() ? doc.expiry_date : null;

  const save = useMutation({
    mutationFn: async () => {
      const path = await uploadDocumentFile(doc.company_id, doc.id, file!);
      return registerVersion({ documentId: doc.id, storagePath: path, file: file!, issueDate: issue || null,
        expiryDate: expiry || null, documentNumber: number || null, notes: notes || null, taskId });
    },
    onSuccess: () => {
      qc.invalidateQueries();
      onDone?.();
      onClose();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!file) errs.file = 'Selecione o arquivo.';
    else {
      const msg = validateFile(file, { allowZip: settings.data?.allowZip ?? false, maxMb: settings.data?.maxMb ?? 25, extensions: settings.data?.extensions });
      if (msg) errs.file = msg;
    }
    if (doc.expiry_date !== null && !expiry) errs.expiry = 'Informe a nova validade.';
    if (issue && expiry && expiry < issue) errs.expiry = 'Vencimento anterior à emissão.';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }

  return (
    <Modal open={open} onClose={onClose} title={doc.current_version_id ? `Nova versão: ${doc.title}` : `Anexar arquivo: ${doc.title}`}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="version-form" type="submit" loading={save.isPending} disabled={!!blockedUntil}>{first ? 'Anexar arquivo' : 'Anexar e atualizar validade'}</Button>
      </>}>
      <form id="version-form" onSubmit={submit} className="space-y-4">
        {blockedUntil && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Regra <strong>renovação após vencimento</strong>: a nova emissão só pode ser registrada a partir do dia seguinte ao vencimento ({formatDate(blockedUntil)}).
          </p>
        )}
        {doc.current_version_id && (
          <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            A versão atual{doc.current_version_number ? ` (v${doc.current_version_number})` : ''} será preservada no histórico. Tarefas de renovação abertas deste documento serão concluídas com esta versão.
          </p>
        )}
        {save.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{(save.error as Error).message}</p>}
        <Field label="Arquivo" required error={errors.file}><Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Data de emissão"><Input type="date" value={issue} onChange={(e) => setIssue(e.target.value)} /></Field>
          <Field label={first ? 'Validade' : 'Nova validade'} required={doc.expiry_date !== null} error={errors.expiry}><Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>
          <Field label="Número do documento"><Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder={doc.document_number ?? ''} /></Field>
        </div>
        <Field label="Observações"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

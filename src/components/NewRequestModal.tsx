import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';
import { supabase, unwrap } from '@/lib/supabase';
import { GROUP_LABEL } from '@/lib/labels';
import type { CategoryGroup, RequestType } from '@/lib/types';

/** Abre uma solicitação. No portal, companyId é a empresa selecionada; na equipe, escolhe-se a empresa. */
export function NewRequestModal({ companyId, onClose, onCreated, mode }:
  { companyId?: string; onClose: () => void; onCreated: (id: string) => void; mode: 'client' | 'staff' }) {
  const qc = useQueryClient();
  const [company, setCompany] = useState(companyId ?? '');
  const [typeId, setTypeId] = useState('');
  const [other, setOther] = useState('');
  const [notes, setNotes] = useState('');

  const types = useQuery({
    queryKey: ['request-types'],
    queryFn: async () => unwrap(await supabase.rpc('portal_request_types')) as RequestType[],
    staleTime: 10 * 60_000,
  });
  const companies = useQuery({
    queryKey: ['companies-select'],
    enabled: mode === 'staff' && !companyId,
    queryFn: async () => unwrap(await supabase.from('companies').select('id, razao_social').order('razao_social').limit(2000)) as { id: string; razao_social: string }[],
  });

  const grouped = useMemo(() => {
    const m = new Map<CategoryGroup, RequestType[]>();
    for (const t of types.data ?? []) m.set(t.category_group, [...(m.get(t.category_group) ?? []), t]);
    return m;
  }, [types.data]);

  const save = useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('create_document_request', {
      p_company_id: company, p_category_id: typeId === 'outro' ? null : typeId,
      p_other_description: typeId === 'outro' ? other.trim() : null, p_notes: notes.trim() || null,
    })) as string,
    onSuccess: (id) => { qc.invalidateQueries(); onCreated(id); },
  });

  const valid = company && typeId && (typeId !== 'outro' || other.trim().length >= 3);
  return (
    <Modal open onClose={onClose} title={mode === 'client' ? 'Solicitar documento' : 'Registrar solicitação do cliente'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>Enviar solicitação</Button></>}>
      <div className="space-y-4">
        {save.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{(save.error as Error).message}</p>}
        {mode === 'staff' && !companyId && (
          <Field label="Empresa" required>
            <Select value={company} onChange={(e) => setCompany(e.target.value)}>
              <option value="">Selecione…</option>
              {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Documento" required hint={mode === 'client' ? 'Se o documento estiver válido, ele fica disponível na hora.' : undefined}>
          <Select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">Selecione…</option>
            {[...grouped.entries()].map(([g, list]) => (
              <optgroup key={g} label={GROUP_LABEL[g]}>{list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
            ))}
            <option value="outro">Outro documento…</option>
          </Select>
        </Field>
        {typeId === 'outro' && (
          <Field label="Qual documento?" required><Input maxLength={300} value={other} onChange={(e) => setOther(e.target.value)} /></Field>
        )}
        <Field label="Observações" hint="Finalidade, prazo, órgão que vai receber…">
          <Textarea maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

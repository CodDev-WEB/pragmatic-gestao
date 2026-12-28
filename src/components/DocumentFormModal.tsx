import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';
import { supabase, unwrap } from '@/lib/supabase';
import { registerVersion, uploadDocumentFile, validateFile } from '@/lib/files';
import { useCategories, useRules, useSettings, useStaff, useWritableGroups } from '@/lib/queries';
import { GROUP_LABEL, MODE_HELP, MODE_LABEL } from '@/lib/labels';
import type { CategoryGroup, DocumentRow, RenewalMode } from '@/lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
  companyId?: string;
  document?: DocumentRow | null;
  onSaved?: (id: string) => void;
}

export function DocumentFormModal({ open, onClose, companyId, document, onSaved }: Props) {
  const qc = useQueryClient();
  const categories = useCategories();
  const rules = useRules();
  const staff = useStaff();
  const settings = useSettings();
  const writable = useWritableGroups();
  const editing = !!document;

  const companies = useQuery({
    queryKey: ['companies-select'],
    enabled: !companyId && !editing,
    queryFn: async () => unwrap(await supabase.from('companies').select('id, razao_social, cnpj').order('razao_social').limit(2000)) as { id: string; razao_social: string }[],
  });

  const [f, setF] = useState({
    company_id: document?.company_id ?? companyId ?? '',
    category_id: document?.category_id ?? '',
    title: document?.title ?? '',
    description: document?.description ?? '',
    issuer: document?.issuer ?? '',
    document_number: document?.document_number ?? '',
    issue_date: document?.issue_date ?? '',
    expiry_date: document?.expiry_date ?? '',
    renewal_mode: (document?.renewal_mode ?? '') as RenewalMode | '',
    lead_days: document?.lead_days?.toString() ?? '',
    alert_days: document?.alert_days?.toString() ?? '',
    renewal_condition: document?.renewal_condition ?? '',
    renewal_assignee_id: document?.renewal_assignee_id ?? '',
    client_visible: document?.client_visible ?? true,
    restricted: document?.restricted ?? false,
    notes: document?.notes ?? '',
    status_override: document?.status_override ?? '',
  });
  const [file, setFile] = useState<File | null>(null);
  // Se o cadastro deu certo e só o anexo falhou, a nova tentativa anexa a este mesmo documento (não duplica).
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  const category = categories.data?.find((c) => c.id === f.category_id);
  const rule = rules.data?.find((r) => r.category_id === f.category_id);

  const grouped = useMemo(() => {
    const map = new Map<CategoryGroup, typeof categories.data>();
    for (const c of categories.data ?? []) {
      if (!c.active && c.id !== f.category_id) continue;
      if (writable.data && !writable.data.includes(c.category_group)) continue;
      map.set(c.category_group, [...(map.get(c.category_group) ?? []), c]);
    }
    return map;
  }, [categories.data, writable.data, f.category_id]);

  function onCategory(id: string) {
    const c = categories.data?.find((x) => x.id === id);
    const r = rules.data?.find((x) => x.category_id === id);
    setF((p) => ({
      ...p, category_id: id,
      title: !p.title || categories.data?.some((x) => x.name === p.title) ? c?.name ?? '' : p.title,
      issuer: p.issuer || c?.default_issuer || '',
      renewal_mode: r?.renewal_mode ?? 'sem_renovacao',
      renewal_condition: p.renewal_condition || r?.condition_description || '',
    }));
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        company_id: f.company_id,
        category_id: f.category_id,
        title: f.title.trim(),
        description: f.description || null,
        issuer: f.issuer || null,
        document_number: f.document_number || null,
        renewal_mode: f.renewal_mode as RenewalMode,
        lead_days: f.lead_days === '' ? null : Number(f.lead_days),
        alert_days: f.alert_days === '' ? null : Number(f.alert_days),
        renewal_condition: f.renewal_condition || null,
        renewal_assignee_id: f.renewal_assignee_id || null,
        client_visible: f.client_visible,
        restricted: f.restricted,
        notes: f.notes || null,
        status_override: f.status_override || null,
      };
      if (editing) {
        unwrap(await supabase.from('documents').update({
          ...payload, issue_date: f.issue_date || null, expiry_date: f.expiry_date || null,
        }).eq('id', document!.id));
        return document!.id;
      }
      let id = createdId;
      if (!id) {
        id = (unwrap(await supabase.from('documents').insert({
          ...payload, issue_date: f.issue_date || null, expiry_date: f.expiry_date || null,
        }).select('id').single()) as { id: string }).id;
        setCreatedId(id);
      }
      try {
        const path = await uploadDocumentFile(f.company_id, id, file!);
        await registerVersion({ documentId: id, storagePath: path, file: file!, issueDate: f.issue_date || null,
          expiryDate: f.expiry_date || null, documentNumber: f.document_number || null });
      } catch (e) {
        throw new Error(`O documento foi cadastrado, mas o arquivo não foi anexado: ${(e as Error).message} Corrija e clique em "Anexar arquivo" para tentar de novo.`);
      }
      return id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['document', id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onSaved?.(id);
      onClose();
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['documents'] }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.company_id) errs.company_id = 'Selecione a empresa.';
    if (!f.category_id) errs.category_id = 'Selecione a categoria.';
    if (f.title.trim().length < 2) errs.title = 'Informe o nome do documento.';
    if (!f.renewal_mode) errs.renewal_mode = 'A regra de renovação é obrigatória.';
    if (category?.requires_expiry && !f.expiry_date) errs.expiry_date = 'Esta categoria exige data de vencimento.';
    if (f.issue_date && f.expiry_date && f.expiry_date < f.issue_date) errs.expiry_date = 'Vencimento anterior à emissão.';
    if (f.renewal_mode === 'condicional' && !f.renewal_condition.trim()) errs.renewal_condition = 'Descreva a condição necessária.';
    for (const k of ['lead_days', 'alert_days'] as const) {
      if (f[k] !== '' && (!/^\d+$/.test(f[k]) || Number(f[k]) > 365)) errs[k] = 'Entre 0 e 365 dias.';
    }
    if (!editing) {
      if (!file) errs.file = 'Anexe o arquivo do documento.';
      else {
        const msg = validateFile(file, { allowZip: settings.data?.allowZip ?? false, maxMb: settings.data?.maxMb ?? 25, extensions: settings.data?.extensions });
        if (msg) errs.file = msg;
      }
    }
    setErrors(errs);
    if (Object.keys(errs).length === 0) save.mutate();
  }

  return (
    <Modal open={open} onClose={onClose} size="xl" title={editing ? 'Editar documento' : 'Novo documento'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="doc-form" type="submit" loading={save.isPending}>{editing ? 'Salvar alterações' : createdId ? 'Anexar arquivo' : 'Cadastrar documento'}</Button>
      </>}>
      <form id="doc-form" onSubmit={submit} className="space-y-5">
        {save.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{(save.error as Error).message}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {!companyId && !editing && (
            <Field label="Empresa" required error={errors.company_id} className="sm:col-span-2">
              <Select value={f.company_id} onChange={(e) => set('company_id', e.target.value)}>
                <option value="">Selecione…</option>
                {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Categoria" required error={errors.category_id}>
            <Select value={f.category_id} onChange={(e) => onCategory(e.target.value)}>
              <option value="">Selecione…</option>
              {[...grouped.entries()].map(([g, cats]) => (
                <optgroup key={g} label={GROUP_LABEL[g]}>
                  {cats!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Nome do documento" required error={errors.title}>
            <Input value={f.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Órgão emissor"><Input value={f.issuer} onChange={(e) => set('issuer', e.target.value)} /></Field>
          <Field label="Número do documento"><Input value={f.document_number} onChange={(e) => set('document_number', e.target.value)} /></Field>
          <Field label="Data de emissão"><Input type="date" value={f.issue_date} onChange={(e) => set('issue_date', e.target.value)} /></Field>
          <Field label="Data de vencimento" required={category?.requires_expiry} error={errors.expiry_date}
            hint={editing ? 'Ao anexar uma nova versão, a validade é atualizada automaticamente.' : undefined}>
            <Input type="date" value={f.expiry_date} onChange={(e) => set('expiry_date', e.target.value)} />
          </Field>
          <Field label="Descrição" className="sm:col-span-2"><Textarea rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        </div>

        <fieldset className="rounded-md border border-slate-200 p-4">
          <legend className="px-1 text-13 font-medium text-slate-500">Regra de renovação</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Modalidade" required error={errors.renewal_mode} className="sm:col-span-2"
              hint={f.renewal_mode ? MODE_HELP[f.renewal_mode] : 'Escolha a categoria para carregar a regra padrão.'}>
              <Select value={f.renewal_mode} onChange={(e) => set('renewal_mode', e.target.value)}>
                <option value="">Selecione…</option>
                {Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Antecedência para renovação (dias)" error={errors.lead_days} hint={`Em branco = padrão da categoria (${rule?.lead_days ?? 7} dias)`}>
              <Input inputMode="numeric" value={f.lead_days} onChange={(e) => set('lead_days', e.target.value)} placeholder={String(rule?.lead_days ?? 7)} />
            </Field>
            <Field label="Antecedência do alerta (dias)" error={errors.alert_days} hint={`Em branco = padrão da categoria (${rule?.alert_days ?? 30} dias)`}>
              <Input inputMode="numeric" value={f.alert_days} onChange={(e) => set('alert_days', e.target.value)} placeholder={String(rule?.alert_days ?? 30)} />
            </Field>
            {f.renewal_mode === 'condicional' && (
              <Field label="Condição necessária" required error={errors.renewal_condition} className="sm:col-span-2"
                hint="Ex.: pagamento da guia, regularização de débito, baixa de pendência, autorização do órgão.">
                <Textarea rows={2} value={f.renewal_condition} onChange={(e) => set('renewal_condition', e.target.value)} />
              </Field>
            )}
            <Field label="Responsável pela renovação">
              <Select value={f.renewal_assignee_id} onChange={(e) => set('renewal_assignee_id', e.target.value)}>
                <option value="">Padrão (regra da categoria ou responsável pela empresa)</option>
                {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </Select>
            </Field>
            {editing && (
              <Field label="Situação manual" hint="Use apenas para suspender ou dispensar a renovação.">
                <Select value={f.status_override} onChange={(e) => set('status_override', e.target.value)}>
                  <option value="">Automática (pela validade)</option>
                  <option value="suspenso">Suspenso</option>
                  <option value="dispensado">Dispensado de renovação</option>
                </Select>
              </Field>
            )}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Observações internas" hint="Não são exibidas ao cliente." className="sm:col-span-2">
            <Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={f.client_visible} onChange={(e) => set('client_visible', e.target.checked)} /> Disponível no portal do cliente
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={f.restricted} onChange={(e) => set('restricted', e.target.checked)} /> Documento restrito (somente equipe)
          </label>
        </div>

        {!editing && (
          <Field label="Arquivo" required error={errors.file}
            hint={`PDF, DOC/DOCX, XLS/XLSX, XML, JPG/PNG${settings.data?.allowZip ? ', ZIP' : ''} · até ${settings.data?.maxMb ?? 25} MB`}>
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        )}
      </form>
    </Modal>
  );
}

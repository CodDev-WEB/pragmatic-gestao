import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, Select, Textarea } from './ui';
import { supabase, unwrap } from '@/lib/supabase';
import { formatCnpj, isValidCnpj, onlyDigits } from '@/lib/format';
import { CONTRACT_LABEL, PORTES, REGIMES, UFS } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import type { Company, ContractStatus, Socio } from '@/lib/types';

type Form = Omit<Company, 'id' | 'created_at' | 'updated_at' | 'cnaes_secundarios'> & { cnaes_text: string };

const empty: Form = {
  razao_social: '', nome_fantasia: '', cnpj: '', inscricao_estadual: '', inscricao_municipal: '', natureza_juridica: '',
  porte: '', regime_tributario: '', cnae_principal: '', cnaes_text: '', cep: '', logradouro: '', numero: '', complemento: '',
  bairro: '', municipio: '', uf: '', telefone: '', whatsapp: '', email: '', responsavel_nome: '', responsavel_tecnico: '',
  socios: [], internal_owner_id: null, contract_status: 'ativo', service_start_date: null, internal_notes: '', is_demo: false,
};

export function CompanyFormModal({ open, onClose, company, onSaved }:
  { open: boolean; onClose: () => void; company?: Company | null; onSaved?: (id: string) => void }) {
  const qc = useQueryClient();
  const staff = useStaff();
  const [form, setForm] = useState<Form>(() => company
    ? { ...company, cnpj: formatCnpj(company.cnpj), cnaes_text: company.cnaes_secundarios.join(', ') }
    : empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const { cnaes_text, ...rest } = form;
      const payload = {
        ...rest,
        cnpj: onlyDigits(form.cnpj),
        uf: form.uf || null,
        cnaes_secundarios: cnaes_text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean),
        socios: form.socios.filter((s) => s.nome.trim()),
        service_start_date: form.service_start_date || null,
        internal_owner_id: form.internal_owner_id || null,
        email: form.email?.trim() || null,
      };
      // Campos vazios viram null para manter o banco limpo.
      for (const [k, v] of Object.entries(payload)) if (v === '') (payload as Record<string, unknown>)[k] = null;
      if (company) {
        unwrap(await supabase.from('companies').update(payload).eq('id', company.id));
        return company.id;
      }
      const row = unwrap(await supabase.from('companies').insert(payload).select('id').single()) as { id: string };
      return row.id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['companies'] });
      qc.invalidateQueries({ queryKey: ['company', id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      onSaved?.(id);
      onClose();
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (form.razao_social.trim().length < 2) errs.razao_social = 'Informe a razão social.';
    if (!isValidCnpj(form.cnpj)) errs.cnpj = 'CNPJ inválido (verifique os dígitos).';
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) errs.email = 'E-mail inválido.';
    if (form.cep && onlyDigits(form.cep).length !== 8) errs.cep = 'CEP deve ter 8 dígitos.';
    setErrors(errs);
    if (Object.keys(errs).length === 0) save.mutate();
  }

  async function lookupCep() {
    const cep = onlyDigits(form.cep);
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) return;
      setForm((f) => ({ ...f, logradouro: f.logradouro || j.logradouro, bairro: f.bairro || j.bairro, municipio: j.localidade, uf: j.uf }));
    } catch { /* consulta opcional: segue com preenchimento manual */ }
  }

  const updateSocio = (i: number, patch: Partial<Socio>) =>
    set('socios', form.socios.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  return (
    <Modal open={open} onClose={onClose} size="xl" title={company ? 'Editar empresa' : 'Nova empresa'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button form="company-form" type="submit" loading={save.isPending}>Salvar</Button>
      </>}>
      <form id="company-form" onSubmit={submit} className="space-y-6">
        {save.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{(save.error as Error).message}</p>}

        <Section title="Identificação">
          <Field label="Razão social" required error={errors.razao_social} className="sm:col-span-2">
            <Input value={form.razao_social} onChange={(e) => set('razao_social', e.target.value)} />
          </Field>
          <Field label="CNPJ" required error={errors.cnpj}>
            <Input value={form.cnpj} inputMode="numeric" onChange={(e) => set('cnpj', formatCnpj(e.target.value))} placeholder="00.000.000/0000-00" />
          </Field>
          <Field label="Nome fantasia"><Input value={form.nome_fantasia ?? ''} onChange={(e) => set('nome_fantasia', e.target.value)} /></Field>
          <Field label="Inscrição estadual"><Input value={form.inscricao_estadual ?? ''} onChange={(e) => set('inscricao_estadual', e.target.value)} /></Field>
          <Field label="Inscrição municipal"><Input value={form.inscricao_municipal ?? ''} onChange={(e) => set('inscricao_municipal', e.target.value)} /></Field>
          <Field label="Natureza jurídica"><Input value={form.natureza_juridica ?? ''} onChange={(e) => set('natureza_juridica', e.target.value)} placeholder="Ex.: 206-2 Sociedade Empresária Limitada" /></Field>
          <Field label="Porte">
            <Select value={form.porte ?? ''} onChange={(e) => set('porte', e.target.value)}>
              <option value="">—</option>{PORTES.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label="Regime tributário">
            <Select value={form.regime_tributario ?? ''} onChange={(e) => set('regime_tributario', e.target.value)}>
              <option value="">—</option>{REGIMES.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label="CNAE principal"><Input value={form.cnae_principal ?? ''} onChange={(e) => set('cnae_principal', e.target.value)} placeholder="0000-0/00 — descrição" /></Field>
          <Field label="CNAEs secundários" hint="Separe por vírgula" className="sm:col-span-2">
            <Input value={form.cnaes_text} onChange={(e) => set('cnaes_text', e.target.value)} />
          </Field>
        </Section>

        <Section title="Endereço">
          <Field label="CEP" error={errors.cep}><Input value={form.cep ?? ''} onChange={(e) => set('cep', e.target.value)} onBlur={lookupCep} inputMode="numeric" /></Field>
          <Field label="Logradouro" className="sm:col-span-2"><Input value={form.logradouro ?? ''} onChange={(e) => set('logradouro', e.target.value)} /></Field>
          <Field label="Número"><Input value={form.numero ?? ''} onChange={(e) => set('numero', e.target.value)} /></Field>
          <Field label="Complemento"><Input value={form.complemento ?? ''} onChange={(e) => set('complemento', e.target.value)} /></Field>
          <Field label="Bairro"><Input value={form.bairro ?? ''} onChange={(e) => set('bairro', e.target.value)} /></Field>
          <Field label="Município"><Input value={form.municipio ?? ''} onChange={(e) => set('municipio', e.target.value)} /></Field>
          <Field label="UF">
            <Select value={form.uf ?? ''} onChange={(e) => set('uf', e.target.value)}>
              <option value="">—</option>{UFS.map((u) => <option key={u}>{u}</option>)}
            </Select>
          </Field>
        </Section>

        <Section title="Contato e responsáveis">
          <Field label="Telefone"><Input value={form.telefone ?? ''} onChange={(e) => set('telefone', e.target.value)} inputMode="tel" /></Field>
          <Field label="WhatsApp"><Input value={form.whatsapp ?? ''} onChange={(e) => set('whatsapp', e.target.value)} inputMode="tel" placeholder="(00) 00000-0000" /></Field>
          <Field label="E-mail" error={errors.email}><Input type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Nome do responsável"><Input value={form.responsavel_nome ?? ''} onChange={(e) => set('responsavel_nome', e.target.value)} /></Field>
          <Field label="Responsável técnico (quando aplicável)"><Input value={form.responsavel_tecnico ?? ''} onChange={(e) => set('responsavel_tecnico', e.target.value)} /></Field>
        </Section>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sócios</h3>
            <Button type="button" variant="ghost" onClick={() => set('socios', [...form.socios, { nome: '' }])}><Plus className="h-4 w-4" /> Adicionar sócio</Button>
          </div>
          {form.socios.length === 0 && <p className="text-sm text-slate-500">Nenhum sócio informado.</p>}
          <div className="space-y-2">
            {form.socios.map((s, i) => (
              <div key={i} className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <Input placeholder="Nome" value={s.nome} onChange={(e) => updateSocio(i, { nome: e.target.value })} />
                <Input placeholder="CPF" value={s.cpf ?? ''} onChange={(e) => updateSocio(i, { cpf: e.target.value })} />
                <Input placeholder="Qualificação" value={s.qualificacao ?? ''} onChange={(e) => updateSocio(i, { qualificacao: e.target.value })} />
                <Input placeholder="Participação %" value={s.participacao ?? ''} onChange={(e) => updateSocio(i, { participacao: e.target.value })} />
                <Button type="button" variant="ghost" aria-label="Remover sócio" onClick={() => set('socios', form.socios.filter((_, idx) => idx !== i))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
        </div>

        <Section title="Gestão interna PRAGMATIC">
          <Field label="Funcionário responsável pelo atendimento">
            <Select value={form.internal_owner_id ?? ''} onChange={(e) => set('internal_owner_id', e.target.value || null)}>
              <option value="">—</option>
              {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
          </Field>
          <Field label="Situação do contrato">
            <Select value={form.contract_status} onChange={(e) => set('contract_status', e.target.value as ContractStatus)}>
              {Object.entries(CONTRACT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Início do atendimento"><Input type="date" value={form.service_start_date ?? ''} onChange={(e) => set('service_start_date', e.target.value)} /></Field>
          <Field label="Observações internas" hint="Nunca exibidas ao cliente." className="sm:col-span-3">
            <Textarea value={form.internal_notes ?? ''} onChange={(e) => set('internal_notes', e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-3">
            <input type="checkbox" checked={form.is_demo} onChange={(e) => set('is_demo', e.target.checked)} />
            Cadastro de demonstração (será identificado como tal em todas as telas)
          </label>
        </Section>
      </form>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}

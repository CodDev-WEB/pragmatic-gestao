import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, EmptyState, ErrorBox, Field, Input, Modal, Spinner, Textarea } from './ui';
import { formatDateTime, formatPhone, onlyDigits } from '@/lib/format';
import { useAuth } from '@/contexts/AuthContext';
import type { Contact } from '@/lib/types';

export function ContactsPanel({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Contact | 'new' | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['contacts', companyId],
    queryFn: async () => unwrap(await supabase.from('company_contacts').select('*').eq('company_id', companyId)
      .order('is_primary', { ascending: false }).order('name')) as Contact[],
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('company_contacts').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contacts', companyId] }),
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <>
      <div className="mb-3 flex justify-end"><Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Novo contato</Button></div>
      {remove.error && <ErrorBox error={remove.error} />}
      {!data?.length ? <EmptyState title="Nenhum contato cadastrado" description="Cadastre os contatos autorizados a receber documentos." /> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.map((c) => (
            <li key={c.id} className="rounded-md border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800">{c.name}</p>
                  <p className="text-xs text-slate-500">{c.role_title ?? '—'}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  {c.is_primary && <Badge tone="blue">Principal</Badge>}
                  {c.whatsapp_authorized && <Badge tone="green">Recebe documentos</Badge>}
                </div>
              </div>
              <dl className="mt-3 space-y-1 text-sm text-slate-600">
                {c.whatsapp && <p className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-emerald-600" />{formatPhone(c.whatsapp)}</p>}
                {c.phone && <p>Tel.: {formatPhone(c.phone)}</p>}
                {c.email && <p>{c.email}</p>}
                {c.notes && <p className="text-xs text-slate-500">{c.notes}</p>}
                {c.whatsapp_authorized && (
                  <p className="text-xs text-slate-500">
                    Consentimento: {c.whatsapp_consent_source ?? '—'}{c.whatsapp_consent_at && ` (${formatDateTime(c.whatsapp_consent_at)})`}
                  </p>
                )}
              </dl>
              <div className="mt-3 flex gap-1">
                <Button variant="ghost" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /> Editar</Button>
                <Button variant="ghost" onClick={() => { if (confirm(`Remover o contato ${c.name}?`)) remove.mutate(c.id); }}><Trash2 className="h-4 w-4" /> Remover</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <ContactModal companyId={companyId} contact={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ContactModal({ companyId, contact, onClose }: { companyId: string; contact: Contact | null; onClose: () => void }) {
  const qc = useQueryClient();
  const isClient = useAuth().profile?.role === 'cliente';
  const [consentSource, setConsentSource] = useState('');
  const [f, setF] = useState({
    name: contact?.name ?? '', role_title: contact?.role_title ?? '', phone: contact?.phone ?? '', whatsapp: contact?.whatsapp ?? '',
    email: contact?.email ?? '', is_primary: contact?.is_primary ?? false, whatsapp_authorized: contact?.whatsapp_authorized ?? false, notes: contact?.notes ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      if (f.is_primary) {
        unwrap(await supabase.from('company_contacts').update({ is_primary: false }).eq('company_id', companyId).neq('id', contact?.id ?? '00000000-0000-0000-0000-000000000000'));
      }
      const payload = { ...f, whatsapp_consent_source: needsConsent ? consentSource.trim() : undefined, company_id: companyId, role_title: f.role_title || null, phone: f.phone || null, whatsapp: f.whatsapp || null, email: f.email || null, notes: f.notes || null };
      if (contact) unwrap(await supabase.from('company_contacts').update(payload).eq('id', contact.id));
      else unwrap(await supabase.from('company_contacts').insert(payload));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['contacts', companyId] }); onClose(); },
  });
  const digits = (v: string | null | undefined) => { const d = onlyDigits(v); return d.startsWith('55') && d.length > 11 ? d.slice(2) : d; };
  // Novo consentimento quando autoriza agora ou troca o número autorizado (o banco aplica a mesma regra).
  const needsConsent = !isClient && f.whatsapp_authorized
    && (!contact?.whatsapp_authorized || digits(contact.whatsapp) !== digits(f.whatsapp));
  function submit(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) return setErr('Informe o nome.');
    if (f.whatsapp && ![10, 11, 12, 13].includes(onlyDigits(f.whatsapp).length)) return setErr('WhatsApp inválido: informe DDD + número.');
    if (f.whatsapp_authorized && !f.whatsapp) return setErr('Para autorizar envio, informe o WhatsApp.');
    if (needsConsent && consentSource.trim().length < 5) return setErr('Informe a origem do consentimento (quem autorizou, como e quando).');
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return setErr('E-mail inválido.');
    setErr(null); save.mutate();
  }
  return (
    <Modal open onClose={onClose} title={contact ? 'Editar contato' : 'Novo contato'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button form="contact-form" type="submit" loading={save.isPending}>Salvar</Button></>}>
      <form id="contact-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {(err || save.error) && <p className="text-sm text-red-600 sm:col-span-2">{err ?? (save.error as Error).message}</p>}
        <Field label="Nome" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Cargo / função"><Input value={f.role_title} onChange={(e) => setF({ ...f, role_title: e.target.value })} /></Field>
        <Field label="WhatsApp"><Input value={f.whatsapp} inputMode="tel" onChange={(e) => setF({ ...f, whatsapp: e.target.value })} placeholder="(00) 00000-0000" /></Field>
        <Field label="Telefone"><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="E-mail" className="sm:col-span-2"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Observações" className="sm:col-span-2"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_primary} onChange={(e) => setF({ ...f, is_primary: e.target.checked })} /> Contato principal</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.whatsapp_authorized} onChange={(e) => setF({ ...f, whatsapp_authorized: e.target.checked })} /> Autorizado a receber documentos (inclusive por WhatsApp)</label>
        {needsConsent && (
          <Field label="Origem do consentimento" required className="sm:col-span-2" hint="LGPD: registre quem autorizou, como e quando. Fica gravado com data e seu nome e não pode ser alterado depois.">
            <Input value={consentSource} onChange={(e) => setConsentSource(e.target.value)} placeholder='Ex.: "E-mail do sócio Carlos de 10/12/2026"' />
          </Field>
        )}
        {isClient && f.whatsapp_authorized && !contact?.whatsapp_authorized && (
          <p className="text-xs text-slate-500 sm:col-span-2">Ao salvar, você declara que esta pessoa autorizou receber documentos da PRAGMATIC por WhatsApp. A autorização fica registrada com data e seu nome.</p>
        )}
      </form>
    </Modal>
  );
}

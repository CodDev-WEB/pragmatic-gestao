import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Info, MessageCircle, XCircle } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, ErrorBox, Field, Modal, Select, Spinner, Textarea } from './ui';
import { formatDate, formatPhone } from '@/lib/format';
import type { Contact, DocumentView, PreparedWhatsApp, TemplatePurpose, WhatsAppTemplate } from '@/lib/types';

export interface WhatsAppContext {
  companyId: string;
  companyName: string;
  documentId?: string | null;
  request?: { id: string; protocol: string; label: string } | null;
  purpose?: TemplatePurpose;
}

export function waUrl(phone: string, body: string) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(body)}`;
}

/** Substitui as variáveis do modelo. {link} fica para o servidor gerar. */
function render(body: string, vars: Record<string, string>, withLink: boolean) {
  let out = body;
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(v);
  if (!withLink) {
    out = out.split('\n').filter((l) => !l.includes('{link}') && !/link expira/i.test(l)).join('\n').replace(/\n{3,}/g, '\n\n');
  }
  return out.trim();
}

export function WhatsAppSendModal({ ctx, onClose }: { ctx: WhatsAppContext; onClose: () => void }) {
  const qc = useQueryClient();
  const contacts = useQuery({
    queryKey: ['contacts', ctx.companyId],
    queryFn: async () => unwrap(await supabase.from('company_contacts').select('*').eq('company_id', ctx.companyId)
      .order('is_primary', { ascending: false }).order('name')) as Contact[],
  });
  const templates = useQuery({
    queryKey: ['whatsapp-templates'],
    queryFn: async () => unwrap(await supabase.from('whatsapp_templates').select('*').eq('active', true).order('name')) as WhatsAppTemplate[],
  });
  const docId = ctx.documentId ?? null;
  const doc = useQuery({
    queryKey: ['document', docId],
    enabled: !!docId,
    queryFn: async () => unwrap(await supabase.from('v_documents').select('*').eq('id', docId!).maybeSingle()) as DocumentView | null,
  });

  const allowed = (contacts.data ?? []).filter((c) => c.whatsapp_authorized && c.whatsapp_consent_at && c.whatsapp);
  const blocked = (contacts.data ?? []).filter((c) => c.whatsapp && !(c.whatsapp_authorized && c.whatsapp_consent_at));
  const d = doc.data;
  const canLink = !!d && !!d.current_version_id && !d.restricted && !d.archived_at;
  const purpose: TemplatePurpose = ctx.purpose ?? (ctx.request ? 'solicitacao' : docId ? 'documento' : 'livre');

  const [contactId, setContactId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [withLink, setWithLink] = useState(false);
  const [body, setBody] = useState('');
  const [touched, setTouched] = useState(false);
  const [prepared, setPrepared] = useState<PreparedWhatsApp | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => { if (!contactId && allowed[0]) setContactId(allowed[0].id); }, [allowed, contactId]);
  useEffect(() => {
    if (templateId || !templates.data?.length) return;
    setTemplateId((templates.data.find((t) => t.purpose === purpose) ?? templates.data[0]).id);
  }, [templates.data, templateId, purpose]);
  useEffect(() => { setWithLink(canLink && purpose !== 'vencimento'); }, [canLink, purpose]);

  const contact = allowed.find((c) => c.id === contactId);
  const template = templates.data?.find((t) => t.id === templateId);
  const vars = useMemo(() => ({
    contato: contact?.name.split(' ')[0] ?? '',
    empresa: ctx.companyName,
    documento: d?.title ?? ctx.request?.label ?? '',
    validade: d?.expiry_date ? formatDate(d.expiry_date) : 'sem data de validade',
    protocolo: ctx.request?.protocol ?? '',
  }), [contact, ctx, d]);

  // Recalcula o texto ao trocar contato, modelo ou link, enquanto o usuário não editou à mão.
  useEffect(() => {
    if (!touched && template) setBody(render(template.body, vars, withLink));
  }, [template, vars, withLink, touched]);

  const prepare = useMutation({
    mutationFn: async () => {
      // A janela é aberta no clique (antes da chamada) para o navegador não bloquear.
      const win = window.open('about:blank', '_blank');
      try {
        const res = unwrap(await supabase.rpc('prepare_whatsapp_message', {
          p_contact_id: contactId, p_body: body, p_template_id: templateId || null,
          p_document_id: docId, p_request_id: ctx.request?.id ?? null,
          p_include_link: withLink, p_app_url: window.location.origin,
        })) as PreparedWhatsApp;
        if (win) { win.opener = null; win.location.href = waUrl(res.phone, res.body); } else setPopupBlocked(true);
        return res;
      } catch (e) { win?.close(); throw e; }
    },
    onSuccess: (res) => { setPrepared(res); qc.invalidateQueries({ queryKey: ['whatsapp'] }); },
  });

  const confirm = useMutation({
    mutationFn: async (sent: boolean) => unwrap(await supabase.rpc('confirm_whatsapp_message', {
      p_id: prepared!.message_id, p_sent: sent, p_reason: sent ? null : reason || null,
    })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['whatsapp'] }); qc.invalidateQueries({ queryKey: ['request'] }); onClose(); },
  });

  const loading = contacts.isLoading || templates.isLoading || (!!docId && doc.isLoading);
  const linkMissing = withLink && !body.includes('{link}');

  if (prepared) {
    return (
      <Modal open onClose={onClose} title="Você enviou a mensagem?"
        footer={discarding
          ? <><Button variant="secondary" onClick={() => setDiscarding(false)}>Voltar</Button>
              <Button variant="danger" loading={confirm.isPending} onClick={() => confirm.mutate(false)}>Registrar como não enviada</Button></>
          : <><Button variant="ghost" onClick={onClose}>Decidir depois</Button>
              <Button variant="secondary" onClick={() => setDiscarding(true)}><XCircle className="h-4 w-4" /> Não enviei</Button>
              <Button loading={confirm.isPending} onClick={() => confirm.mutate(true)}><CheckCircle2 className="h-4 w-4" /> Sim, enviei</Button></>}>
        <div className="space-y-3 text-sm text-slate-700">
          {confirm.error && <ErrorBox error={confirm.error} />}
          <p>
            {popupBlocked ? 'O navegador bloqueou a nova janela. ' : 'O WhatsApp foi aberto em outra aba com o texto pronto. '}
            Envie a mensagem por lá para <strong>{contact?.name}</strong> ({formatPhone(prepared.phone)}).
          </p>
          <a href={waUrl(prepared.phone, prepared.body)} target="_blank" rel="noopener noreferrer"
             className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
            <ExternalLink className="h-4 w-4" /> Abrir o WhatsApp {popupBlocked ? '' : 'de novo'}
          </a>
          <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
            O sistema <strong>não sabe</strong> se a mensagem foi enviada. Responda abaixo com sinceridade: a resposta fica registrada
            com seu nome. Se escolher "Decidir depois", a mensagem fica como <em>preparada</em> na Central de WhatsApp.
          </p>
          {prepared.expires_at && <p className="text-xs text-slate-500">O link do documento vale até {new Date(prepared.expires_at).toLocaleString('pt-BR')}. Se você marcar "Não enviei", ele é cancelado.</p>}
          {discarding && <Field label="Motivo (opcional)"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: número errado, cliente pediu por e-mail" /></Field>}
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Enviar por WhatsApp" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button loading={prepare.isPending} disabled={!contact || !body.trim() || linkMissing} onClick={() => prepare.mutate()}>
          <MessageCircle className="h-4 w-4" /> Abrir WhatsApp Web
        </Button></>}>
      {loading ? <Spinner /> : (
        <div className="space-y-4">
          <p className="flex gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            O sistema não envia a mensagem: ele abre o WhatsApp Web com o texto pronto. Você envia por lá e depois confirma aqui.
          </p>
          {(prepare.error || contacts.error || templates.error) && <ErrorBox error={prepare.error ?? contacts.error ?? templates.error} />}
          {!allowed.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-medium">Nenhum contato desta empresa tem consentimento para receber WhatsApp.</p>
              <p className="mt-1">Cadastre ou edite um contato, marque "Autorizado a receber documentos" e informe a origem do consentimento.</p>
              <Link className="mt-2 inline-block font-medium underline" to={`/empresas/${ctx.companyId}?aba=contatos`} onClick={onClose}>Ir para os contatos da empresa</Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contato" required hint={blocked.length ? `${blocked.length} contato(s) sem consentimento não aparecem.` : undefined}>
                  <Select value={contactId} onChange={(e) => setContactId(e.target.value)}>
                    {allowed.map((c) => <option key={c.id} value={c.id}>{c.name} — {formatPhone(c.whatsapp)}</option>)}
                  </Select>
                </Field>
                <Field label="Modelo">
                  <Select value={templateId} onChange={(e) => { setTemplateId(e.target.value); setTouched(false); }}>
                    {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                </Field>
              </div>
              {docId && (
                <label className={`flex items-start gap-2 text-sm ${canLink ? 'text-slate-700' : 'text-slate-400'}`}>
                  <input type="checkbox" className="mt-1" disabled={!canLink} checked={withLink}
                    onChange={(e) => { setWithLink(e.target.checked); setTouched(false); }} />
                  <span>
                    Incluir link para baixar <strong>{d?.title}</strong>{d?.current_file_name ? ` (${d.current_file_name})` : ''}
                    <span className="block text-xs text-slate-500">
                      {canLink ? 'Link próprio, válido por 24 horas, cancelável e com cada acesso registrado.'
                        : d?.restricted ? 'Documento restrito: não pode ser enviado por link.'
                        : 'O documento ainda não tem arquivo anexado.'}
                    </span>
                  </span>
                </label>
              )}
              <Field label="Mensagem" required hint={withLink ? 'O texto {link} será trocado pelo endereço do documento.' : undefined}
                error={linkMissing ? 'Inclua {link} no texto ou desmarque a opção de link.' : undefined}>
                <Textarea rows={9} value={body} maxLength={3800} onChange={(e) => { setBody(e.target.value); setTouched(true); }} />
              </Field>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

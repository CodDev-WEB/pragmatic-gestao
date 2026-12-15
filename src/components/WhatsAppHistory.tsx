import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Link2Off, XCircle } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, EmptyState, ErrorBox, Field, Modal, Spinner, Textarea } from './ui';
import { formatDateTime, formatPhone } from '@/lib/format';
import { WHATSAPP_STATUS } from '@/lib/labels';
import { waUrl } from './WhatsAppSendModal';
import type { WhatsAppMessageView, WhatsAppStatus } from '@/lib/types';

export interface WhatsAppFilter { companyId?: string; documentId?: string; requestId?: string; status?: WhatsAppStatus | ''; search?: string }

export function useWhatsAppMessages(f: WhatsAppFilter, limit = 200) {
  return useQuery({
    queryKey: ['whatsapp', f, limit],
    queryFn: async () => {
      let q = supabase.from('v_whatsapp_messages').select('*').order('prepared_at', { ascending: false }).limit(limit);
      if (f.companyId) q = q.eq('company_id', f.companyId);
      if (f.documentId) q = q.eq('document_id', f.documentId);
      if (f.requestId) q = q.eq('request_id', f.requestId);
      if (f.status) q = q.eq('status', f.status);
      if (f.search?.trim()) {
        const s = f.search.trim().replace(/[%,()]/g, ' ');
        q = q.or(`razao_social.ilike.%${s}%,recipient_name.ilike.%${s}%,document_title.ilike.%${s}%,request_protocol.ilike.%${s}%`);
      }
      return unwrap(await q) as WhatsAppMessageView[];
    },
  });
}

function linkState(m: WhatsAppMessageView): { label: string; tone: 'green' | 'slate' | 'red'; active: boolean } | null {
  if (!m.link_id) return null;
  if (m.link_revoked_at) return { label: 'Link cancelado', tone: 'slate', active: false };
  if (m.link_expires_at && new Date(m.link_expires_at) <= new Date()) return { label: 'Link expirado', tone: 'slate', active: false };
  return { label: `Link ativo até ${formatDateTime(m.link_expires_at)}`, tone: 'green', active: true };
}

export function WhatsAppHistory({ filter, showCompany = true, emptyHint }: { filter: WhatsAppFilter; showCompany?: boolean; emptyHint?: string }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useWhatsAppMessages(filter);
  const [discard, setDiscard] = useState<WhatsAppMessageView | null>(null);
  const [reason, setReason] = useState('');

  const confirm = useMutation({
    mutationFn: async ({ id, sent, why }: { id: string; sent: boolean; why?: string }) =>
      unwrap(await supabase.rpc('confirm_whatsapp_message', { p_id: id, p_sent: sent, p_reason: why ?? null })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['whatsapp'] }); setDiscard(null); setReason(''); },
  });
  const revoke = useMutation({
    mutationFn: async (linkId: string) => unwrap(await supabase.rpc('revoke_share_link', { p_id: linkId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['whatsapp'] }),
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!data?.length) return <EmptyState title="Nenhuma mensagem registrada" description={emptyHint ?? 'As mensagens preparadas para o WhatsApp aparecem aqui.'} />;

  return (
    <>
      {(confirm.error || revoke.error) && <ErrorBox error={confirm.error ?? revoke.error} />}
      <ul className="divide-y divide-slate-100">
        {data.map((m) => {
          const st = WHATSAPP_STATUS[m.status];
          const link = linkState(m);
          return (
            <li key={m.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800">
                    {m.recipient_name} <span className="font-normal text-slate-500">· {formatPhone(m.phone)}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {showCompany && <><Link className="hover:underline" to={`/empresas/${m.company_id}`}>{m.razao_social}</Link> · </>}
                    {m.document_title && <><Link className="hover:underline" to={`/documentos/${m.document_id}`}>{m.document_title}</Link> · </>}
                    {m.request_protocol && <><Link className="font-mono hover:underline" to={`/solicitacoes/${m.request_id}`}>{m.request_protocol}</Link> · </>}
                    preparada por {m.prepared_by_name ?? '—'} em {formatDateTime(m.prepared_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1"><span title={st.help}><Badge tone={st.tone}>{st.label}</Badge></span>
                  {link && <Badge tone={link.tone}>{link.label}</Badge>}</div>
              </div>
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-emerald-50/60 p-3 text-sm text-slate-700">{m.body}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                {m.status === 'confirmada_pelo_usuario' && <span>Envio declarado por {m.confirmed_by_name ?? '—'} em {formatDateTime(m.confirmed_at)}</span>}
                {m.status === 'descartada' && <span>Descartada por {m.discarded_by_name ?? '—'} em {formatDateTime(m.discarded_at)}{m.discard_reason ? ` — ${m.discard_reason}` : ''}</span>}
                {link && <span>{m.link_access_count ?? 0} acesso(s) ao link{m.link_last_access_at ? `, último em ${formatDateTime(m.link_last_access_at)}` : ''}</span>}
              </div>
              {(m.status === 'preparada' || link?.active) && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.status === 'preparada' && <>
                    <Button variant="ghost" loading={confirm.isPending && confirm.variables?.id === m.id && confirm.variables.sent}
                      onClick={() => confirm.mutate({ id: m.id, sent: true })}><CheckCircle2 className="h-4 w-4" /> Eu enviei</Button>
                    <Button variant="ghost" onClick={() => setDiscard(m)}><XCircle className="h-4 w-4" /> Não foi enviada</Button>
                    {!m.link_id && <a href={waUrl(m.phone, m.body)} target="_blank" rel="noopener noreferrer">
                      <Button variant="ghost"><ExternalLink className="h-4 w-4" /> Abrir de novo</Button></a>}
                  </>}
                  {link?.active && <Button variant="ghost" loading={revoke.isPending && revoke.variables === m.link_id}
                    onClick={() => { if (confirm_(`Cancelar o link enviado para ${m.recipient_name}? Ele deixa de funcionar imediatamente.`)) revoke.mutate(m.link_id!); }}>
                    <Link2Off className="h-4 w-4" /> Cancelar link</Button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {discard && (
        <Modal open onClose={() => setDiscard(null)} title="Registrar como não enviada"
          footer={<><Button variant="secondary" onClick={() => setDiscard(null)}>Voltar</Button>
            <Button variant="danger" loading={confirm.isPending} onClick={() => confirm.mutate({ id: discard.id, sent: false, why: reason })}>Registrar</Button></>}>
          <p className="mb-3 text-sm text-slate-600">A mensagem para {discard.recipient_name} ficará como descartada{discard.link_id ? ' e o link do documento será cancelado' : ''}.</p>
          <Field label="Motivo (opcional)"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </Modal>
      )}
    </>
  );
}

const confirm_ = (msg: string) => window.confirm(msg);

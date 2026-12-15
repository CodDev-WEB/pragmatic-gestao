import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, Field, Input, Modal, PageHeader, Select, StatCard, StatGroup } from '@/components/ui';
import { WhatsAppHistory, useWhatsAppMessages } from '@/components/WhatsAppHistory';
import { WhatsAppSendModal, type WhatsAppContext } from '@/components/WhatsAppSendModal';
import { WHATSAPP_STATUS } from '@/lib/labels';
import { formatCnpj } from '@/lib/format';
import type { WhatsAppStatus } from '@/lib/types';

export default function WhatsAppPage() {
  const [status, setStatus] = useState<WhatsAppStatus | ''>('');
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState(false);
  const [ctx, setCtx] = useState<WhatsAppContext | null>(null);
  const pending = useWhatsAppMessages({ status: 'preparada' }, 500);
  const confirmed = useWhatsAppMessages({ status: 'confirmada_pelo_usuario' }, 500);

  return (
    <>
      <PageHeader title="Central de WhatsApp"
        subtitle="Envio manual pelo WhatsApp Web. O sistema registra o que foi preparado e o que a equipe declarou ter enviado; ele não confirma entrega nem leitura."
        actions={<Button className="whitespace-nowrap" onClick={() => setPicking(true)}><MessageCircle className="h-4 w-4" aria-hidden /> Nova mensagem</Button>} />

      <StatGroup className="mb-6">
        <StatCard label="Preparadas, sem confirmação de envio" value={pending.data?.length ?? '—'} tone={pending.data?.length ? 'amber' : 'slate'}
          hint="Abra cada uma e diga se foi enviada" onClick={() => setStatus('preparada')} />
        <StatCard label="Envios confirmados pela equipe" value={confirmed.data?.length ?? '—'}
          hint="Declarados por quem enviou" onClick={() => setStatus('confirmada_pelo_usuario')} />
      </StatGroup>

      <Card>
        <div className="mb-2 grid gap-3 sm:grid-cols-[1fr_260px]">
          <Input placeholder="Buscar por empresa, contato, documento ou protocolo" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select value={status} onChange={(e) => setStatus(e.target.value as WhatsAppStatus | '')} aria-label="Situação">
            <option value="">Todas as situações</option>
            {(Object.keys(WHATSAPP_STATUS) as WhatsAppStatus[]).map((s) => <option key={s} value={s}>{WHATSAPP_STATUS[s].label}</option>)}
          </Select>
        </div>
        <WhatsAppHistory filter={{ status, search }} />
      </Card>

      {picking && <CompanyPicker onClose={() => setPicking(false)} onPick={(c) => { setPicking(false); setCtx(c); }} />}
      {ctx && <WhatsAppSendModal ctx={ctx} onClose={() => setCtx(null)} />}
    </>
  );
}

function CompanyPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: WhatsAppContext) => void }) {
  const [id, setId] = useState('');
  const companies = useQuery({
    queryKey: ['companies-min'],
    queryFn: async () => unwrap(await supabase.from('companies').select('id, razao_social, cnpj').order('razao_social')) as
      { id: string; razao_social: string; cnpj: string }[],
  });
  const chosen = companies.data?.find((c) => c.id === id);
  return (
    <Modal open onClose={onClose} title="Nova mensagem"
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button disabled={!chosen} onClick={() => chosen && onPick({ companyId: chosen.id, companyName: chosen.razao_social, purpose: 'livre' })}>Continuar</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Para enviar um documento, prefira o botão "Enviar por WhatsApp" na página do documento: assim a mensagem já leva o link.</p>
      <Field label="Empresa" required>
        <Select value={id} onChange={(e) => setId(e.target.value)} disabled={companies.isLoading}>
          <option value="">Selecione…</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.razao_social} — {formatCnpj(c.cnpj)}</option>)}
        </Select>
      </Field>
    </Modal>
  );
}

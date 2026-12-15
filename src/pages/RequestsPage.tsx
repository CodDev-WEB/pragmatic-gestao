import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, Plus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, PageHeader, Pagination, Select, Spinner } from '@/components/ui';
import { PriorityBadge, RequestStatusBadge } from '@/components/StatusBadge';
import { NewRequestModal } from '@/components/NewRequestModal';
import { formatDateTime } from '@/lib/format';
import { OPEN_REQUEST_STATUSES, REQUEST_STATUS } from '@/lib/labels';
import { useStaff } from '@/lib/queries';
import { useAuth } from '@/contexts/AuthContext';
import type { RequestView } from '@/lib/types';

const PAGE = 25;

export function RequestsTable({ rows, showCompany = true }: { rows: RequestView[]; showCompany?: boolean }) {
  const navigate = useNavigate();
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr><th className="px-5 py-2.5">Protocolo</th><th className="px-3 py-2.5">Documento</th>{showCompany && <th className="px-3 py-2.5">Empresa</th>}<th className="px-3 py-2.5">Aberta em</th><th className="px-3 py-2.5">Responsável</th><th className="px-5 py-2.5">Situação</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} onClick={() => navigate(`/solicitacoes/${r.id}`)} className="cursor-pointer hover:bg-slate-50">
              <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-700">{r.protocol}</td>
              <td className="px-3 py-3">
                <p className="font-medium text-slate-800">{r.document_label}</p>
                <p className="text-xs text-slate-500">{r.channel === 'portal' ? `Portal · ${r.requester_name ?? 'cliente'}` : `Registrada pela equipe · ${r.requester_name ?? ''}`}</p>
              </td>
              {showCompany && <td className="px-3 py-3 text-slate-600">{r.razao_social}</td>}
              <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDateTime(r.created_at)}</td>
              <td className="px-3 py-3 text-slate-600">{r.assignee_name ?? <Badge tone="amber">Sem responsável</Badge>}</td>
              <td className="px-5 py-3"><div className="flex flex-wrap gap-1"><RequestStatusBadge status={r.status} />{r.priority !== 'media' && <PriorityBadge priority={r.priority} />}</div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RequestsPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const staff = useStaff();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? 'abertas';
  const assignee = params.get('resp') ?? '';
  const channel = params.get('canal') ?? '';
  const page = Number(params.get('p') ?? 1);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!('p' in patch)) next.delete('p');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['requests', { q, status, assignee, channel, page }],
    queryFn: async () => {
      let query = supabase.from('v_requests').select('*', { count: 'exact' });
      if (status === 'abertas') query = query.in('status', OPEN_REQUEST_STATUSES);
      else if (status) query = query.eq('status', status);
      if (assignee === 'me') query = query.eq('assignee_id', profile!.id);
      else if (assignee === 'none') query = query.is('assignee_id', null);
      else if (assignee) query = query.eq('assignee_id', assignee);
      if (channel) query = query.eq('channel', channel);
      const term = q.trim().replace(/[,()%]/g, ' ');
      if (term) query = query.or(`protocol.ilike.%${term}%,razao_social.ilike.%${term}%,document_label.ilike.%${term}%,requester_name.ilike.%${term}%`);
      const res = await query.order('created_at', { ascending: status !== 'abertas' ? false : true }).range((page - 1) * PAGE, page * PAGE - 1);
      return { rows: unwrap(res) as RequestView[], total: res.count ?? 0 };
    },
  });

  return (
    <>
      <PageHeader title="Central de solicitações" subtitle="Pedidos de documentos feitos pelos clientes no portal ou registrados pela equipe"
        actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Registrar solicitação</Button>} />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input className="lg:col-span-2" placeholder="Protocolo, empresa, documento ou solicitante" value={q} onChange={(e) => update({ q: e.target.value })} />
          <Select value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="abertas">Em aberto</option>
            <option value="">Todas</option>
            {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={assignee} onChange={(e) => update({ resp: e.target.value })}>
            <option value="">Todos os responsáveis</option>
            <option value="me">Minhas</option>
            <option value="none">Sem responsável</option>
            {staff.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
          <Select value={channel} onChange={(e) => update({ canal: e.target.value })}>
            <option value="">Todos os canais</option><option value="portal">Portal do cliente</option><option value="equipe">Registradas pela equipe</option>
          </Select>
        </div>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} onRetry={refetch} /> : data!.rows.length === 0 ? (
          <EmptyState icon={<Inbox className="h-10 w-10" />} title="Nenhuma solicitação encontrada" />
        ) : (
          <>
            <RequestsTable rows={data!.rows} />
            <Pagination page={page} pageSize={PAGE} total={data!.total} onChange={(p) => update({ p: String(p) })} />
          </>
        )}
      </Card>
      {creating && <NewRequestModal mode="staff" onClose={() => setCreating(false)} onCreated={(id) => navigate(`/solicitacoes/${id}`)} />}
    </>
  );
}

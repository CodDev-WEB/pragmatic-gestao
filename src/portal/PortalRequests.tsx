import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, Inbox } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBox, Select, Spinner } from '@/components/ui';
import { RequestStatusBadge } from '@/components/StatusBadge';
import { NewRequestModal } from '@/components/NewRequestModal';
import { CLOSED_REQUEST_STATUSES } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { usePortal } from './PortalContext';
import { usePortalRequests, useRequestTypes } from './hooks';

export default function PortalRequests() {
  const { company } = usePortal();
  const navigate = useNavigate();
  const requests = usePortalRequests(company!.id);
  const types = useRequestTypes();
  const [filter, setFilter] = useState<'abertas' | 'encerradas' | ''>('');
  const [creating, setCreating] = useState(false);

  if (requests.isLoading) return <Spinner />;
  if (requests.error) return <ErrorBox error={requests.error} />;
  const rows = (requests.data ?? []).filter((r) => !filter || (filter === 'abertas') !== CLOSED_REQUEST_STATUSES.includes(r.status));
  const name = (id: string | null, other: string | null) => types.data?.find((t) => t.id === id)?.name ?? other ?? 'Documento';

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Minhas solicitações</h1>
          <p className="text-sm text-slate-500">Acompanhe cada pedido pelo número de protocolo.</p>
        </div>
        <div className="flex gap-2">
          <Select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filtrar">
            <option value="">Todas</option><option value="abertas">Em andamento</option><option value="encerradas">Encerradas</option>
          </Select>
          <Button onClick={() => setCreating(true)}><FilePlus2 className="h-4 w-4" /> Solicitar documento</Button>
        </div>
      </div>
      <Card>
        {rows.length === 0 ? <EmptyState icon={<Inbox className="h-10 w-10" />} title="Nenhuma solicitação" /> : (
          <ul className="-my-3 divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id}>
                <Link to={`/solicitacoes/${r.id}`} className="flex flex-col gap-1 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="block font-medium text-slate-800">{name(r.category_id, r.other_description)}</span>
                    <span className="text-xs text-slate-500"><span className="font-mono">{r.protocol}</span> · aberta em {formatDateTime(r.created_at)}</span>
                  </span>
                  <RequestStatusBadge status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {creating && <NewRequestModal mode="client" companyId={company!.id} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/solicitacoes/${id}`)} />}
    </>
  );
}

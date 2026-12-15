import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, FilePlus2 } from 'lucide-react';
import { useState } from 'react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, EmptyState, ErrorBox, Spinner, StatCard, StatGroup } from '@/components/ui';
import { ClientDocStatusBadge, RequestStatusBadge } from '@/components/StatusBadge';
import { NewRequestModal } from '@/components/NewRequestModal';
import { CONTRACT_LABEL, OPEN_REQUEST_STATUSES } from '@/lib/labels';
import { daysLabel, formatDate, formatDateTime, todayISO } from '@/lib/format';
import { usePortal } from './PortalContext';
import { usePortalDocuments, usePortalRequests, useRequestTypes } from './hooks';
import { openVersion } from '@/lib/files';

export default function PortalHome() {
  const { company } = usePortal();
  const navigate = useNavigate();
  const docs = usePortalDocuments(company!.id);
  const requests = usePortalRequests(company!.id);
  const types = useRequestTypes();
  const [creating, setCreating] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const notifications = useQuery({
    queryKey: ['notifications-portal', company!.id],
    queryFn: async () => unwrap(await supabase.from('notifications').select('id, title, body, link, created_at')
      .eq('company_id', company!.id).order('created_at', { ascending: false }).limit(5)) as { id: string; title: string; body: string | null; link: string | null; created_at: string }[],
  });

  if (docs.isLoading || requests.isLoading) return <Spinner />;
  if (docs.error) return <ErrorBox error={docs.error} />;
  const all = docs.data ?? [];
  const today = todayISO();
  const valid = all.filter((d) => !d.expiry_date || d.expiry_date >= today);
  const expiring = all.filter((d) => d.expiry_date && d.expiry_date >= today && ['proximo_vencimento', 'renovacao_programada'].includes(d.status));
  const open = (requests.data ?? []).filter((r) => OPEN_REQUEST_STATUSES.includes(r.status));
  const recent = [...all].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5);
  const typeName = (id: string | null, other: string | null) => types.data?.find((t) => t.id === id)?.name ?? other ?? 'Documento';

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-brand-900">Situação documental</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">Contrato: <Badge tone={company!.contract_status === 'ativo' ? 'green' : 'slate'}>{CONTRACT_LABEL[company!.contract_status]}</Badge></p>
        </div>
        <Button onClick={() => setCreating(true)}><FilePlus2 className="h-4 w-4" aria-hidden /> Solicitar documento</Button>
      </div>

      <StatGroup title="Resumo">
        <StatCard label="Documentos disponíveis" value={all.length} onClick={() => navigate('/documentos')} />
        <StatCard label="Dentro da validade" value={valid.length} />
        <StatCard label="Vencem em breve" value={expiring.length} tone={expiring.length ? 'amber' : 'slate'} hint={expiring.length ? 'Renovação a cargo da PRAGMATIC' : undefined} />
        <StatCard label="Solicitações em andamento" value={open.length} onClick={() => navigate('/solicitacoes')} />
      </StatGroup>
      {fileError && <div className="mt-4"><ErrorBox error={fileError} /></div>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Card title="Últimas atualizações" actions={<Link to="/documentos" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline sm:min-h-0">Ver biblioteca</Link>}>
          {recent.length === 0 ? <EmptyState title="Nenhum documento disponível ainda" description="Os arquivos que a equipe publicar para a sua empresa ficam listados aqui." /> : (
            <ul className="-my-2 divide-y divide-slate-100">
              {recent.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{d.title}</p>
                    <p className="text-xs text-slate-500">Atualizado em {formatDateTime(d.updated_at)}{d.expiry_date && ` · validade ${formatDate(d.expiry_date)}`}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <ClientDocStatusBadge status={d.status} />
                    <Button variant="ghost" aria-label={`Baixar ${d.title}`}
                      onClick={async () => { setFileError(null); try { await openVersion(d.version_id, d.storage_path, d.file_name, 'DOWNLOAD'); } catch (e) { setFileError((e as Error).message); } }}>
                      <Download className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Próximos vencimentos">
            {expiring.length === 0 ? <p className="text-sm text-slate-500">Nenhum documento vencendo nos próximos dias.</p> : (
              <ul className="space-y-2">
                {expiring.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{d.title}</span><span className="text-xs text-amber-700">{daysLabel(Math.round((new Date(d.expiry_date!).getTime() - new Date(today).getTime()) / 86400000))}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Solicitações em andamento" actions={<Link to="/solicitacoes" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline sm:min-h-0">Ver todas</Link>}>
            {open.length === 0 ? <p className="text-sm text-slate-500">Nenhuma solicitação em andamento.</p> : (
              <ul className="-my-2 divide-y divide-slate-100">
                {open.slice(0, 5).map((r) => (
                  <li key={r.id}>
                    <Link to={`/solicitacoes/${r.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
                      <span><span className="block text-sm font-medium">{typeName(r.category_id, r.other_description)}</span><span className="font-mono text-xs text-slate-500">{r.protocol}</span></span>
                      <RequestStatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {!!notifications.data?.length && (
            <Card title="Avisos recentes">
              <ul className="space-y-2">
                {notifications.data.map((n) => (
                  <li key={n.id} className="text-sm">
                    {n.link ? <Link className="inline-flex min-h-11 items-center font-medium text-brand-700 hover:underline sm:min-h-0" to={n.link}>{n.title}</Link> : <span className="font-medium">{n.title}</span>}
                    <span className="block text-xs text-slate-500">{formatDateTime(n.created_at)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      {creating && <NewRequestModal mode="client" companyId={company!.id} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/solicitacoes/${id}`)} />}
    </>
  );
}

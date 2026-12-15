import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, ErrorBox, InfoRow, Spinner } from '@/components/ui';
import { ClientDocStatusBadge, RequestStatusBadge } from '@/components/StatusBadge';
import { RequestThread } from '@/components/RequestThread';
import { CLOSED_REQUEST_STATUSES } from '@/lib/labels';
import { formatDate, formatDateTime } from '@/lib/format';
import { openVersion } from '@/lib/files';
import { usePortal } from './PortalContext';
import { usePortalDocuments, useRequestTypes } from './hooks';
import type { DocumentRequest } from '@/lib/types';

export default function PortalRequestDetail() {
  const { id } = useParams<{ id: string }>();
  const { company, companies, setCompanyId } = usePortal();
  const types = useRequestTypes();
  const [fileError, setFileError] = useState<string | null>(null);

  const req = useQuery({
    queryKey: ['portal-request', id],
    queryFn: async () => unwrap(await supabase.from('document_requests').select('*').eq('id', id!).maybeSingle()) as DocumentRequest | null,
  });
  const docs = usePortalDocuments(req.data?.company_id ?? company!.id);
  const otherCompany = req.data && req.data.company_id !== company?.id && companies.some((c) => c.id === req.data!.company_id)
    ? req.data.company_id : null;
  // Link de notificação de outra empresa do mesmo usuário: troca a empresa selecionada.
  useEffect(() => { if (otherCompany) setCompanyId(otherCompany); }, [otherCompany, setCompanyId]);

  if (req.isLoading) return <Spinner />;
  if (req.error) return <ErrorBox error={req.error} />;
  const r = req.data;
  if (!r) return <ErrorBox error="Solicitação não encontrada." />;
  if (otherCompany) return <Spinner />;

  const name = types.data?.find((t) => t.id === r.category_id)?.name ?? r.other_description ?? 'Documento';
  const doc = docs.data?.find((d) => d.id === r.document_id);
  const closed = CLOSED_REQUEST_STATUSES.includes(r.status);

  return (
    <>
      <Link to="/solicitacoes" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" /> Minhas solicitações</Link>
      <div className="mb-5">
        <p className="font-mono text-xs text-slate-500">Protocolo {r.protocol}</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">{name}</h1>
        <div className="mt-2"><RequestStatusBadge status={r.status} /></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Acompanhamento e mensagens">
          <RequestThread requestId={r.id} mode="client" canWrite={!closed} />
        </Card>
        <div className="space-y-6">
          {doc && (
            <Card title="Documento">
              <p className="font-medium text-slate-800">{doc.title}</p>
              <p className="text-xs text-slate-500">Emissão {formatDate(doc.issue_date)} · validade {doc.expiry_date ? formatDate(doc.expiry_date) : 'indeterminada'}</p>
              <div className="mt-2"><ClientDocStatusBadge status={doc.status} /></div>
              {fileError && <p className="mt-2 text-sm text-red-600">{fileError}</p>}
              <Button className="mt-3 w-full" onClick={async () => { setFileError(null); try { await openVersion(doc.version_id, doc.storage_path, doc.file_name, 'DOWNLOAD'); } catch (e) { setFileError((e as Error).message); } }}>
                <Download className="h-4 w-4" /> Baixar documento
              </Button>
            </Card>
          )}
          <Card title="Detalhes">
            <dl className="space-y-3">
              <InfoRow label="Aberta em" value={formatDateTime(r.created_at)} />
              {r.client_notes && <InfoRow label="Suas observações" value={<span className="whitespace-pre-line">{r.client_notes}</span>} />}
              {r.closed_at && <InfoRow label="Encerrada em" value={formatDateTime(r.closed_at)} />}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

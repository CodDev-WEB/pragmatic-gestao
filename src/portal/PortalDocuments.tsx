import { useMemo, useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBox, Input, Select, Spinner } from '@/components/ui';
import { ClientDocStatusBadge } from '@/components/StatusBadge';
import { GROUP_LABEL } from '@/lib/labels';
import { formatBytes, formatDate } from '@/lib/format';
import { openVersion } from '@/lib/files';
import { usePortal } from './PortalContext';
import { usePortalDocuments } from './hooks';
import type { CategoryGroup, PortalDocument } from '@/lib/types';

export default function PortalDocuments() {
  const { company } = usePortal();
  const docs = usePortalDocuments(company!.id);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const term = q.trim().toLowerCase();
    const m = new Map<CategoryGroup, PortalDocument[]>();
    for (const d of docs.data ?? []) {
      if (group && d.category_group !== group) continue;
      if (term && !`${d.title} ${d.category_name} ${d.document_number ?? ''}`.toLowerCase().includes(term)) continue;
      m.set(d.category_group, [...(m.get(d.category_group) ?? []), d]);
    }
    return m;
  }, [docs.data, q, group]);

  async function open(d: PortalDocument, mode: 'VIEW' | 'DOWNLOAD') {
    setFileError(null);
    try { await openVersion(d.version_id, d.storage_path, d.file_name, mode); } catch (e) { setFileError((e as Error).message); }
  }

  if (docs.isLoading) return <Spinner />;
  if (docs.error) return <ErrorBox error={docs.error} />;
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Biblioteca de documentos</h1>
      <p className="mb-5 text-sm text-slate-500">Sempre a versão mais recente de cada documento. Os links de download são temporários e pessoais.</p>
      <div className="mb-5 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Input placeholder="Buscar documento" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Todas as categorias</option>
          {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      {fileError && <div className="mb-4"><ErrorBox error={fileError} /></div>}
      {grouped.size === 0 ? (
        <Card><EmptyState icon={<FileText className="h-10 w-10" />} title={docs.data?.length ? 'Nenhum documento encontrado' : 'Nenhum documento disponível ainda'}
          description="Use “Solicitar documento” na página inicial para pedir um documento à equipe." /></Card>
      ) : (
        <div className="space-y-6">
          {[...grouped.entries()].map(([g, list]) => (
            <Card key={g} title={`Documentos ${GROUP_LABEL[g].toLowerCase()}`}>
              <ul className="-my-3 divide-y divide-slate-100">
                {list.map((d) => (
                  <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">{d.title}</p>
                      <p className="text-xs text-slate-500">
                        Emissão {formatDate(d.issue_date)} · Validade {d.expiry_date ? formatDate(d.expiry_date) : 'indeterminada'}
                        {d.document_number && ` · nº ${d.document_number}`} · {formatBytes(d.size_bytes)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ClientDocStatusBadge status={d.status} />
                      <Button variant="ghost" onClick={() => open(d, 'VIEW')}><Eye className="h-4 w-4" /> Ver</Button>
                      <Button variant="secondary" onClick={() => open(d, 'DOWNLOAD')}><Download className="h-4 w-4" /> Baixar</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

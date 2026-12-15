import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, Plus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, Card, EmptyState, ErrorBox, Input, PageHeader, Pagination, Select, Spinner } from '@/components/ui';
import { DocumentsTable } from '@/components/DocumentsTable';
import { DocumentFormModal } from '@/components/DocumentFormModal';
import { useCategories } from '@/lib/queries';
import { DOC_STATUS, GROUP_LABEL } from '@/lib/labels';
import type { DocumentView } from '@/lib/types';

const PAGE = 25;
const STATUS_GROUPS: Record<string, string[]> = {
  a_vencer: ['proximo_vencimento', 'renovacao_programada'],
  vencidos: ['vencido', 'aguardando_emissao'],
};

export default function DocumentsPage({ certificatesOnly = false }: { certificatesOnly?: boolean }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const categories = useCategories();
  const [creating, setCreating] = useState(false);

  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const category = params.get('categoria') ?? '';
  const group = params.get('grupo') ?? '';
  const from = params.get('de') ?? '';
  const to = params.get('ate') ?? '';
  const page = Number(params.get('p') ?? 1);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    if (!('p' in patch)) next.delete('p');
    setParams(next, { replace: true });
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['documents', { certificatesOnly, q, status, category, group, from, to, page }],
    queryFn: async () => {
      let query = supabase.from('v_documents').select('*', { count: 'exact' }).is('archived_at', null);
      if (certificatesOnly) query = query.or('is_certificate.eq.true,is_license.eq.true,expiry_date.not.is.null');
      const term = q.trim().replace(/[,()%]/g, ' ');
      if (term) {
        const digits = term.replace(/\D/g, '');
        const ors = [`title.ilike.%${term}%`, `razao_social.ilike.%${term}%`, `nome_fantasia.ilike.%${term}%`, `document_number.ilike.%${term}%`];
        if (digits.length >= 3) ors.push(`cnpj.like.%${digits}%`);
        query = query.or(ors.join(','));
      }
      if (status) query = STATUS_GROUPS[status] ? query.in('status', STATUS_GROUPS[status]) : query.eq('status', status);
      if (category) query = query.eq('category_id', category);
      if (group) query = query.eq('category_group', group);
      if (from) query = query.gte('expiry_date', from);
      if (to) query = query.lte('expiry_date', to);
      query = certificatesOnly
        ? query.order('expiry_date', { ascending: true, nullsFirst: false })
        : query.order('updated_at', { ascending: false });
      const res = await query.range((page - 1) * PAGE, page * PAGE - 1);
      return { rows: unwrap(res) as DocumentView[], total: res.count ?? 0 };
    },
  });

  return (
    <>
      <PageHeader
        title={certificatesOnly ? 'Certidões e vencimentos' : 'Documentos'}
        subtitle={certificatesOnly ? 'Documentos com validade, ordenados pelo vencimento mais próximo' : 'Biblioteca documental de todas as empresas'}
        actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Novo documento</Button>}
      />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Input className="lg:col-span-2" placeholder="Documento, empresa, CNPJ ou número" value={q} onChange={(e) => update({ q: e.target.value })} />
          <Select value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">Todas as situações</option>
            <option value="a_vencer">A vencer / programados</option>
            <option value="vencidos">Vencidos / aguardando emissão</option>
            {Object.entries(DOC_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={group} onChange={(e) => update({ grupo: e.target.value, categoria: '' })}>
            <option value="">Todos os grupos</option>
            {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={category} onChange={(e) => update({ categoria: e.target.value })}>
            <option value="">Todas as categorias</option>
            {categories.data?.filter((c) => !group || c.category_group === group).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" aria-label="Vencimento a partir de" title="Vencimento a partir de" value={from} onChange={(e) => update({ de: e.target.value })} />
            <Input type="date" aria-label="Vencimento até" title="Vencimento até" value={to} onChange={(e) => update({ ate: e.target.value })} />
          </div>
        </div>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} onRetry={refetch} /> : data!.rows.length === 0 ? (
          <EmptyState icon={<FileText className="h-10 w-10" />} title="Nenhum documento encontrado"
            description="Ajuste os filtros ou cadastre um novo documento." />
        ) : (
          <>
            <DocumentsTable rows={data!.rows} />
            <Pagination page={page} pageSize={PAGE} total={data!.total} onChange={(p) => update({ p: String(p) })} />
          </>
        )}
      </Card>
      {creating && <DocumentFormModal open onClose={() => setCreating(false)} onSaved={(id) => navigate(`/documentos/${id}`)} />}
    </>
  );
}

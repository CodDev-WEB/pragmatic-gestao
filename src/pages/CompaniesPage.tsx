import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, PageHeader, Pagination, Select, Spinner } from '@/components/ui';
import { CompanyFormModal } from '@/components/CompanyFormModal';
import { formatCnpj, formatPhone, onlyDigits } from '@/lib/format';
import { CONTRACT_LABEL, REGIMES } from '@/lib/labels';
import { usePermissions } from '@/contexts/AuthContext';
import type { Company } from '@/lib/types';

const PAGE = 20;

export default function CompaniesPage() {
  const navigate = useNavigate();
  const { canManageCompanies } = usePermissions();
  const [q, setQ] = useState('');
  const [contract, setContract] = useState('');
  const [regime, setRegime] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['companies', q, contract, regime, page],
    queryFn: async () => {
      let query = supabase.from('companies')
        .select('id, razao_social, nome_fantasia, cnpj, municipio, uf, regime_tributario, telefone, whatsapp, responsavel_nome, contract_status, is_demo', { count: 'exact' })
        .order('razao_social').range((page - 1) * PAGE, page * PAGE - 1);
      const term = q.trim().replace(/[,()%]/g, ' ');
      if (term) {
        const digits = onlyDigits(term);
        const ors = [`razao_social.ilike.%${term}%`, `nome_fantasia.ilike.%${term}%`, `responsavel_nome.ilike.%${term}%`];
        if (digits.length >= 3) ors.push(`cnpj.like.%${digits}%`, `telefone.ilike.%${digits}%`, `whatsapp.ilike.%${digits}%`);
        query = query.or(ors.join(','));
      }
      if (contract) query = query.eq('contract_status', contract);
      if (regime) query = query.eq('regime_tributario', regime);
      const res = await query;
      return { rows: unwrap(res) as Company[], total: res.count ?? 0 };
    },
  });

  return (
    <>
      <PageHeader title="Empresas" subtitle="Cadastro e dossiê documental das empresas atendidas"
        actions={canManageCompanies && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Nova empresa</Button>} />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <Input placeholder="Razão social, nome fantasia, CNPJ, responsável ou telefone" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <Select value={regime} onChange={(e) => { setRegime(e.target.value); setPage(1); }}>
            <option value="">Todos os regimes</option>{REGIMES.map((r) => <option key={r}>{r}</option>)}
          </Select>
          <Select value={contract} onChange={(e) => { setContract(e.target.value); setPage(1); }}>
            <option value="">Todas as situações</option>
            {Object.entries(CONTRACT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} onRetry={refetch} /> : data!.rows.length === 0 ? (
          <EmptyState icon={<Building2 className="h-10 w-10" />} title={q ? 'Nenhuma empresa encontrada' : 'Nenhuma empresa cadastrada'}
            description={q ? 'Revise os filtros de pesquisa.' : 'Cadastre a primeira empresa para começar a organizar os documentos.'}
            action={!q && canManageCompanies && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Nova empresa</Button>} />
        ) : (
          <>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-2.5">Empresa</th><th className="px-3 py-2.5">CNPJ</th><th className="px-3 py-2.5">Município</th><th className="px-3 py-2.5">Regime</th><th className="px-3 py-2.5">Contato</th><th className="px-5 py-2.5">Contrato</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data!.rows.map((c) => (
                    <tr key={c.id} onClick={() => navigate(`/empresas/${c.id}`)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-800">{c.razao_social} {c.is_demo && <Badge tone="violet">Demonstração</Badge>}</p>
                        {c.nome_fantasia && <p className="text-xs text-slate-500">{c.nome_fantasia}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatCnpj(c.cnpj)}</td>
                      <td className="px-3 py-3 text-slate-600">{c.municipio ? `${c.municipio}/${c.uf ?? ''}` : '—'}</td>
                      <td className="px-3 py-3 text-slate-600">{c.regime_tributario ?? '—'}</td>
                      <td className="px-3 py-3 text-slate-600">{c.responsavel_nome ?? '—'}<br /><span className="text-xs text-slate-500">{formatPhone(c.whatsapp || c.telefone)}</span></td>
                      <td className="px-5 py-3"><Badge tone={c.contract_status === 'ativo' ? 'green' : c.contract_status === 'suspenso' ? 'amber' : 'slate'}>{CONTRACT_LABEL[c.contract_status]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={data!.total} onChange={setPage} />
          </>
        )}
      </Card>
      {creating && <CompanyFormModal open onClose={() => setCreating(false)} onSaved={(id) => navigate(`/empresas/${id}`)} />}
    </>
  );
}

import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { clsx } from 'clsx';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ErrorBox, Select, Spinner } from '@/components/ui';
import { NotificationsBell } from '@/components/layout/NotificationsBell';
import { formatCnpj } from '@/lib/format';
import { PortalProvider, usePortal } from './PortalContext';
import ClientPendingPage from '@/pages/ClientPendingPage';
import PortalHome from './PortalHome';
import PortalDocuments from './PortalDocuments';
import PortalRequests from './PortalRequests';
import PortalRequestDetail from './PortalRequestDetail';
import PortalContacts from './PortalContacts';

export default function PortalApp() {
  return (
    <PortalProvider>
      <Routes>
        <Route element={<PortalLayout />}>
          <Route index element={<PortalHome />} />
          <Route path="documentos" element={<PortalDocuments />} />
          <Route path="solicitacoes" element={<PortalRequests />} />
          <Route path="solicitacoes/:id" element={<PortalRequestDetail />} />
          <Route path="contatos" element={<PortalContacts />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PortalProvider>
  );
}

function PortalLayout() {
  const { profile, signOut } = useAuth();
  const { companies, company, setCompanyId, loading, error } = usePortal();

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><ErrorBox error={error} /></div>;
  if (!companies.length) return <ClientPendingPage noCompany />;

  const nav = [
    { to: '/', label: 'Início', end: true },
    { to: '/documentos', label: 'Documentos' },
    { to: '/solicitacoes', label: 'Solicitações' },
    { to: '/contatos', label: 'Contatos autorizados' },
  ];

  return (
    <div className="min-h-screen">
      <header className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <div className="mr-auto">
            <p className="text-base font-bold tracking-wide">PRAGMATIC</p>
            <p className="text-[11px] uppercase tracking-wider text-brand-200">Portal do cliente</p>
          </div>
          <NotificationsBell variant="dark" />
          <span className="hidden text-sm text-brand-100 sm:inline">{profile?.full_name}</span>
          <button onClick={signOut} className="rounded-lg p-2 text-brand-100 hover:bg-white/10" aria-label="Sair" title="Sair"><LogOut className="h-5 w-5" /></button>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
          {companies.length > 1 ? (
            <Select aria-label="Empresa" className="max-w-md border-white/20 bg-white/10 text-white [&>option]:text-slate-800"
              value={company?.id ?? ''} onChange={(e) => setCompanyId(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
            </Select>
          ) : (
            <p className="text-lg font-semibold">{company?.razao_social}</p>
          )}
          <p className="mt-1 text-xs text-brand-200">CNPJ {formatCnpj(company?.cnpj)}{company?.municipio && ` · ${company.municipio}/${company.uf}`}</p>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => clsx('whitespace-nowrap rounded-t-lg px-4 py-2.5 text-sm font-medium transition',
                isActive ? 'bg-slate-50 text-brand-900' : 'text-brand-100 hover:bg-white/10')}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {company && <Outlet key={company.id} />}
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-400 sm:px-6">
        PRAGMATIC – Contabilidade, Perícia e Auditoria · Seus acessos e downloads são registrados para sua segurança.
      </footer>
    </div>
  );
}

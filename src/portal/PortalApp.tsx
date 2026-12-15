import { Suspense } from 'react';
import { Brand } from '@/components/layout/Brand';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { clsx } from 'clsx';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ErrorBox, IconButton, Select, Spinner } from '@/components/ui';
import { SkipLink, useRouteFocus } from '@/components/layout/a11y';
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
  useRouteFocus();

  if (loading) return <Spinner />;
  if (error) return <div className="p-6"><ErrorBox error={error} /></div>;
  if (!companies.length) return <ClientPendingPage noCompany />;

  const nav = [
    { to: '/', label: 'Início', end: true },
    { to: '/documentos', label: 'Documentos' },
    { to: '/solicitacoes', label: 'Solicitações' },
    { to: '/contatos', label: 'Contatos autorizados', short: 'Contatos' },
  ];

  return (
    <div className="min-h-screen min-h-dvh bg-canvas">
      <SkipLink />
      <header className="border-b-2 border-gold-300 bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Brand tone="dark" subtitle="Portal do cliente" className="mr-auto" />
          <NotificationsBell variant="dark" />
          <span className="hidden text-sm text-brand-100 sm:inline">{profile?.full_name}</span>
          <IconButton label="Sair" onClick={signOut} className="!text-brand-100 hover:bg-white/10 hover:!text-white"><LogOut aria-hidden /></IconButton>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
          {companies.length > 1 ? (
            <Select aria-label="Empresa" className="max-w-md !border-white/60 !bg-white/10 !text-white focus:!ring-white/40 [&>option]:text-slate-800"
              value={company?.id ?? ''} onChange={(e) => setCompanyId(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
            </Select>
          ) : (
            <p className="text-xl font-semibold tracking-tight">{company?.razao_social}</p>
          )}
          <p className="mt-1 text-xs text-brand-200">CNPJ {formatCnpj(company?.cnpj)}{company?.municipio && ` · ${company.municipio}/${company.uf}`}</p>
        </div>
        <nav aria-label="Menu do portal" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => clsx('inline-flex min-h-11 items-center whitespace-nowrap rounded-t-lg px-3 text-sm font-medium sm:px-4 transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold-300',
                isActive ? 'bg-canvas text-brand-900' : 'text-brand-100 hover:bg-white/10 hover:text-white')}>
              {'short' in n && n.short ? <><span className="sm:hidden">{n.short}</span><span className="hidden sm:inline">{n.label}</span></> : n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main id="conteudo" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6">
        {company && <Suspense fallback={<Spinner />}><Outlet key={company.id} /></Suspense>}
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500 sm:px-6">
        PRAGMATIC – Contabilidade, Perícia e Auditoria · Seus acessos e downloads são registrados para sua segurança.
      </footer>
    </div>
  );
}

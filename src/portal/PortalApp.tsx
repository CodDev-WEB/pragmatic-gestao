import { Suspense } from 'react';
import { Brand } from '@/components/layout/Brand';
import { NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import { LogOut, UserRound } from 'lucide-react';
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
import AccountPage from '@/pages/AccountPage';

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
          <Route path="minha-conta" element={<AccountPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PortalProvider>
  );
}

function PortalLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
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
      <header className="sticky top-0 z-header border-b border-line bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <div className="mx-auto flex h-header max-w-content items-center gap-2 px-4 sm:px-8">
          <Brand tone="light" size="sm" subtitle="Portal do cliente" className="mr-auto" />
          <span className="hidden text-sm text-slate-600 sm:inline">{profile?.full_name}</span>
          <NotificationsBell />
          <IconButton label="Minha conta" onClick={() => navigate('/minha-conta')}><UserRound aria-hidden /></IconButton>
          <IconButton label="Sair" onClick={signOut}><LogOut aria-hidden /></IconButton>
        </div>
        <nav aria-label="Menu do portal" className="mx-auto flex max-w-content gap-1 overflow-x-auto px-2 sm:px-6">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => clsx('-mb-px inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm transition-colors duration-fast sm:min-h-10',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
                isActive ? 'border-brand-900 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>
              {'short' in n && n.short ? <><span className="sm:hidden">{n.short}</span><span className="hidden sm:inline">{n.label}</span></> : n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <div className="mx-auto max-w-content px-4 pt-8 sm:px-8">
        {companies.length > 1 ? (
          <Select aria-label="Empresa" className="max-w-md" value={company?.id ?? ''} onChange={(e) => setCompanyId(e.target.value)}>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
          </Select>
        ) : (
          <p className="text-sm font-medium text-slate-900">{company?.razao_social}</p>
        )}
        <p className="mt-0.5 text-13 text-slate-500">CNPJ {formatCnpj(company?.cnpj)}{company?.municipio && ` · ${company.municipio}/${company.uf}`}</p>
      </div>
      <main id="conteudo" tabIndex={-1} className="mx-auto max-w-content px-4 py-6 outline-none sm:px-8">
        {company && <Suspense fallback={<Spinner />}><Outlet key={company.id} /></Suspense>}
      </main>
      <footer className="mx-auto max-w-content border-t border-line px-4 py-6 text-xs text-slate-500 sm:px-8">
        PRAGMATIC Contabilidade, Perícia e Auditoria. Acessos e downloads ficam registrados.
      </footer>
    </div>
  );
}

import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { isConfigured } from './lib/supabase';
import { AppLayout } from './components/layout/AppLayout';
import { Button, Spinner } from './components/ui';
import LoginPage from './pages/LoginPage';
import ClientPendingPage from './pages/ClientPendingPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const CompaniesPage = lazy(() => import('./pages/CompaniesPage'));
const CompanyDetailPage = lazy(() => import('./pages/CompanyDetailPage'));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage'));
const DocumentDetailPage = lazy(() => import('./pages/DocumentDetailPage'));
const TasksPage = lazy(() => import('./pages/TasksPage'));
const TaskDetailPage = lazy(() => import('./pages/TaskDetailPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));
const RequestsPage = lazy(() => import('./pages/RequestsPage'));
const RequestDetailPage = lazy(() => import('./pages/RequestDetailPage'));
const PortalApp = lazy(() => import('./portal/PortalApp'));
const WhatsAppPage = lazy(() => import('./pages/WhatsAppPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SharePage = lazy(() => import('./pages/SharePage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));

export default function App() {
  const { session, profile, loading, profileError, reloadProfile, signOut, recovering } = useAuth();
  const { pathname } = useLocation();

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-lg p-10 text-sm text-slate-700">
        <h1 className="mb-2 text-lg font-semibold">Configuração necessária</h1>
        <p>Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> em <code>.env.local</code> (veja <code>.env.example</code>) e reinicie o servidor.</p>
      </div>
    );
  }
  // Link de documento enviado por WhatsApp: público, não depende de login.
  if (pathname.startsWith('/d/')) return <Suspense fallback={<Spinner />}><Routes><Route path="/d/:token" element={<SharePage />} /></Routes></Suspense>;
  if (loading) return <Spinner />;
  if (!session) return <Routes><Route path="*" element={<LoginPage />} /></Routes>;
  if (recovering) return <ResetPasswordPage />;
  if (!profile && profileError) {
    return (
      <div role="alert" className="mx-auto max-w-md p-10 text-center text-sm text-slate-700">
        <p className="font-semibold">Não foi possível carregar seu perfil.</p>
        <p className="mt-1 text-slate-500">{profileError}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => void reloadProfile()}>Tentar novamente</Button>
          <Button variant="secondary" onClick={() => void signOut()}>Sair</Button>
        </div>
      </div>
    );
  }
  if (!profile) return <Spinner label="Carregando perfil…" />;
  if (!profile.active) return <ClientPendingPage inactive />;
  if (profile.role === 'cliente') return <Suspense fallback={<Spinner />}><PortalApp /></Suspense>;

  const isAdmin = profile.role === 'admin';
  return (
    <Suspense fallback={<Spinner />}>
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="empresas" element={<CompaniesPage />} />
        <Route path="empresas/:id" element={<CompanyDetailPage />} />
        <Route path="documentos" element={<DocumentsPage />} />
        <Route path="certidoes" element={<DocumentsPage certificatesOnly />} />
        <Route path="documentos/:id" element={<DocumentDetailPage />} />
        <Route path="tarefas" element={<TasksPage />} />
        <Route path="tarefas/:id" element={<TaskDetailPage />} />
        <Route path="solicitacoes" element={<RequestsPage />} />
        <Route path="solicitacoes/:id" element={<RequestDetailPage />} />
        <Route path="whatsapp" element={<WhatsAppPage />} />
        <Route path="relatorios" element={<ReportsPage />} />
        <Route path="minha-conta" element={<AccountPage />} />
        {isAdmin && <Route path="usuarios" element={<UsersPage />} />}
        {isAdmin && <Route path="auditoria" element={<AuditPage />} />}
        {isAdmin && <Route path="configuracoes" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

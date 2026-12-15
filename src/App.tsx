import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { isConfigured } from './lib/supabase';
import { AppLayout } from './components/layout/AppLayout';
import { Spinner } from './components/ui';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import CompaniesPage from './pages/CompaniesPage';
import CompanyDetailPage from './pages/CompanyDetailPage';
import DocumentsPage from './pages/DocumentsPage';
import DocumentDetailPage from './pages/DocumentDetailPage';
import TasksPage from './pages/TasksPage';
import TaskDetailPage from './pages/TaskDetailPage';
import SettingsPage from './pages/SettingsPage';
import UsersPage from './pages/UsersPage';
import AuditPage from './pages/AuditPage';
import ClientPendingPage from './pages/ClientPendingPage';
import RequestsPage from './pages/RequestsPage';
import RequestDetailPage from './pages/RequestDetailPage';
import PortalApp from './portal/PortalApp';
import WhatsAppPage from './pages/WhatsAppPage';
import ReportsPage from './pages/ReportsPage';
import SharePage from './pages/SharePage';

export default function App() {
  const { session, profile, loading, profileError, reloadProfile, signOut } = useAuth();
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
  if (pathname.startsWith('/d/')) return <Routes><Route path="/d/:token" element={<SharePage />} /></Routes>;
  if (loading) return <Spinner />;
  if (!session) return <Routes><Route path="*" element={<LoginPage />} /></Routes>;
  if (!profile && profileError) {
    return (
      <div className="mx-auto max-w-md p-10 text-center text-sm text-slate-700">
        <p className="font-semibold">Não foi possível carregar seu perfil.</p>
        <p className="mt-1 text-slate-500">{profileError}</p>
        <div className="mt-4 flex justify-center gap-2">
          <button className="rounded-lg bg-brand-700 px-3 py-2 text-white" onClick={() => void reloadProfile()}>Tentar novamente</button>
          <button className="rounded-lg border border-slate-300 px-3 py-2" onClick={() => void signOut()}>Sair</button>
        </div>
      </div>
    );
  }
  if (!profile) return <Spinner label="Carregando perfil…" />;
  if (!profile.active) return <ClientPendingPage inactive />;
  if (profile.role === 'cliente') return <PortalApp />;

  const isAdmin = profile.role === 'admin';
  return (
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
        {isAdmin && <Route path="usuarios" element={<UsersPage />} />}
        {isAdmin && <Route path="auditoria" element={<AuditPage />} />}
        {isAdmin && <Route path="configuracoes" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

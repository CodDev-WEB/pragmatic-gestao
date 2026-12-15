import { Navigate, Route, Routes } from 'react-router-dom';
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

export default function App() {
  const { session, profile, loading } = useAuth();

  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-lg p-10 text-sm text-slate-700">
        <h1 className="mb-2 text-lg font-semibold">Configuração necessária</h1>
        <p>Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> em <code>.env.local</code> (veja <code>.env.example</code>) e reinicie o servidor.</p>
      </div>
    );
  }
  if (loading) return <Spinner />;
  if (!session) return <Routes><Route path="*" element={<LoginPage />} /></Routes>;
  if (!profile) return <Spinner label="Carregando perfil…" />;
  if (!profile.active) return <ClientPendingPage inactive />;
  if (profile.role === 'cliente') return <ClientPendingPage />;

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
        {isAdmin && <Route path="usuarios" element={<UsersPage />} />}
        {isAdmin && <Route path="auditoria" element={<AuditPage />} />}
        {isAdmin && <Route path="configuracoes" element={<SettingsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

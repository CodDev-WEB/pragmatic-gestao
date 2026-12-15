import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { clsx } from 'clsx';
import { BarChart3, Building2, ClipboardList, Inbox, FileText, History, LayoutDashboard, LogOut, Menu, MessageCircle, Settings, ShieldCheck, Users, X } from 'lucide-react';
import { useAuth, usePermissions } from '@/contexts/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsBell } from './NotificationsBell';

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const { isAdmin } = usePermissions();
  const [mobileOpen, setMobileOpen] = useState(false);

  const nav = [
    { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
    { to: '/empresas', label: 'Empresas', icon: Building2 },
    { to: '/documentos', label: 'Documentos', icon: FileText },
    { to: '/certidoes', label: 'Certidões e vencimentos', icon: ShieldCheck },
    { to: '/tarefas', label: 'Central de tarefas', icon: ClipboardList },
    { to: '/solicitacoes', label: 'Solicitações', icon: Inbox },
    { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
    ...(isAdmin ? [
      { to: '/usuarios', label: 'Usuários', icon: Users },
      { to: '/auditoria', label: 'Auditoria', icon: History },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
    ] : []),
  ];

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="px-5 pb-6 pt-5">
        <p className="text-lg font-bold tracking-wide text-white">PRAGMATIC</p>
        <p className="text-[11px] uppercase tracking-wider text-brand-200">Central de Gestão</p>
      </div>
      <ul className="flex-1 space-y-0.5 px-3">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} onClick={() => setMobileOpen(false)}
              className={({ isActive }) => clsx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
                isActive ? 'bg-white/10 font-medium text-white' : 'text-brand-100 hover:bg-white/5 hover:text-white')}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="border-t border-white/10 p-4 text-[11px] leading-relaxed text-brand-200">
        Contabilidade, Perícia e Auditoria
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 bg-brand-900 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative h-full w-64 bg-brand-900">
            <button className="absolute right-3 top-4 text-brand-100" onClick={() => setMobileOpen(false)} aria-label="Fechar menu"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
        <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu className="h-5 w-5" /></button>
        <GlobalSearch />
        <div className="ml-auto flex items-center gap-2">
          <NotificationsBell />
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium leading-tight text-slate-800">{profile?.full_name}</p>
            <p className="text-[11px] text-slate-500">{profile ? ROLE_LABEL[profile.role] : ''}</p>
          </div>
          <button onClick={signOut} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Sair" aria-label="Sair"><LogOut className="h-5 w-5" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  );
}

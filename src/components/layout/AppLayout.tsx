import { Suspense, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { BarChart3, Building2, ClipboardList, Inbox, FileText, History, LayoutDashboard, LogOut, Menu, UserRound, MessageCircle, Settings, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import { useAuth, usePermissions } from '@/contexts/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';
import { IconButton, Spinner, useDialog } from '@/components/ui';
import { Brand } from './Brand';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsBell } from './NotificationsBell';
import { SkipLink, initials, useRouteFocus } from './a11y';

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean };

function BrandMark() {
  return <Brand tone="light" size="sm" subtitle="Gestão documental" />;
}

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { isAdmin } = usePermissions();
  const [mobileOpen, setMobileOpen] = useState(false);
  useRouteFocus();

  const groups: { title: string; items: Item[] }[] = [
    { title: 'Operação', items: [
      { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
      { to: '/empresas', label: 'Empresas', icon: Building2 },
      { to: '/documentos', label: 'Documentos', icon: FileText },
      { to: '/certidoes', label: 'Certidões e vencimentos', icon: ShieldCheck },
      { to: '/tarefas', label: 'Central de tarefas', icon: ClipboardList },
    ] },
    { title: 'Atendimento', items: [
      { to: '/solicitacoes', label: 'Solicitações', icon: Inbox },
      { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
      { to: '/relatorios', label: 'Relatórios', icon: BarChart3 },
    ] },
    ...(isAdmin ? [{ title: 'Administração', items: [
      { to: '/usuarios', label: 'Usuários', icon: Users },
      { to: '/auditoria', label: 'Auditoria', icon: History },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
    ] }] : []),
  ];

  const sidebar = (
    <nav aria-label="Menu principal" className="flex h-full flex-col">
      <div className="flex h-header items-center px-4"><BrandMark /></div>
      <div className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-3">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="px-2.5 pb-1.5 text-xs font-medium text-slate-500">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => clsx('group flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors duration-fast lg:min-h-8',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      isActive ? 'bg-white font-medium text-slate-900 shadow-xs ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900')}>
                    {({ isActive }) => <>
                                            <Icon className={clsx('h-4 w-4 shrink-0', isActive ? 'text-brand-900' : 'text-slate-500 group-hover:text-slate-700')} aria-hidden />
                      {label}
                    </>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-900 text-xs font-semibold text-white" aria-hidden>{initials(profile?.full_name)}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-900">{profile?.full_name}</span>
          <span className="block text-xs text-slate-500">{profile ? ROLE_LABEL[profile.role] : ''}</span>
        </span>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen min-h-dvh bg-canvas lg:pl-sidebar">
      <SkipLink />
      <aside className="fixed inset-y-0 left-0 hidden w-sidebar border-r border-line bg-slate-50 lg:block">{sidebar}</aside>
      {mobileOpen && <MobileDrawer onClose={() => setMobileOpen(false)}>{sidebar}</MobileDrawer>}

      <header className="sticky top-0 z-header flex h-header items-center gap-2 border-b border-line bg-white/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-white/75 sm:gap-3 sm:px-8">
        <IconButton label="Abrir menu" className="lg:hidden" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu aria-hidden /></IconButton>
        <GlobalSearch />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <NotificationsBell />
          <IconButton label="Minha conta" onClick={() => navigate('/minha-conta')}><UserRound aria-hidden /></IconButton>
          <IconButton label="Sair" onClick={signOut}><LogOut aria-hidden /></IconButton>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="mx-auto max-w-content px-4 py-8 outline-none sm:px-8 lg:py-10">
        <Suspense fallback={<Spinner label="Carregando página…" />}><Outlet /></Suspense>
      </main>
    </div>
  );
}

function MobileDrawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  return createPortal(
    <div className="fixed inset-0 z-drawer lg:hidden">
      <div className="animate-fade-in absolute inset-0 bg-slate-900/60" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1}
        className="animate-slide-in relative h-full w-72 max-w-[85vw] border-r border-line bg-slate-50 shadow-overlay outline-none">
        <IconButton label="Fechar menu" onClick={onClose} className="absolute right-2 top-1.5"><X aria-hidden /></IconButton>
        {children}
      </div>
    </div>,
    document.body,
  );
}

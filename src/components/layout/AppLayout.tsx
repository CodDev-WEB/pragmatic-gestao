import { Suspense, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { BarChart3, Building2, ClipboardList, Inbox, FileText, History, LayoutDashboard, LogOut, Menu, MessageCircle, Settings, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import { useAuth, usePermissions } from '@/contexts/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';
import { IconButton, Spinner, useDialog } from '@/components/ui';
import { Brand } from './Brand';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsBell } from './NotificationsBell';
import { SkipLink, initials, useRouteFocus } from './a11y';

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean };

function BrandMark() {
  return <Brand tone="dark" subtitle="Central de Gestão" />;
}

export function AppLayout() {
  const { profile, signOut } = useAuth();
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
      <div className="px-5 pb-5 pt-5"><BrandMark /></div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-gold-300/90">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => clsx('group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors lg:min-h-10',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-300',
                      isActive ? 'bg-white/10 font-semibold text-white' : 'text-brand-100 hover:bg-white/5 hover:text-white')}>
                    {({ isActive }) => <>
                      {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-gold-300" aria-hidden />}
                      <Icon className={clsx('h-[18px] w-[18px] shrink-0', isActive ? 'text-gold-300' : 'text-brand-200 group-hover:text-white')} aria-hidden />
                      {label}
                    </>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 border-t border-white/10 p-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-300 text-sm font-semibold text-brand-900" aria-hidden>{initials(profile?.full_name)}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-white">{profile?.full_name}</span>
          <span className="block text-xs text-brand-200">{profile ? ROLE_LABEL[profile.role] : ''}</span>
        </span>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen min-h-dvh bg-canvas lg:pl-64">
      <SkipLink />
      <aside className="fixed inset-y-0 left-0 hidden w-64 bg-brand-900 lg:block">{sidebar}</aside>
      {mobileOpen && <MobileDrawer onClose={() => setMobileOpen(false)}>{sidebar}</MobileDrawer>}

      <header className="sticky top-0 z-header flex h-16 items-center gap-2 border-b border-line bg-white/90 px-3 backdrop-blur supports-[backdrop-filter]:bg-white/75 sm:gap-3 sm:px-6">
        <IconButton label="Abrir menu" className="lg:hidden" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu aria-hidden /></IconButton>
        <GlobalSearch />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <NotificationsBell />
          <div className="hidden items-center gap-2.5 border-l border-line pl-3 sm:flex">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700" aria-hidden>{initials(profile?.full_name)}</span>
            <div className="text-right leading-tight">
              <p className="text-sm font-medium text-slate-900">{profile?.full_name}</p>
              <p className="text-xs text-slate-500">{profile ? ROLE_LABEL[profile.role] : ''}</p>
            </div>
          </div>
          <IconButton label="Sair" onClick={signOut}><LogOut aria-hidden /></IconButton>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 outline-none sm:px-6 lg:py-8">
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
        className="animate-slide-in relative h-full w-72 max-w-[85vw] bg-brand-900 shadow-overlay outline-none">
        <IconButton label="Fechar menu" onClick={onClose} className="absolute right-2 top-3 !text-brand-100 hover:bg-white/10 hover:!text-white"><X aria-hidden /></IconButton>
        {children}
      </div>
    </div>,
    document.body,
  );
}

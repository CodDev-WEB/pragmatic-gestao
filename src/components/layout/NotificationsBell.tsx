import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';
import type { Notification } from '@/lib/types';
import { useAuth } from '@/contexts/AuthContext';

export function NotificationsBell({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data = [] } = useQuery({
    queryKey: ['notifications', profile?.id],
    enabled: !!profile,
    refetchInterval: 60_000,
    queryFn: async () => unwrap(await supabase.from('notifications').select('*')
      .order('created_at', { ascending: false }).limit(30)) as Notification[],
  });
  const unread = data.filter((n) => !n.read_at).length;

  const markRead = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await supabase.from('notifications')
      .update({ read_at: new Date().toISOString() }).in('id', ids)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && ref.current?.contains(document.activeElement)) { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, []);

  return (
    <div ref={ref} className="relative">
      <button ref={btn} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? panelId : undefined}
        className={`relative inline-flex h-11 w-11 items-center justify-center rounded-lg transition-colors sm:h-10 sm:w-10 ${variant === 'dark' ? 'text-brand-100 hover:bg-white/10 hover:text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
        aria-label={unread ? `Notificações: ${unread} não lida(s)` : 'Notificações'}>
        <Bell className="h-5 w-5" aria-hidden />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-xs font-semibold leading-none text-white ring-2 ring-white" aria-hidden>{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div id={panelId} role="region" aria-label="Notificações" className="animate-pop-in absolute right-0 top-full z-drawer mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] rounded-lg border border-line bg-white text-slate-800 shadow-overlay">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">Notificações</p>
            {unread > 0 && (
              <button type="button" className="min-h-11 text-xs font-medium text-brand-700 hover:underline sm:min-h-0"
                onClick={() => markRead.mutate(data.filter((n) => !n.read_at).map((n) => n.id))}>Marcar todas como lidas</button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {data.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">Nenhuma notificação.</li>}
            {data.map((n) => (
              <li key={n.id}>
                <button type="button"
                  onClick={() => { if (!n.read_at) markRead.mutate([n.id]); setOpen(false); if (n.link) navigate(n.link); }}
                  className="flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 focus-visible:bg-slate-50">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-brand-600'}`} aria-hidden />
                  {!n.read_at && <span className="sr-only">Não lida: </span>}
                  <span className="min-w-0">
                    <span className={`block text-sm text-slate-900 ${n.read_at ? '' : 'font-semibold'}`}>{n.title}</span>
                    {n.body && <span className="block text-xs text-slate-500">{n.body}</span>}
                    <span className="mt-0.5 block text-xs text-slate-500">{formatDateTime(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

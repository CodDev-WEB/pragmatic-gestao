import { useEffect, useRef, useState } from 'react';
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
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className={`relative rounded-lg p-2 ${variant === 'dark' ? 'text-brand-100 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'}`} aria-label={`Notificações (${unread} não lidas)`}>
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-[22rem] text-slate-800 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">Notificações</p>
            {unread > 0 && (
              <button className="text-xs font-medium text-brand-700 hover:underline"
                onClick={() => markRead.mutate(data.filter((n) => !n.read_at).map((n) => n.id))}>Marcar todas como lidas</button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {data.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">Nenhuma notificação.</li>}
            {data.map((n) => (
              <li key={n.id}>
                <button
                  onClick={() => { if (!n.read_at) markRead.mutate([n.id]); setOpen(false); if (n.link) navigate(n.link); }}
                  className="flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? 'bg-transparent' : 'bg-brand-600'}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-800">{n.title}</span>
                    {n.body && <span className="block text-xs text-slate-500">{n.body}</span>}
                    <span className="mt-0.5 block text-[11px] text-slate-400">{formatDateTime(n.created_at)}</span>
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

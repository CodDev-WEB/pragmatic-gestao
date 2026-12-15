import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock, Send } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';
import { useAuth } from '@/contexts/AuthContext';
import { Button, ErrorBox, Spinner, Textarea } from './ui';
import type { Profile, RequestMessage } from '@/lib/types';

/** Conversa da solicitação. Na visão da equipe, permite notas internas (nunca exibidas ao cliente). */
export function RequestThread({ requestId, mode, canWrite, staff, clientName }:
  { requestId: string; mode: 'staff' | 'client'; canWrite: boolean; staff?: Profile[]; clientName?: string | null }) {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['request-messages', requestId],
    refetchInterval: 30_000,
    queryFn: async () => unwrap(await supabase.from('request_messages').select('*').eq('request_id', requestId)
      .order('created_at', { ascending: true })) as RequestMessage[],
  });
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [data?.length]);

  const send = useMutation({
    mutationFn: async () => unwrap(await supabase.from('request_messages').insert({
      request_id: requestId, author_id: profile!.id, body: body.trim(), internal: mode === 'staff' && internal,
    })),
    onSuccess: () => {
      setBody(''); setInternal(false);
      qc.invalidateQueries({ queryKey: ['request-messages', requestId] });
      qc.invalidateQueries({ queryKey: ['request', requestId] });
      qc.invalidateQueries({ queryKey: ['portal-request', requestId] });
    },
  });

  const author = (m: RequestMessage) => {
    if (m.kind === 'sistema') return 'Sistema';
    if (m.author_id === profile?.id) return 'Você';
    if (mode === 'client') return 'Equipe PRAGMATIC';
    return staff?.find((p) => p.id === m.author_id)?.full_name ?? `Cliente${clientName ? ` · ${clientName}` : ''}`;
  };

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div>
      <ol className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
        {data!.map((m) => {
          const mine = m.author_id === profile?.id && m.kind === 'mensagem';
          if (m.kind === 'sistema') {
            return (
              <li key={m.id} className={clsx('mx-auto max-w-md rounded-lg px-3 py-1.5 text-center text-xs', m.internal ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600')}>
                {m.internal && <Lock className="mr-1 inline h-3 w-3" />}{m.body}
                <span className="block text-[10px] text-slate-400">{formatDateTime(m.created_at)}</span>
              </li>
            );
          }
          return (
            <li key={m.id} className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={clsx('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm',
                m.internal ? 'border border-amber-200 bg-amber-50 text-amber-900'
                  : mine ? 'bg-brand-700 text-white' : 'bg-white text-slate-800 ring-1 ring-slate-200')}>
                <p className={clsx('mb-0.5 text-[11px] font-medium', mine && !m.internal ? 'text-brand-100' : 'text-slate-500')}>
                  {m.internal && <><Lock className="mr-1 inline h-3 w-3" />Nota interna · </>}{author(m)}
                </p>
                <p className="whitespace-pre-line">{m.body}</p>
                <p className={clsx('mt-1 text-[10px]', mine && !m.internal ? 'text-brand-200' : 'text-slate-400')}>{formatDateTime(m.created_at)}</p>
              </div>
            </li>
          );
        })}
        <div ref={endRef} />
      </ol>
      {canWrite ? (
        <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send.mutate(); }}>
          {send.error && <p className="text-sm text-red-600">{(send.error as Error).message}</p>}
          <Textarea rows={2} maxLength={4000} placeholder={mode === 'client' ? 'Escreva uma mensagem para a equipe PRAGMATIC…' : 'Mensagem ao cliente ou nota interna…'}
            value={body} onChange={(e) => setBody(e.target.value)} className={internal ? 'border-amber-300 bg-amber-50' : ''} />
          <div className="flex items-center justify-between gap-3">
            {mode === 'staff' ? (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                <Lock className="h-3.5 w-3.5" /> Nota interna (o cliente não vê)
              </label>
            ) : <span />}
            <Button type="submit" disabled={!body.trim()} loading={send.isPending}><Send className="h-4 w-4" /> {internal ? 'Salvar nota' : 'Enviar'}</Button>
          </div>
        </form>
      ) : (
        <p className="mt-4 text-center text-xs text-slate-500">Solicitação encerrada. Para um novo pedido, abra uma nova solicitação.</p>
      )}
    </div>
  );
}

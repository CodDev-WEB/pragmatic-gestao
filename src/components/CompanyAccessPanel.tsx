import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Button, EmptyState, ErrorBox, Field, Input, Select, Spinner } from './ui';
import { formatDateTime } from '@/lib/format';
import type { Profile } from '@/lib/types';

interface Row { user_id: string; authorization_note: string; granted_at: string; profiles: { full_name: string; email: string } | null }

/** Vínculo de usuários-cliente à empresa (autorização expressa). Usado pelo portal do cliente (Fase 3). */
export function CompanyAccessPanel({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState('');
  const [note, setNote] = useState('');
  const access = useQuery({
    queryKey: ['company-users', companyId],
    queryFn: async () => unwrap(await supabase.from('company_users')
      .select('user_id, authorization_note, granted_at, profiles!company_users_user_id_fkey(full_name, email)')
      .eq('company_id', companyId)) as unknown as Row[],
  });
  const clients = useQuery({
    queryKey: ['client-users'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').eq('role', 'cliente').eq('active', true).order('full_name')) as Profile[],
  });
  const grant = useMutation({
    mutationFn: async () => unwrap(await supabase.from('company_users').insert({ company_id: companyId, user_id: userId, authorization_note: note.trim() })),
    onSuccess: () => { setUserId(''); setNote(''); qc.invalidateQueries({ queryKey: ['company-users', companyId] }); },
  });
  const revoke = useMutation({
    mutationFn: async (uid: string) => unwrap(await supabase.from('company_users').delete().eq('company_id', companyId).eq('user_id', uid)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['company-users', companyId] }),
  });

  if (access.isLoading) return <Spinner />;
  if (access.error) return <ErrorBox error={access.error} />;
  const linked = new Set(access.data?.map((a) => a.user_id));
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Usuários-cliente autorizados a acessar esta empresa no portal do cliente. Cada vínculo exige o registro da autorização.</p>
      {!access.data?.length ? <EmptyState title="Nenhum usuário-cliente vinculado" /> : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {access.data.map((a) => (
            <li key={a.user_id} className="flex items-center justify-between gap-3 p-3">
              <div>
                <p className="text-sm font-medium">{a.profiles?.full_name} <span className="font-normal text-slate-500">· {a.profiles?.email}</span></p>
                <p className="text-xs text-slate-500">Autorização: {a.authorization_note} · {formatDateTime(a.granted_at)}</p>
              </div>
              <Button variant="ghost" onClick={() => { if (confirm('Revogar o acesso deste usuário?')) revoke.mutate(a.user_id); }}><Trash2 className="h-4 w-4" /> Revogar</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 rounded-md border border-dashed border-slate-300 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
        <Field label="Usuário-cliente">
          <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Selecione…</option>
            {clients.data?.filter((c) => !linked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.full_name} ({c.email})</option>)}
          </Select>
        </Field>
        <Field label="Registro da autorização" hint="Quem autorizou e por qual meio.">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: autorizado pelo sócio por e-mail em 10/12/2026" />
        </Field>
        <Button disabled={!userId || note.trim().length < 5} loading={grant.isPending} onClick={() => grant.mutate()}>Vincular</Button>
      </div>
      {(grant.error || revoke.error) && <ErrorBox error={grant.error ?? revoke.error} />}
    </div>
  );
}

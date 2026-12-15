import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from '@/components/ui';
import { ROLE_LABEL } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { useAuth } from '@/contexts/AuthContext';
import type { AppRole, Profile } from '@/lib/types';

export default function UsersPage() {
  const qc = useQueryClient();
  const { profile: me } = useAuth();
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').order('active', { ascending: false }).order('full_name')) as Profile[],
  });
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Profile> }) => unwrap(await supabase.from('profiles').update(patch).eq('id', id)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['profiles'] }); qc.invalidateQueries({ queryKey: ['staff'] }); },
  });

  return (
    <>
      <PageHeader title="Usuários e permissões" subtitle="Equipe interna e usuários-cliente"
        actions={<Button onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" /> Novo usuário</Button>} />
      <Card>
        {update.error && <div className="mb-3"><ErrorBox error={update.error} /></div>}
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-2.5">Nome</th><th className="px-3 py-2.5">Perfil</th><th className="px-3 py-2.5">Cadastro</th><th className="px-5 py-2.5">Situação</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3"><p className="font-medium">{p.full_name}{p.id === me?.id && <span className="ml-1 text-xs text-slate-400">(você)</span>}</p><p className="text-xs text-slate-500">{p.email}</p></td>
                    <td className="px-3 py-3">
                      <Select className="max-w-[180px] py-1.5" value={p.role} onChange={(e) => update.mutate({ id: p.id, patch: { role: e.target.value as AppRole } })}>
                        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </Select>
                    </td>
                    <td className="px-3 py-3 text-slate-500">{formatDateTime(p.created_at)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <Badge tone={p.active ? 'green' : 'slate'}>{p.active ? 'Ativo' : 'Inativo'}</Badge>
                        {p.id !== me?.id && (
                          <Button variant="ghost" onClick={() => update.mutate({ id: p.id, patch: { active: !p.active } })}>{p.active ? 'Desativar' : 'Reativar'}</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {creating && <NewUserModal onClose={() => setCreating(false)} />}
    </>
  );
}

function NewUserModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ full_name: '', email: '', role: 'atendimento' as AppRole, mode: 'invite' as 'invite' | 'password', password: '' });
  const [done, setDone] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('admin-users', { body: f });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error ?? 'Falha ao criar usuário. Verifique se a função admin-users está publicada.');
      }
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profiles'] });
      setDone(f.mode === 'invite' ? `Convite enviado para ${f.email}.` : `Usuário criado. Entregue a senha temporária a ${f.full_name} por um canal seguro.`);
    },
  });
  return (
    <Modal open onClose={onClose} title="Novo usuário"
      footer={done ? <Button onClick={onClose}>Fechar</Button> : <><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Criar usuário</Button></>}>
      {done ? <p className="text-sm text-emerald-700">{done}</p> : (
        <div className="space-y-3">
          {save.error && <p className="text-sm text-red-600">{(save.error as Error).message}</p>}
          <Field label="Nome completo" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="E-mail" required><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Perfil" required>
            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AppRole })}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Forma de acesso">
            <Select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as 'invite' | 'password' })}>
              <option value="invite">Enviar convite por e-mail</option>
              <option value="password">Definir senha temporária</option>
            </Select>
          </Field>
          {f.mode === 'password' && <Field label="Senha temporária" hint="Mínimo de 10 caracteres."><Input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>}
          {f.role === 'cliente' && <p className="text-xs text-slate-500">Após criar, vincule o cliente às empresas autorizadas na aba “Acesso do cliente” de cada empresa.</p>}
        </div>
      )}
    </Modal>
  );
}

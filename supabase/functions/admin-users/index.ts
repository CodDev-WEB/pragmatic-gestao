// Edge Function: criação de usuários pela administração.
// O cadastro público deve ficar DESATIVADO no Supabase (Auth > Providers > Email > "Allow new users to sign up").
// Somente administradores ativos podem chamar esta função. O papel é gravado em
// app_metadata (não editável pelo próprio usuário) e lido pelo trigger handle_new_user.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLES = ['admin', 'contabil', 'fiscal', 'legalizacao', 'atendimento', 'cliente'];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const caller = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: me } = await caller.auth.getUser();
  if (!me.user) return json({ error: 'Não autenticado.' }, 401);
  const { data: profile } = await caller.from('profiles').select('role, active').eq('id', me.user.id).single();
  if (!profile || profile.role !== 'admin' || !profile.active) return json({ error: 'Acesso restrito a administradores.' }, 403);

  let body: { email?: string; full_name?: string; role?: string; mode?: 'invite' | 'password'; password?: string };
  try { body = await req.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }

  const email = (body.email ?? '').trim().toLowerCase();
  const fullName = (body.full_name ?? '').trim();
  const role = body.role ?? '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'E-mail inválido.' }, 400);
  if (fullName.length < 3) return json({ error: 'Informe o nome completo.' }, 400);
  if (!ROLES.includes(role)) return json({ error: 'Perfil inválido.' }, 400);

  const admin = createClient(url, service, { auth: { persistSession: false } });

  if (body.mode === 'password') {
    if (!body.password || body.password.length < 10) return json({ error: 'A senha temporária deve ter ao menos 10 caracteres.' }, 400);
    const { data, error } = await admin.auth.admin.createUser({
      email, password: body.password, email_confirm: true,
      app_metadata: { role }, user_metadata: { full_name: fullName },
    });
    if (error) return json({ error: error.message }, 400);
    return json({ id: data.user?.id, mode: 'password' });
  }

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName } });
  if (error) return json({ error: error.message }, 400);
  // O convite cria o usuário; o papel é aplicado em app_metadata e no perfil.
  await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { role } });
  await admin.from('profiles').update({ role, full_name: fullName }).eq('id', data.user.id);
  return json({ id: data.user.id, mode: 'invite' });
});

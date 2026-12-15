// Edge Function: entrega o arquivo de um link enviado por WhatsApp.
// Pública (verify_jwt = false): quem recebe o link não tem login. A segurança está no
// token aleatório de 256 bits. Só o hash do token fica no banco. O link expira (24 h por
// padrão), pode ser revogado e cada acesso é auditado por consume_share_link.
// O token vem no corpo do POST (não na URL), para não aparecer em logs de acesso.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const MESSAGES: Record<string, [number, string]> = {
  LINK_INVALIDO: [404, 'Link inválido. Confira se copiou o endereço completo.'],
  LINK_EXPIRADO: [410, 'Este link expirou. Peça um novo link à PRAGMATIC.'],
  LINK_REVOGADO: [410, 'Este link foi cancelado. Peça um novo link à PRAGMATIC.'],
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  let token = '';
  try { token = String((await req.json())?.token ?? ''); } catch { /* corpo inválido */ }
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: MESSAGES.LINK_INVALIDO[1] }, 404);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data, error } = await admin.rpc('consume_share_link', { p_token: token });
  if (error) {
    const code = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    if (code) return json({ error: MESSAGES[code][1] }, MESSAGES[code][0]);
    console.error('consume_share_link', error.message);
    return json({ error: 'Não foi possível abrir o documento agora. Tente novamente.' }, 500);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return json({ error: MESSAGES.LINK_INVALIDO[1] }, 404);

  const { data: signed, error: signErr } = await admin.storage
    .from('documents')
    .createSignedUrl(row.storage_path, 60, { download: row.file_name });
  if (signErr || !signed) {
    console.error('createSignedUrl', signErr?.message);
    return json({ error: 'Arquivo indisponível. Fale com a PRAGMATIC.' }, 500);
  }

  return json({
    url: signed.signedUrl,
    file_name: row.file_name,
    document_title: row.document_title,
    expires_at: row.expires_at,
  });
});

-- =============================================================================
-- PRAGMATIC GESTÃO — Fase 4
-- Central de WhatsApp (somente envio MANUAL pelo WhatsApp Web).
--
-- Princípios:
--   * O sistema NÃO envia mensagens. Ele prepara o texto e abre o WhatsApp Web.
--     Por isso existem apenas os status:
--       preparada               → o WhatsApp Web foi aberto; nada foi enviado pelo sistema;
--       confirmada_pelo_usuario → alguém da equipe DECLAROU que enviou (quem e quando);
--       descartada              → não foi enviada.
--     Não existem "enviada", "entregue" nem "lida": o sistema não tem como saber.
--   * Só recebem mensagens contatos com consentimento registrado (data e origem — LGPD).
--   * O documento vai por um link próprio, com token aleatório (só o hash é guardado),
--     válido por 24 h (configurável), revogável e com cada acesso auditado. O arquivo
--     é entregue pela Edge Function `share` com URL assinada de 60 s.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Telefone em formato internacional (E.164, só dígitos, Brasil por padrão)
-- -----------------------------------------------------------------------------
create or replace function public.normalize_whatsapp(p text)
returns text language sql immutable
as $$
  select case
    when d ~ '^55[1-9][0-9]9?[0-9]{8}$' and length(d) in (12, 13) then d
    when d ~ '^[1-9][0-9]9?[0-9]{8}$'   and length(d) in (10, 11) then '55' || d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- -----------------------------------------------------------------------------
-- Consentimento do contato (LGPD)
-- -----------------------------------------------------------------------------
alter table public.company_contacts
  add column whatsapp_consent_at     timestamptz,
  add column whatsapp_consent_source text,
  add column whatsapp_consent_by     uuid references public.profiles (id);

-- Autorizações anteriores à Fase 4 ficam marcadas para revisão (não inventamos origem).
update public.company_contacts
   set whatsapp_consent_at = created_at,
       whatsapp_consent_source = 'Registrado antes da Fase 4 — revisar origem do consentimento'
 where whatsapp_authorized;

create or replace function public.company_contacts_consent()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_new_consent boolean;
begin
  if not new.whatsapp_authorized then
    new.whatsapp_consent_at := null;
    new.whatsapp_consent_source := null;
    new.whatsapp_consent_by := null;
    return new;
  end if;

  if public.normalize_whatsapp(new.whatsapp) is null then
    raise exception 'Para autorizar o envio por WhatsApp, informe um número válido com DDD.';
  end if;

  -- Novo consentimento: ao autorizar ou ao trocar o número autorizado.
  v_new_consent := tg_op = 'INSERT' or not old.whatsapp_authorized
                   or public.normalize_whatsapp(new.whatsapp) is distinct from public.normalize_whatsapp(old.whatsapp);

  if v_new_consent then
    new.whatsapp_consent_at := now();
    new.whatsapp_consent_by := auth.uid();
    if public.current_app_role() = 'cliente' then
      new.whatsapp_consent_source := 'Autorizado pelo próprio cliente no portal';
    elsif auth.uid() is not null and (coalesce(trim(new.whatsapp_consent_source), '') = ''
          or (tg_op = 'UPDATE' and new.whatsapp_consent_source is not distinct from old.whatsapp_consent_source)) then
      raise exception 'Informe a origem do consentimento (ex.: "e-mail do sócio de 10/12/2026").';
    end if;
  else
    -- Consentimento já registrado não pode ser reescrito.
    new.whatsapp_consent_at := old.whatsapp_consent_at;
    new.whatsapp_consent_by := old.whatsapp_consent_by;
    new.whatsapp_consent_source := old.whatsapp_consent_source;
  end if;
  return new;
end $$;
create trigger trg_contacts_consent before insert or update on public.company_contacts
  for each row execute function public.company_contacts_consent();

-- -----------------------------------------------------------------------------
-- Modelos de mensagem
-- -----------------------------------------------------------------------------
create table public.whatsapp_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (length(trim(name)) between 2 and 80),
  purpose     text not null default 'livre'
              check (purpose in ('documento', 'solicitacao', 'vencimento', 'livre')),
  body        text not null check (length(trim(body)) between 1 and 2000),
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_wa_templates_updated before update on public.whatsapp_templates
  for each row execute function public.set_updated_at();
create trigger audit_wa_templates after insert or update or delete on public.whatsapp_templates
  for each row execute function public.audit_trigger();

insert into public.whatsapp_templates (name, purpose, body, created_by) values
  ('Envio de documento', 'documento',
   E'Olá, {contato}! Segue o documento *{documento}* da empresa {empresa} (validade: {validade}).\n\nPara baixar, acesse: {link}\nO link expira em 24 horas.\n\nPRAGMATIC – Contabilidade, Perícia e Auditoria', null),
  ('Solicitação concluída', 'solicitacao',
   E'Olá, {contato}! Sua solicitação {protocolo} ({documento}) da empresa {empresa} foi concluída.\n\nPara baixar, acesse: {link}\nO link expira em 24 horas.\n\nPRAGMATIC – Contabilidade, Perícia e Auditoria', null),
  ('Aviso de vencimento', 'vencimento',
   E'Olá, {contato}! O documento *{documento}* da empresa {empresa} vence em {validade}. A PRAGMATIC já está acompanhando a renovação e avisará quando houver novidade.\n\nPRAGMATIC – Contabilidade, Perícia e Auditoria', null)
on conflict (name) do nothing;

insert into public.system_settings (key, value, description) values
  ('whatsapp_link_hours', '24', 'Validade, em horas, do link de documento enviado por WhatsApp (1 a 72)')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- Registro de mensagens e links de documento
-- -----------------------------------------------------------------------------
create type public.whatsapp_status as enum ('preparada', 'confirmada_pelo_usuario', 'descartada');

create table public.whatsapp_messages (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete restrict,
  contact_id      uuid references public.company_contacts (id) on delete set null,
  recipient_name  text not null,
  phone           text not null check (phone ~ '^[0-9]{12,13}$'),
  template_id     uuid references public.whatsapp_templates (id) on delete set null,
  body            text not null check (length(trim(body)) between 1 and 4000),
  document_id     uuid references public.documents (id) on delete restrict,
  version_id      uuid references public.document_versions (id) on delete restrict,
  request_id      uuid references public.document_requests (id) on delete set null,
  channel         text not null default 'manual_web' check (channel = 'manual_web'),
  status          public.whatsapp_status not null default 'preparada',
  prepared_by     uuid references public.profiles (id) default auth.uid(),
  prepared_at     timestamptz not null default now(),
  confirmed_by    uuid references public.profiles (id),
  confirmed_at    timestamptz,
  discarded_by    uuid references public.profiles (id),
  discarded_at    timestamptz,
  discard_reason  text
);
create index whatsapp_messages_company_idx on public.whatsapp_messages (company_id, prepared_at desc);
create index whatsapp_messages_status_idx on public.whatsapp_messages (status, prepared_at desc);
create index whatsapp_messages_document_idx on public.whatsapp_messages (document_id);
create index whatsapp_messages_request_idx on public.whatsapp_messages (request_id);
create trigger audit_wa_messages after insert or update on public.whatsapp_messages
  for each row execute function public.audit_trigger();

create table public.document_share_links (
  id              uuid primary key default gen_random_uuid(),
  token_hash      text not null unique,             -- sha256 do token; o token só existe na mensagem
  company_id      uuid not null references public.companies (id) on delete restrict,
  document_id     uuid not null references public.documents (id) on delete restrict,
  version_id      uuid not null references public.document_versions (id) on delete restrict,
  message_id      uuid references public.whatsapp_messages (id) on delete set null,
  created_by      uuid references public.profiles (id) default auth.uid(),
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  revoked_at      timestamptz,
  revoked_by      uuid references public.profiles (id),
  access_count    int not null default 0,
  last_access_at  timestamptz
);
create index share_links_document_idx on public.document_share_links (document_id);
create index share_links_message_idx on public.document_share_links (message_id);
create trigger audit_share_links after insert or update on public.document_share_links
  for each row execute function public.audit_trigger();

-- Nenhuma gravação direta: tudo passa pelas RPCs abaixo (SECURITY DEFINER).
alter table public.whatsapp_templates   enable row level security;
alter table public.whatsapp_messages    enable row level security;
alter table public.document_share_links enable row level security;

create policy wa_templates_select on public.whatsapp_templates for select to authenticated
  using (public.is_staff());
create policy wa_templates_write on public.whatsapp_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- A equipe vê mensagens das empresas; se a mensagem tem documento, precisa ler o grupo dele.
create or replace function public.can_read_document(p_document uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select p_document is null or exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = p_document and public.is_staff() and public.can_read_group(c.category_group))
$$;

create policy wa_messages_select on public.whatsapp_messages for select to authenticated
  using (public.is_staff() and public.can_read_document(document_id));
create policy share_links_select on public.document_share_links for select to authenticated
  using (public.is_staff() and public.can_read_document(document_id));

-- -----------------------------------------------------------------------------
-- RPC: preparar mensagem (abre o WhatsApp Web no navegador de quem chamou)
--   p_body pode conter {link}; se p_include_link, o link é gerado e inserido.
--   p_app_url: origem do app (ex.: https://gestao.pragmatic.com.br), usada no link.
-- -----------------------------------------------------------------------------
create or replace function public.prepare_whatsapp_message(
  p_contact_id   uuid,
  p_body         text,
  p_template_id  uuid default null,
  p_document_id  uuid default null,
  p_request_id   uuid default null,
  p_include_link boolean default false,
  p_app_url      text default null)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  ct        public.company_contacts;
  d         public.documents;
  r         public.document_requests;
  v_phone   text;
  v_body    text := trim(coalesce(p_body, ''));
  v_token   text;
  v_hours   int;
  v_link_id uuid;
  v_msg_id  uuid := gen_random_uuid();
  v_expires timestamptz;
begin
  if not public.is_staff() then raise exception 'Apenas a equipe PRAGMATIC envia mensagens.'; end if;

  select * into ct from public.company_contacts where id = p_contact_id;
  if not found then raise exception 'Contato não encontrado.'; end if;
  v_phone := public.normalize_whatsapp(ct.whatsapp);
  if not ct.whatsapp_authorized or ct.whatsapp_consent_at is null or v_phone is null then
    raise exception 'Este contato não tem consentimento registrado para receber mensagens por WhatsApp.';
  end if;

  if p_request_id is not null then
    select * into r from public.document_requests where id = p_request_id;
    if not found or r.company_id <> ct.company_id then raise exception 'Solicitação não pertence a esta empresa.'; end if;
    p_document_id := coalesce(p_document_id, r.document_id);
  end if;

  if p_document_id is not null then
    select * into d from public.documents where id = p_document_id;
    if not found or d.company_id <> ct.company_id then raise exception 'Documento não pertence a esta empresa.'; end if;
    if not public.can_read_document(d.id) then raise exception 'Sem permissão para este documento.'; end if;
  end if;

  if p_template_id is not null and not exists (select 1 from public.whatsapp_templates where id = p_template_id) then
    raise exception 'Modelo não encontrado.';
  end if;

  if p_include_link then
    if d.id is null then raise exception 'Escolha um documento para gerar o link.'; end if;
    if d.current_version_id is null then raise exception 'O documento ainda não tem arquivo anexado.'; end if;
    if d.restricted or d.archived_at is not null then
      raise exception 'Documentos restritos ou arquivados não podem ser enviados por link.';
    end if;
    if p_app_url is null or p_app_url !~ '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$' then
      raise exception 'Endereço do sistema inválido para gerar o link.';
    end if;
    select greatest(1, least(72, coalesce((value)::text::int, 24))) into v_hours
      from public.system_settings where key = 'whatsapp_link_hours';
    v_hours := coalesce(v_hours, 24);
    v_expires := now() + make_interval(hours => v_hours);
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    if position('{link}' in v_body) = 0 then v_body := v_body || E'\n\n{link}'; end if;
    v_body := replace(v_body, '{link}', p_app_url || '/d/' || v_token);
  elsif position('{link}' in v_body) > 0 then
    raise exception 'A mensagem tem {link}, mas a opção de enviar link do documento está desligada.';
  end if;

  if length(v_body) < 1 or length(v_body) > 4000 then
    raise exception 'A mensagem deve ter entre 1 e 4000 caracteres.';
  end if;

  insert into public.whatsapp_messages
    (id, company_id, contact_id, recipient_name, phone, template_id, body,
     document_id, version_id, request_id)
  values
    (v_msg_id, ct.company_id, ct.id, ct.name, v_phone, p_template_id,
     -- O token não fica gravado: o histórico mostra só o início do link.
     case when v_token is null then v_body else replace(v_body, v_token, left(v_token, 8) || '…') end,
     d.id, case when p_include_link then d.current_version_id end, r.id);

  if p_include_link then
    insert into public.document_share_links
      (token_hash, company_id, document_id, version_id, message_id, expires_at)
    values
      (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), ct.company_id, d.id, d.current_version_id, v_msg_id, v_expires)
    returning id into v_link_id;
  end if;

  return jsonb_build_object('message_id', v_msg_id, 'phone', v_phone, 'body', v_body,
                            'link_id', v_link_id, 'expires_at', v_expires);
end $$;
revoke execute on function public.prepare_whatsapp_message(uuid, text, uuid, uuid, uuid, boolean, text) from public, anon;

-- -----------------------------------------------------------------------------
-- RPC: a pessoa da equipe declara se enviou ou não
-- -----------------------------------------------------------------------------
create or replace function public.confirm_whatsapp_message(p_id uuid, p_sent boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare m public.whatsapp_messages;
begin
  select * into m from public.whatsapp_messages where id = p_id for update;
  if not found or not public.is_staff() or not public.can_read_document(m.document_id) then
    raise exception 'Mensagem não encontrada.';
  end if;
  if m.status <> 'preparada' then raise exception 'Esta mensagem já foi registrada como %.',
    case m.status when 'confirmada_pelo_usuario' then 'enviada (confirmada pelo usuário)' else 'descartada' end;
  end if;

  if p_sent then
    update public.whatsapp_messages set status = 'confirmada_pelo_usuario', confirmed_by = auth.uid(), confirmed_at = now()
     where id = p_id;
    if m.request_id is not null then
      insert into public.request_messages (request_id, author_id, kind, internal, body)
      values (m.request_id, null, 'sistema', true,
              'WhatsApp para ' || m.recipient_name || ' — envio confirmado manualmente por ' ||
              coalesce((select full_name from public.profiles where id = auth.uid()), 'usuário') || '.');
    end if;
  else
    update public.whatsapp_messages
       set status = 'descartada', discarded_by = auth.uid(), discarded_at = now(),
           discard_reason = nullif(trim(p_reason), '')
     where id = p_id;
    -- Mensagem não enviada: o link deixa de funcionar.
    update public.document_share_links set revoked_at = now(), revoked_by = auth.uid()
     where message_id = p_id and revoked_at is null;
  end if;
end $$;
revoke execute on function public.confirm_whatsapp_message(uuid, boolean, text) from public, anon;

create or replace function public.revoke_share_link(p_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare l public.document_share_links;
begin
  select * into l from public.document_share_links where id = p_id for update;
  if not found or not public.is_staff() or not public.can_read_document(l.document_id) then
    raise exception 'Link não encontrado.';
  end if;
  if l.revoked_at is null then
    update public.document_share_links set revoked_at = now(), revoked_by = auth.uid() where id = p_id;
  end if;
end $$;
revoke execute on function public.revoke_share_link(uuid) from public, anon;

-- -----------------------------------------------------------------------------
-- Uso do link (somente a Edge Function `share`, com a service_role, chama isto)
-- -----------------------------------------------------------------------------
create or replace function public.consume_share_link(p_token text)
returns table (storage_path text, file_name text, mime_type text, document_title text, expires_at timestamptz)
language plpgsql security definer set search_path = public
as $$
declare
  l public.document_share_links;
  v public.document_versions;
  d public.documents;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'LINK_INVALIDO'; end if;
  select * into l from public.document_share_links
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found then raise exception 'LINK_INVALIDO'; end if;
  if l.revoked_at is not null then raise exception 'LINK_REVOGADO'; end if;
  if l.expires_at <= now() then raise exception 'LINK_EXPIRADO'; end if;

  select * into d from public.documents where id = l.document_id;
  if d.restricted or d.archived_at is not null then raise exception 'LINK_REVOGADO'; end if;
  select * into v from public.document_versions where id = l.version_id;

  update public.document_share_links set access_count = access_count + 1, last_access_at = now() where id = l.id;
  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, new_data, context)
  values (null, 'DOWNLOAD', 'document_versions', v.id::text, l.company_id,
          jsonb_build_object('file_name', v.file_name, 'document_id', d.id, 'version_number', v.version_number,
                             'share_link_id', l.id, 'message_id', l.message_id),
          'Link enviado por WhatsApp');

  return query select v.storage_path, v.file_name, v.mime_type, d.title, l.expires_at;
end $$;
revoke execute on function public.consume_share_link(text) from public, anon, authenticated;
grant execute on function public.consume_share_link(text) to service_role;

-- -----------------------------------------------------------------------------
-- Visão para a Central de WhatsApp
-- -----------------------------------------------------------------------------
create view public.v_whatsapp_messages with (security_invoker = true) as
select m.*,
       c.razao_social, c.cnpj,
       d.title        as document_title,
       r.protocol     as request_protocol,
       t.name         as template_name,
       pp.full_name   as prepared_by_name,
       pc.full_name   as confirmed_by_name,
       pd.full_name   as discarded_by_name,
       l.id           as link_id,
       l.expires_at   as link_expires_at,
       l.revoked_at   as link_revoked_at,
       l.access_count as link_access_count,
       l.last_access_at as link_last_access_at
  from public.whatsapp_messages m
  join public.companies c on c.id = m.company_id
  left join public.documents d on d.id = m.document_id
  left join public.document_requests r on r.id = m.request_id
  left join public.whatsapp_templates t on t.id = m.template_id
  left join public.profiles pp on pp.id = m.prepared_by
  left join public.profiles pc on pc.id = m.confirmed_by
  left join public.profiles pd on pd.id = m.discarded_by
  left join public.document_share_links l on l.message_id = m.id;

-- -----------------------------------------------------------------------------
-- Auditoria: a equipe passa a ver também solicitações e mensagens de WhatsApp
-- -----------------------------------------------------------------------------
drop policy audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select to authenticated
  using (
    public.is_admin()
    or (public.is_staff() and company_id is not null and (
         table_name in ('companies', 'company_contacts', 'company_users', 'document_requests')
      or (table_name = 'documents' and exists (
            select 1 from public.documents d where d.id::text = record_id))
      or (table_name = 'document_versions' and exists (
            select 1 from public.document_versions v where v.id::text = record_id))
      or (table_name = 'renewal_tasks' and exists (
            select 1 from public.renewal_tasks t where t.id::text = record_id))
      or (table_name = 'whatsapp_messages' and exists (
            select 1 from public.whatsapp_messages w where w.id::text = record_id))
      or (table_name = 'document_share_links' and exists (
            select 1 from public.document_share_links s where s.id::text = record_id))
    )));

-- =============================================================================
-- PRAGMATIC GESTÃO — Fase 3
-- Central de solicitações (protocolos), comunicação cliente ↔ equipe e
-- portal do cliente.
--
-- Princípios:
--   * O cliente NUNCA lê as tabelas internas de empresas/documentos: o portal usa
--     funções (portal_*) que devolvem apenas colunas seguras, sem observações
--     internas, documentos restritos, ocultos ou arquivados.
--   * No armazenamento, o cliente só lê o arquivo da VERSÃO ATUAL dos documentos
--     visíveis da(s) empresa(s) a que tem vínculo autorizado (company_users).
--   * A situação da solicitação acompanha a tarefa de renovação automaticamente.
-- =============================================================================

create type public.request_status as enum
  ('recebida', 'documento_disponivel', 'em_analise', 'em_emissao',
   'aguardando_regularizacao', 'aguardando_cliente', 'concluida', 'nao_emitida');

create or replace function public.is_closed_request_status(s public.request_status)
returns boolean language sql immutable
as $$ select s in ('documento_disponivel', 'concluida', 'nao_emitida') $$;

create or replace function public.request_status_label(s public.request_status)
returns text language sql immutable
as $$
  select case s
    when 'recebida' then 'Solicitação recebida'
    when 'documento_disponivel' then 'Documento disponível'
    when 'em_analise' then 'Em análise'
    when 'em_emissao' then 'Em emissão'
    when 'aguardando_regularizacao' then 'Aguardando regularização'
    when 'aguardando_cliente' then 'Aguardando cliente'
    when 'concluida' then 'Concluída'
    when 'nao_emitida' then 'Não foi possível emitir'
  end
$$;

create sequence public.document_request_seq;

create table public.document_requests (
  id                 uuid primary key default gen_random_uuid(),
  protocol           text not null unique,
  company_id         uuid not null references public.companies (id) on delete restrict,
  requested_by       uuid references public.profiles (id) on delete set null,
  channel            text not null default 'portal' check (channel in ('portal', 'equipe')),
  category_id        uuid references public.document_categories (id),
  other_description  text,
  client_notes       text check (client_notes is null or length(client_notes) <= 2000),
  status             public.request_status not null default 'recebida',
  priority           public.task_priority not null default 'media',
  assignee_id        uuid references public.profiles (id) on delete set null,
  document_id        uuid references public.documents (id),
  task_id            uuid references public.renewal_tasks (id),
  due_date           date,
  closed_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (category_id is not null or nullif(trim(other_description), '') is not null)
);
create index document_requests_company_idx on public.document_requests (company_id, created_at desc);
create index document_requests_status_idx on public.document_requests (status);
create index document_requests_assignee_idx on public.document_requests (assignee_id);
create index document_requests_task_idx on public.document_requests (task_id);
create trigger trg_requests_updated before update on public.document_requests
  for each row execute function public.set_updated_at();
create trigger audit_requests after insert or update or delete on public.document_requests
  for each row execute function public.audit_trigger();

create table public.request_messages (
  id          bigint generated always as identity primary key,
  request_id  uuid not null references public.document_requests (id) on delete cascade,
  author_id   uuid references public.profiles (id) default auth.uid(),
  kind        text not null default 'mensagem' check (kind in ('mensagem', 'sistema')),
  internal    boolean not null default false,   -- nota interna: nunca exibida ao cliente
  body        text not null check (length(trim(body)) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create index request_messages_request_idx on public.request_messages (request_id, created_at);

-- -----------------------------------------------------------------------------
-- Proteção de colunas: status/vínculos só mudam pelas funções controladas.
-- -----------------------------------------------------------------------------
create or replace function public.document_requests_guard()
returns trigger language plpgsql
as $$
begin
  if auth.uid() is null or public.in_trusted_context() then return new; end if;
  if new.status is distinct from old.status
     or new.company_id is distinct from old.company_id
     or new.protocol is distinct from old.protocol
     or new.requested_by is distinct from old.requested_by
     or new.document_id is distinct from old.document_id
     or new.task_id is distinct from old.task_id
     or new.closed_at is distinct from old.closed_at
     or new.channel is distinct from old.channel
     or new.category_id is distinct from old.category_id then
    raise exception 'Use as ações da solicitação para alterar situação ou vínculos.';
  end if;
  return new;
end $$;
create trigger trg_requests_aaa_guard before update on public.document_requests
  for each row execute function public.document_requests_guard();

-- -----------------------------------------------------------------------------
-- Núcleo: alterar situação + mensagem de sistema + aviso ao cliente (interno)
-- -----------------------------------------------------------------------------
create or replace function public.request_set_status(
  p_request_id uuid, p_status public.request_status, p_message text, p_internal boolean default false)
returns void language plpgsql security definer set search_path = public
as $$
declare
  r public.document_requests;
  v_prev text := coalesce(current_setting('pragmatic.trusted', true), '');
begin
  select * into r from public.document_requests where id = p_request_id for update;
  if not found or r.status = p_status then return; end if;

  perform set_config('pragmatic.trusted', 'on', true);
  update public.document_requests
     set status = p_status,
         closed_at = case when public.is_closed_request_status(p_status) then now() end
   where id = r.id;
  perform set_config('pragmatic.trusted', v_prev, true);   -- restaura o contexto de quem chamou

  insert into public.request_messages (request_id, author_id, kind, internal, body)
  values (r.id, null, 'sistema', p_internal,
          public.request_status_label(p_status) || coalesce(' — ' || nullif(trim(p_message), ''), ''));

  if not p_internal and r.requested_by is not null and r.requested_by is distinct from auth.uid() then
    perform public.notify_users(array[r.requested_by], 'solicitacao_atualizada',
      'Protocolo ' || r.protocol || ': ' || public.request_status_label(p_status),
      nullif(trim(p_message), ''), '/solicitacoes/' || r.id, r.company_id, r.document_id, null,
      'req:' || r.id || ':' || p_status);
  end if;
end $$;
revoke execute on function public.request_set_status(uuid, public.request_status, text, boolean) from public, anon, authenticated;

-- Destinatários internos de uma nova solicitação.
create or replace function public.request_staff_recipients(p_company uuid)
returns uuid[] language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select array[c.internal_owner_id] from public.companies c
       join public.profiles p on p.id = c.internal_owner_id and p.active
      where c.id = p_company and c.internal_owner_id is not null),
    (select array_agg(id) from public.profiles where role in ('admin', 'atendimento') and active),
    '{}')
$$;

-- -----------------------------------------------------------------------------
-- RPC: abrir solicitação (cliente pelo portal ou equipe em nome do cliente)
-- -----------------------------------------------------------------------------
create or replace function public.create_document_request(
  p_company_id uuid, p_category_id uuid, p_other_description text, p_notes text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_channel text;
  v_cat public.document_categories;
  v_rule public.document_renewal_rules;
  v_doc public.documents;
  v_owner uuid;
  v_id uuid;
  v_proto text;
  v_task uuid;
  v_task_status public.task_status;
  v_name text;
begin
  if public.is_company_client(p_company_id) then
    v_channel := 'portal';
  elsif public.is_staff() then
    v_channel := 'equipe';
  else
    raise exception 'Sem permissão para solicitar documentos desta empresa.';
  end if;
  if not exists (select 1 from public.companies where id = p_company_id) then
    raise exception 'Empresa não encontrada.';
  end if;
  if p_category_id is null and nullif(trim(p_other_description), '') is null then
    raise exception 'Informe o documento desejado.';
  end if;
  if length(coalesce(p_notes, '')) > 2000 or length(coalesce(p_other_description, '')) > 300 then
    raise exception 'Texto muito longo.';
  end if;
  if v_channel = 'portal' and (select count(*) from public.document_requests
       where requested_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Limite diário de solicitações atingido. Fale com a equipe PRAGMATIC.';
  end if;

  if p_category_id is not null then
    select * into v_cat from public.document_categories where id = p_category_id and active;
    if not found then raise exception 'Tipo de documento inválido.'; end if;
    select * into v_rule from public.document_renewal_rules where category_id = v_cat.id;
    -- Melhor documento existente da categoria: válido e com arquivo primeiro.
    select * into v_doc from public.documents
     where company_id = p_company_id and category_id = v_cat.id and archived_at is null
     order by (current_version_id is not null and status in ('valido', 'proximo_vencimento', 'renovacao_programada')) desc,
              expiry_date desc nulls last, updated_at desc
     limit 1;
  end if;

  select internal_owner_id into v_owner from public.companies where id = p_company_id;
  v_proto := 'PRG-' || to_char(public.app_today(), 'YYYY') || '-' || lpad(nextval('public.document_request_seq')::text, 6, '0');
  v_name := coalesce(v_cat.name, trim(p_other_description));

  perform set_config('pragmatic.trusted', 'on', true);

  insert into public.document_requests (protocol, company_id, requested_by, channel, category_id,
    other_description, client_notes, assignee_id, document_id)
  values (v_proto, p_company_id, auth.uid(), v_channel, v_cat.id,
    nullif(trim(p_other_description), ''), nullif(trim(p_notes), ''), v_owner, v_doc.id)
  returning id into v_id;

  insert into public.request_messages (request_id, author_id, kind, body)
  values (v_id, null, 'sistema', 'Solicitação recebida — protocolo ' || v_proto || ' (' || v_name || ').');

  -- 1) Documento válido e visível ao cliente: disponibiliza imediatamente.
  if v_doc.id is not null and v_doc.current_version_id is not null
     and v_doc.client_visible and not v_doc.restricted
     and v_doc.status in ('valido', 'proximo_vencimento', 'renovacao_programada')
     and (v_doc.expiry_date is null or v_doc.expiry_date >= public.app_today()) then
    perform public.request_set_status(v_id, 'documento_disponivel',
      'O documento já está disponível na sua biblioteca'
        || coalesce(', com validade até ' || to_char(v_doc.expiry_date, 'DD/MM/YYYY'), '') || '.');
    perform set_config('pragmatic.trusted', 'off', true);
    return v_id;
  end if;

  -- 2) Tipo conhecido: garante o documento e uma tarefa para a equipe.
  if v_cat.id is not null then
    if v_doc.id is null then
      insert into public.documents (company_id, category_id, title, issuer, renewal_mode, renewal_condition,
                                    client_visible, created_by)
      values (p_company_id, v_cat.id, v_cat.name, v_cat.default_issuer,
              coalesce(v_rule.renewal_mode, 'sem_renovacao'),
              case when v_rule.renewal_mode = 'condicional'
                   then coalesce(v_rule.condition_description, 'Condição a definir pela equipe') end,
              true, auth.uid())
      returning * into v_doc;
    end if;

    select id, status into v_task, v_task_status from public.renewal_tasks
     where document_id = v_doc.id and public.is_open_task_status(status)
     order by created_at desc limit 1;

    if v_task is null then
      insert into public.renewal_tasks (document_id, company_id, origin, renewal_mode, status, priority,
        assignee_id, opens_on, due_date, instructions, created_by)
      values (v_doc.id, p_company_id, 'manual', v_doc.renewal_mode, 'pendente', 'alta',
        coalesce(v_doc.renewal_assignee_id, v_rule.default_assignee_id, v_owner),
        public.app_today(), public.app_today() + 2,
        concat_ws(E'\n', 'Solicitação do cliente — protocolo ' || v_proto || '.',
                  case when nullif(trim(p_notes), '') is not null then 'Observação do cliente: ' || trim(p_notes) end,
                  v_rule.instructions),
        auth.uid())
      returning id, status into v_task, v_task_status;
    end if;

    update public.document_requests set document_id = v_doc.id, task_id = v_task where id = v_id;
    if v_task_status in ('aguardando_condicao', 'aguardando_pagamento') then
      perform public.request_set_status(v_id, 'aguardando_regularizacao',
        'A emissão depende de uma regularização. A equipe entrará em contato se precisar de algo.');
    end if;
  end if;

  perform set_config('pragmatic.trusted', 'off', true);

  perform public.notify_users(public.request_staff_recipients(p_company_id), 'solicitacao_recebida',
    'Nova solicitação ' || v_proto || ': ' || v_name,
    (select razao_social from public.companies where id = p_company_id),
    '/solicitacoes/' || v_id, p_company_id, v_doc.id, v_task, 'nova:' || v_id);
  return v_id;
end $$;
revoke execute on function public.create_document_request(uuid, uuid, text, text) from public, anon;

-- -----------------------------------------------------------------------------
-- RPC: equipe altera a situação (com mensagem ao cliente)
-- -----------------------------------------------------------------------------
create or replace function public.update_request_status(
  p_request_id uuid, p_status public.request_status, p_message text)
returns void language plpgsql security definer set search_path = public
as $$
declare r public.document_requests;
begin
  if not public.is_staff() or public.current_app_role() is null then raise exception 'Acesso negado.'; end if;
  select * into r from public.document_requests where id = p_request_id;
  if not found then raise exception 'Solicitação não encontrada.'; end if;
  if p_status in ('nao_emitida', 'aguardando_cliente', 'aguardando_regularizacao')
     and nullif(trim(p_message), '') is null then
    raise exception 'Explique ao cliente o motivo desta situação.';
  end if;
  if p_status = 'documento_disponivel' and not exists (
       select 1 from public.documents d
        where d.id = r.document_id and d.current_version_id is not null
          and d.client_visible and not d.restricted and d.archived_at is null) then
    raise exception 'Não há documento com arquivo visível ao cliente vinculado a esta solicitação.';
  end if;
  perform public.request_set_status(r.id, p_status, p_message);
end $$;
revoke execute on function public.update_request_status(uuid, public.request_status, text) from public, anon;

-- -----------------------------------------------------------------------------
-- A tarefa de renovação conduz a solicitação
-- -----------------------------------------------------------------------------
create or replace function public.sync_requests_from_task()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r record; v_target public.request_status; v_msg text; v_internal boolean := false;
begin
  if new.status is not distinct from old.status then return null; end if;
  v_target := case new.status
    when 'em_andamento' then 'em_emissao'
    when 'aguardando_orgao' then 'em_emissao'
    when 'aguardando_condicao' then 'aguardando_regularizacao'
    when 'aguardando_pagamento' then 'aguardando_regularizacao'
    when 'aguardando_cliente' then 'aguardando_cliente'
    when 'concluida' then 'concluida'
    when 'nao_emitida' then 'em_analise'
    when 'cancelada' then 'em_analise'
    else null end;
  if v_target is null then return null; end if;

  v_msg := case new.status
    when 'concluida' then 'O documento foi emitido e já está disponível na sua biblioteca.'
    when 'aguardando_cliente' then 'A equipe precisa de uma informação sua. Verifique as mensagens.'
    when 'em_andamento' then 'A equipe iniciou a emissão do documento.'
    else null end;
  -- Falha/cancelamento da tarefa: a equipe avalia antes de responder ao cliente.
  v_internal := new.status in ('nao_emitida', 'cancelada');
  if v_internal then v_msg := 'Tarefa encerrada sem emissão: ' || coalesce(new.result_notes, '') || ' — responda ao cliente.'; end if;

  for r in select id, assignee_id, protocol, company_id from public.document_requests
            where task_id = new.id and not public.is_closed_request_status(status) loop
    perform public.request_set_status(r.id, v_target, v_msg, v_internal);
    if v_internal then
      perform public.notify_users(public.recipients_for(r.assignee_id), 'solicitacao_pendente',
        'Protocolo ' || r.protocol || ': emissão não realizada', v_msg,
        '/solicitacoes/' || r.id, r.company_id, null, new.id, 'reqfail:' || r.id || ':' || new.id);
    end if;
  end loop;
  return null;
end $$;

create trigger trg_tasks_sync_requests after update on public.renewal_tasks
  for each row execute function public.sync_requests_from_task();

-- -----------------------------------------------------------------------------
-- Mensagens: avisos e retomada automática
-- -----------------------------------------------------------------------------
create or replace function public.request_messages_after_insert()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r public.document_requests;
begin
  if new.kind <> 'mensagem' then return null; end if;
  select * into r from public.document_requests where id = new.request_id;
  if public.is_company_client(r.company_id) then
    if r.status = 'aguardando_cliente' then
      perform public.request_set_status(r.id, 'em_analise', 'Resposta do cliente recebida.');
    end if;
    perform public.notify_users(public.recipients_for(coalesce(r.assignee_id,
              (select internal_owner_id from public.companies where id = r.company_id))),
      'mensagem_cliente', 'Mensagem do cliente — ' || r.protocol, left(new.body, 140),
      '/solicitacoes/' || r.id, r.company_id, null, null, 'msg:' || new.id);
  elsif not new.internal and r.requested_by is not null then
    perform public.notify_users(array[r.requested_by], 'mensagem_equipe',
      'Nova mensagem da PRAGMATIC — ' || r.protocol, left(new.body, 140),
      '/solicitacoes/' || r.id, r.company_id, null, null, 'msg:' || new.id);
  end if;
  return null;
end $$;
create trigger trg_request_messages_after after insert on public.request_messages
  for each row execute function public.request_messages_after_insert();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.document_requests enable row level security;
alter table public.request_messages enable row level security;

create policy requests_select on public.document_requests for select to authenticated
  using (public.is_staff() or public.is_company_client(company_id));
create policy requests_update on public.document_requests for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
-- INSERT apenas via create_document_request; sem DELETE.

create policy messages_select on public.request_messages for select to authenticated
  using (
    (public.is_staff() and exists (select 1 from public.document_requests r where r.id = request_id))
    or (not internal and exists (select 1 from public.document_requests r
                                  where r.id = request_id and public.is_company_client(r.company_id))));
create policy messages_insert on public.request_messages for insert to authenticated
  with check (
    author_id = auth.uid() and kind = 'mensagem' and (
      (public.is_staff() and exists (select 1 from public.document_requests r where r.id = request_id))
      or (not internal and exists (select 1 from public.document_requests r
                                    where r.id = request_id and public.is_company_client(r.company_id)
                                      and not public.is_closed_request_status(r.status)))));

-- Contatos: o cliente mantém os contatos autorizados da própria empresa.
create policy contacts_client_select on public.company_contacts for select to authenticated
  using (public.is_company_client(company_id));
create policy contacts_client_write on public.company_contacts for all to authenticated
  using (public.is_company_client(company_id)) with check (public.is_company_client(company_id));

-- -----------------------------------------------------------------------------
-- Portal do cliente: funções que expõem apenas dados seguros
-- -----------------------------------------------------------------------------
create or replace function public.portal_companies()
returns table (id uuid, razao_social text, nome_fantasia text, cnpj text, municipio text, uf text,
               contract_status public.contract_status)
language sql stable security definer set search_path = public
as $$
  select c.id, c.razao_social, c.nome_fantasia, c.cnpj, c.municipio, c.uf::text, c.contract_status
    from public.companies c
    join public.company_users cu on cu.company_id = c.id and cu.user_id = auth.uid()
   where public.current_app_role() = 'cliente'
   order by c.razao_social
$$;

create or replace function public.portal_documents(p_company_id uuid)
returns table (id uuid, title text, category_name text, category_group public.category_group,
               issuer text, document_number text, issue_date date, expiry_date date,
               status public.document_status, version_id uuid, version_number int, storage_path text,
               file_name text, mime_type text, size_bytes bigint, updated_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select d.id, d.title, c.name, c.category_group, d.issuer, d.document_number, d.issue_date, d.expiry_date,
         d.status, v.id, v.version_number, v.storage_path, v.file_name, v.mime_type, v.size_bytes, v.uploaded_at
    from public.documents d
    join public.document_categories c on c.id = d.category_id
    join public.document_versions v on v.id = d.current_version_id
   where d.company_id = p_company_id
     and public.is_company_client(p_company_id)
     and d.client_visible and not d.restricted and d.archived_at is null
   order by c.sort_order, d.title
$$;

create or replace function public.portal_request_types()
returns table (id uuid, name text, category_group public.category_group)
language sql stable security definer set search_path = public
as $$
  select c.id, c.name, c.category_group from public.document_categories c
   where c.active and public.current_app_role() is not null
   order by c.sort_order, c.name
$$;

revoke execute on function public.portal_companies() from public, anon;
revoke execute on function public.portal_documents(uuid) from public, anon;
revoke execute on function public.portal_request_types() from public, anon;

-- Armazenamento: equipe por grupo; cliente apenas a versão atual visível.
create or replace function public.can_read_storage_object(p_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = public.storage_document_from_path(p_name)
       and p_name like d.company_id || '/' || d.id || '/%'
       and public.is_staff() and public.can_read_group(c.category_group))
  or exists (
    select 1 from public.documents d join public.document_versions v on v.id = d.current_version_id
     where d.id = public.storage_document_from_path(p_name)
       and v.storage_path = p_name
       and d.client_visible and not d.restricted and d.archived_at is null
       and public.is_company_client(d.company_id))
$$;

create or replace function public.log_file_access(p_version_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_action not in ('DOWNLOAD', 'VIEW') then raise exception 'Ação inválida.'; end if;
  if not exists (
    select 1 from public.document_versions v
      join public.documents d on d.id = v.document_id
      join public.document_categories c on c.id = d.category_id
     where v.id = p_version_id
       and ((public.is_staff() and public.can_read_group(c.category_group))
         or (d.current_version_id = v.id and d.client_visible and not d.restricted
             and d.archived_at is null and public.is_company_client(d.company_id)))) then
    raise exception 'Sem permissão para este arquivo.';
  end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, new_data)
  select auth.uid(), p_action, 'document_versions', v.id::text, d.company_id,
         jsonb_build_object('file_name', v.file_name, 'document_id', d.id, 'version_number', v.version_number,
                            'portal', public.current_app_role() = 'cliente')
    from public.document_versions v join public.documents d on d.id = v.document_id
   where v.id = p_version_id;
end $$;
revoke execute on function public.log_file_access(uuid, text) from public, anon;

-- -----------------------------------------------------------------------------
-- Visão interna das solicitações (equipe)
-- -----------------------------------------------------------------------------
create view public.v_requests with (security_invoker = true) as
select r.*,
       c.razao_social, c.cnpj,
       coalesce(cat.name, r.other_description) as document_label,
       cat.category_group,
       pa.full_name as assignee_name,
       pr.full_name as requester_name,
       pr.role      as requester_role,
       (not public.is_closed_request_status(r.status) and r.due_date is not null and r.due_date < public.app_today()) as is_overdue
  from public.document_requests r
  join public.companies c on c.id = r.company_id
  left join public.document_categories cat on cat.id = r.category_id
  left join public.profiles pa on pa.id = r.assignee_id
  left join public.profiles pr on pr.id = r.requested_by;

-- -----------------------------------------------------------------------------
-- Painel e pesquisa passam a incluir solicitações
-- -----------------------------------------------------------------------------
create or replace function public.dashboard_summary()
returns jsonb language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'companies_total',   (select count(*) from companies),
    'companies_active',  (select count(*) from companies where contract_status = 'ativo'),
    'documents_total',   (select count(*) from documents where archived_at is null),
    'documents_valid',   (select count(*) from documents where archived_at is null and status = 'valido'),
    'documents_expiring',(select count(*) from documents where archived_at is null and status in ('proximo_vencimento', 'renovacao_programada')),
    'documents_expired', (select count(*) from documents where archived_at is null and status in ('vencido', 'aguardando_emissao')),
    'documents_regularization', (select count(*) from documents where archived_at is null and status = 'aguardando_regularizacao'),
    'tasks_open',        (select count(*) from renewal_tasks where is_open_task_status(status)),
    'tasks_overdue',     (select count(*) from renewal_tasks where is_open_task_status(status) and due_date < app_today()),
    'tasks_done_30d',    (select count(*) from renewal_tasks where status = 'concluida' and completed_at > now() - interval '30 days'),
    'requests_open',     (select count(*) from document_requests where not is_closed_request_status(status)),
    'requests_unassigned', (select count(*) from document_requests where not is_closed_request_status(status) and assignee_id is null),
    'requests_done_30d', (select count(*) from document_requests where is_closed_request_status(status) and closed_at > now() - interval '30 days'),
    'requests_by_week',  (select coalesce(jsonb_agg(jsonb_build_object('week', to_char(w, 'DD/MM'), 'abertas', o, 'atendidas', d) order by w), '[]') from (
                            select w,
                                   (select count(*) from document_requests r where r.created_at >= w and r.created_at < w + interval '7 days') o,
                                   (select count(*) from document_requests r where r.closed_at >= w and r.closed_at < w + interval '7 days') d
                              from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') w) s),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from
                   (select status, count(*) n from documents where archived_at is null group by status) s),
    'by_category', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'total', n) order by n desc), '[]') from
                   (select cat.name, count(*) n from documents d join document_categories cat on cat.id = d.category_id
                     where d.archived_at is null group by cat.name order by n desc limit 10) s),
    'top_pending_companies', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', razao_social, 'total', n) order by n desc), '[]') from
                   (select c.id, c.razao_social, count(*) n from documents d join companies c on c.id = d.company_id
                     where d.archived_at is null and d.status not in ('valido', 'dispensado', 'renovado')
                     group by c.id, c.razao_social order by n desc limit 8) s),
    'productivity', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(name, 'Sem responsável'), 'done', done, 'open', open) order by done desc), '[]') from
                   (select p.full_name name,
                           count(*) filter (where t.status = 'concluida' and t.completed_at > now() - interval '30 days') done,
                           count(*) filter (where is_open_task_status(t.status)) open
                      from renewal_tasks t left join profiles p on p.id = coalesce(t.completed_by, t.assignee_id)
                     group by p.full_name) s where done + open > 0),
    'last_job', (select to_jsonb(j) from (select started_at, finished_at, result, error from job_runs
                  where job = 'renewal_check' order by started_at desc limit 1) j)
  )
$$;

create or replace function public.global_search(q text)
returns jsonb language plpgsql stable security invoker set search_path = public
as $$
declare
  term text := '%' || trim(q) || '%';
  digits text := public.only_digits(q);
begin
  if length(trim(coalesce(q, ''))) < 2 or not public.is_staff() then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'companies', (select coalesce(jsonb_agg(x), '[]') from (
        select id, razao_social, nome_fantasia, cnpj, responsavel_nome from companies
         where razao_social ilike term or nome_fantasia ilike term or responsavel_nome ilike term
            or (length(digits) >= 3 and (cnpj like '%' || digits || '%'
                or only_digits(telefone) like '%' || digits || '%'
                or only_digits(whatsapp) like '%' || digits || '%'))
         order by razao_social limit 8) x),
    'documents', (select coalesce(jsonb_agg(x), '[]') from (
        select id, title, category_name, razao_social, status, expiry_date from v_documents
         where archived_at is null and (title ilike term or category_name ilike term or razao_social ilike term
            or nome_fantasia ilike term or document_number ilike term)
         order by expiry_date nulls last limit 10) x),
    'tasks', (select coalesce(jsonb_agg(x), '[]') from (
        select id, document_title, razao_social, status, due_date from v_tasks
         where is_open_task_status(status) and (document_title ilike term or razao_social ilike term)
         order by due_date limit 8) x),
    'requests', (select coalesce(jsonb_agg(x), '[]') from (
        select id, protocol, document_label, razao_social, status, created_at from v_requests
         where protocol ilike term or razao_social ilike term or document_label ilike term or requester_name ilike term
         order by created_at desc limit 8) x)
  );
end $$;
revoke execute on function public.dashboard_summary() from public, anon;
revoke execute on function public.global_search(text) from public, anon;

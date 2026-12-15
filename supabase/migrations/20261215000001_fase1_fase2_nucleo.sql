-- =============================================================================
-- PRAGMATIC GESTÃO — Fases 1 e 2
-- Empresas, gestão documental versionada, regras de renovação, tarefas
-- automáticas, notificações, auditoria e rotina diária (pg_cron).
--
-- Princípios:
--   * Nenhum arquivo é sobrescrito: cada emissão é uma nova linha em
--     document_versions; as anteriores ficam arquivadas (is_current = false).
--   * Versões só são criadas pela função add_document_version (SECURITY DEFINER),
--     nunca por INSERT direto: o histórico não pode ser editado pelo cliente.
--   * A rotina diária é idempotente: índice único (document_id, cycle_expiry_date)
--     impede tarefas duplicadas para o mesmo ciclo de vencimento.
--   * RLS em todas as tabelas. Bucket de arquivos privado.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.app_role as enum
  ('admin', 'contabil', 'fiscal', 'legalizacao', 'atendimento', 'cliente');

create type public.category_group as enum
  ('societario', 'fiscal', 'municipal', 'profissional', 'contabil', 'outros');

create type public.renewal_mode as enum
  ('antecipada', 'apos_vencimento', 'condicional', 'sem_renovacao');

create type public.document_status as enum
  ('valido', 'proximo_vencimento', 'renovacao_programada', 'aguardando_emissao',
   'aguardando_regularizacao', 'vencido', 'renovado', 'suspenso', 'dispensado');

create type public.task_status as enum
  ('pendente', 'aguardando_condicao', 'em_andamento', 'aguardando_cliente',
   'aguardando_orgao', 'aguardando_pagamento', 'concluida', 'nao_emitida', 'cancelada');

create type public.task_priority as enum ('baixa', 'media', 'alta', 'urgente');

create type public.contract_status as enum ('ativo', 'suspenso', 'encerrado');

-- -----------------------------------------------------------------------------
-- Utilitários
-- -----------------------------------------------------------------------------
-- "Hoje" no fuso de Brasília, independente do fuso do servidor.
create or replace function public.app_today()
returns date language sql stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function public.only_digits(t text)
returns text language sql immutable
as $$ select regexp_replace(coalesce(t, ''), '\D', '', 'g') $$;

-- Validação de dígitos verificadores do CNPJ (14 dígitos, já sem máscara).
create or replace function public.is_valid_cnpj(c text)
returns boolean language plpgsql immutable
as $$
declare
  w1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  w2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int; r int; d1 int; d2 int; i int;
begin
  if c is null or c !~ '^\d{14}$' or c ~ '^(\d)\1{13}$' then return false; end if;
  s := 0;
  for i in 1..12 loop s := s + substr(c, i, 1)::int * w1[i]; end loop;
  r := s % 11; d1 := case when r < 2 then 0 else 11 - r end;
  s := 0;
  for i in 1..13 loop s := s + substr(c, i, 1)::int * w2[i]; end loop;
  r := s % 11; d2 := case when r < 2 then 0 else 11 - r end;
  return substr(c, 13, 1)::int = d1 and substr(c, 14, 1)::int = d2;
end $$;

create or replace function public.set_updated_at()
returns trigger language plpgsql
as $$ begin new.updated_at := now(); return new; end $$;

-- -----------------------------------------------------------------------------
-- Perfis (1:1 com auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  email       text not null,
  phone       text,
  role        public.app_role not null default 'cliente',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Cria o perfil automaticamente. O papel vem de raw_app_meta_data (só a
-- service_role consegue gravar ali). O primeiro usuário do sistema vira admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_role public.app_role;
begin
  if not exists (select 1 from public.profiles where role = 'admin') then
    v_role := 'admin';
  else
    v_role := coalesce(nullif(new.raw_app_meta_data ->> 'role', '')::public.app_role, 'cliente');
  end if;
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          v_role);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Funções de autorização (usadas nas políticas RLS)
-- -----------------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.app_role language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() and active $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_app_role() <> 'cliente', false) $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_app_role() = 'admin', false) $$;

create or replace function public.can_manage_companies()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_app_role() in ('admin', 'contabil', 'legalizacao'), false) $$;

-- Impede que um usuário altere o próprio papel ou se reative.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (new.role is distinct from old.role or new.active is distinct from old.active
      or new.email is distinct from old.email)
     and not public.is_admin() and auth.uid() is not null then
    raise exception 'Somente administradores podem alterar papel, e-mail ou situação do usuário.';
  end if;
  if new.id = auth.uid() and old.role = 'admin' and new.role <> 'admin'
     and (select count(*) from public.profiles where role = 'admin' and active) <= 1 then
    raise exception 'O sistema precisa de ao menos um administrador ativo.';
  end if;
  return new;
end $$;
create trigger trg_profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- -----------------------------------------------------------------------------
-- Acesso por perfil a grupos de documentos
-- -----------------------------------------------------------------------------
create table public.role_category_access (
  role            public.app_role not null,
  category_group  public.category_group not null,
  can_read        boolean not null default true,
  can_write       boolean not null default false,
  primary key (role, category_group),
  check (role <> 'cliente')
);

create or replace function public.can_read_group(g public.category_group)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.is_admin() or exists (
    select 1 from public.role_category_access a
    where a.role = public.current_app_role() and a.category_group = g and a.can_read)
$$;

create or replace function public.can_write_group(g public.category_group)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.is_admin() or exists (
    select 1 from public.role_category_access a
    where a.role = public.current_app_role() and a.category_group = g and a.can_write)
$$;

-- -----------------------------------------------------------------------------
-- Empresas
-- -----------------------------------------------------------------------------
create table public.companies (
  id                   uuid primary key default gen_random_uuid(),
  razao_social         text not null check (length(trim(razao_social)) > 1),
  nome_fantasia        text,
  cnpj                 text not null unique
                       check (public.is_valid_cnpj(cnpj)),
  inscricao_estadual   text,
  inscricao_municipal  text,
  natureza_juridica    text,
  porte                text,
  regime_tributario    text,
  cnae_principal       text,
  cnaes_secundarios    text[] not null default '{}',
  cep                  text,
  logradouro           text,
  numero               text,
  complemento          text,
  bairro               text,
  municipio            text,
  uf                   char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  telefone             text,
  whatsapp             text,
  email                text,
  responsavel_nome     text,
  responsavel_tecnico  text,
  socios               jsonb not null default '[]'::jsonb,  -- [{nome, cpf, qualificacao, participacao}]
  internal_owner_id    uuid references public.profiles (id) on delete set null,
  contract_status      public.contract_status not null default 'ativo',
  service_start_date   date,
  internal_notes       text,
  is_demo              boolean not null default false,       -- dados de demonstração identificados
  created_by           uuid references public.profiles (id) default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index companies_razao_trgm on public.companies using gin (razao_social extensions.gin_trgm_ops);
create index companies_fantasia_trgm on public.companies using gin (nome_fantasia extensions.gin_trgm_ops);
create index companies_resp_trgm on public.companies using gin (responsavel_nome extensions.gin_trgm_ops);
create index companies_owner_idx on public.companies (internal_owner_id);
create trigger trg_companies_updated before update on public.companies
  for each row execute function public.set_updated_at();

create table public.company_contacts (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  name                 text not null,
  role_title           text,
  phone                text,
  whatsapp             text,
  email                text,
  is_primary           boolean not null default false,
  whatsapp_authorized  boolean not null default false,  -- autorizado a receber documentos
  notes                text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index company_contacts_company_idx on public.company_contacts (company_id);
create unique index company_contacts_one_primary on public.company_contacts (company_id) where is_primary;
create trigger trg_contacts_updated before update on public.company_contacts
  for each row execute function public.set_updated_at();

-- Vínculo de usuários-cliente às empresas (autorização expressa da administração).
create table public.company_users (
  company_id          uuid not null references public.companies (id) on delete cascade,
  user_id             uuid not null references public.profiles (id) on delete cascade,
  authorization_note  text not null,   -- quem autorizou e como (ex.: "e-mail do sócio de 10/12/2026")
  granted_by          uuid references public.profiles (id) default auth.uid(),
  granted_at          timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index company_users_user_idx on public.company_users (user_id);

create or replace function public.is_company_client(cid uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.current_app_role() = 'cliente' and exists (
    select 1 from public.company_users cu where cu.company_id = cid and cu.user_id = auth.uid())
$$;

-- -----------------------------------------------------------------------------
-- Categorias e regras de renovação
-- -----------------------------------------------------------------------------
create table public.document_categories (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null unique,
  category_group     public.category_group not null,
  description        text,
  requires_expiry    boolean not null default false,
  is_certificate     boolean not null default false,  -- aparece na aba "Certidões"
  is_license         boolean not null default false,  -- aparece na aba "Licenças e alvarás"
  default_issuer     text,
  issuer_portal_url  text,
  sort_order         int not null default 100,
  active             boolean not null default true,
  is_system          boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger trg_categories_updated before update on public.document_categories
  for each row execute function public.set_updated_at();

-- Regra global por categoria. Cada documento pode sobrescrever (colunas em documents).
create table public.document_renewal_rules (
  id                     uuid primary key default gen_random_uuid(),
  category_id            uuid not null unique references public.document_categories (id) on delete cascade,
  renewal_mode           public.renewal_mode not null default 'sem_renovacao',
  lead_days              int not null default 7 check (lead_days between 0 and 365),
  alert_days             int not null default 30 check (alert_days between 0 and 365),
  completion_days        int not null default 3 check (completion_days between 0 and 90),
  condition_description  text,
  instructions           text,
  default_assignee_id    uuid references public.profiles (id) on delete set null,
  updated_at             timestamptz not null default now()
);
create trigger trg_rules_updated before update on public.document_renewal_rules
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Documentos e versões
-- -----------------------------------------------------------------------------
create table public.documents (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete restrict,
  category_id          uuid not null references public.document_categories (id) on delete restrict,
  title                text not null check (length(trim(title)) > 1),
  description          text,
  issuer               text,
  document_number      text,
  issue_date           date,
  expiry_date          date,
  status               public.document_status not null default 'valido',
  status_override      public.document_status
                       check (status_override is null or status_override in ('suspenso', 'dispensado')),
  renewal_mode         public.renewal_mode not null,          -- REGRA DE RENOVAÇÃO (obrigatória)
  lead_days            int check (lead_days between 0 and 365),   -- null = usa a regra da categoria
  alert_days           int check (alert_days between 0 and 365),  -- null = usa a regra da categoria
  renewal_condition    text,
  condition_met        boolean not null default false,
  renewal_assignee_id  uuid references public.profiles (id) on delete set null,
  current_version_id   uuid,
  client_visible       boolean not null default true,
  restricted           boolean not null default false,
  notes                text,                                  -- observações internas
  created_by           uuid references public.profiles (id) default auth.uid(),
  updated_by           uuid references public.profiles (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  archived_at          timestamptz,
  check (renewal_mode <> 'condicional' or nullif(trim(renewal_condition), '') is not null),
  check (expiry_date is null or issue_date is null or expiry_date >= issue_date)
);
create index documents_company_idx on public.documents (company_id);
create index documents_category_idx on public.documents (category_id);
create index documents_status_idx on public.documents (status) where archived_at is null;
create index documents_expiry_idx on public.documents (expiry_date) where archived_at is null;
create index documents_title_trgm on public.documents using gin (title extensions.gin_trgm_ops);

create table public.document_versions (
  id               uuid primary key default gen_random_uuid(),
  document_id      uuid not null references public.documents (id) on delete restrict,
  version_number   int not null,
  storage_path     text not null unique,
  file_name        text not null,
  mime_type        text,
  size_bytes       bigint check (size_bytes >= 0),
  issue_date       date,
  expiry_date      date,
  document_number  text,
  notes            text,
  is_current       boolean not null default true,
  superseded_at    timestamptz,
  superseded_by    uuid references public.document_versions (id),
  uploaded_by      uuid references public.profiles (id),
  uploaded_at      timestamptz not null default now(),
  unique (document_id, version_number)
);
create unique index document_versions_one_current on public.document_versions (document_id) where is_current;

alter table public.documents
  add constraint documents_current_version_fk
  foreign key (current_version_id) references public.document_versions (id);

-- -----------------------------------------------------------------------------
-- Tarefas de renovação
-- -----------------------------------------------------------------------------
create table public.renewal_tasks (
  id                    uuid primary key default gen_random_uuid(),
  document_id           uuid not null references public.documents (id) on delete restrict,
  company_id            uuid not null references public.companies (id) on delete restrict,
  origin                text not null default 'automatica' check (origin in ('automatica', 'manual')),
  cycle_expiry_date     date,          -- vencimento que originou a tarefa (chave de idempotência)
  renewal_mode          public.renewal_mode not null,
  status                public.task_status not null default 'pendente',
  priority              public.task_priority not null default 'media',
  assignee_id           uuid references public.profiles (id) on delete set null,
  opens_on              date not null default public.app_today(),
  due_date              date not null,
  instructions          text,
  result_notes          text,
  resulting_version_id  uuid references public.document_versions (id),
  completed_at          timestamptz,
  completed_by          uuid references public.profiles (id),
  created_by            uuid references public.profiles (id) default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (due_date >= opens_on)
);
-- Idempotência: uma única tarefa automática por documento e ciclo de vencimento.
create unique index renewal_tasks_cycle_uniq on public.renewal_tasks (document_id, cycle_expiry_date)
  where origin = 'automatica';
create index renewal_tasks_status_idx on public.renewal_tasks (status);
create index renewal_tasks_assignee_idx on public.renewal_tasks (assignee_id);
create index renewal_tasks_company_idx on public.renewal_tasks (company_id);
create trigger trg_tasks_updated before update on public.renewal_tasks
  for each row execute function public.set_updated_at();

create table public.task_events (
  id           bigint generated always as identity primary key,
  task_id      uuid not null references public.renewal_tasks (id) on delete cascade,
  actor_id     uuid references public.profiles (id) default auth.uid(),
  event        text not null,   -- criada | status | responsavel | nota | versao_anexada | condicao
  from_status  public.task_status,
  to_status    public.task_status,
  note         text,
  created_at   timestamptz not null default now()
);
create index task_events_task_idx on public.task_events (task_id);

create or replace function public.is_open_task_status(s public.task_status)
returns boolean language sql immutable
as $$ select s not in ('concluida', 'nao_emitida', 'cancelada') $$;

-- -----------------------------------------------------------------------------
-- Notificações, auditoria, configurações e execuções de rotinas
-- -----------------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null,
  title        text not null,
  body         text,
  link         text,
  company_id   uuid references public.companies (id) on delete cascade,
  document_id  uuid references public.documents (id) on delete cascade,
  task_id      uuid references public.renewal_tasks (id) on delete cascade,
  dedup_key    text unique,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read_at);

create table public.audit_logs (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid,             -- null = rotina do sistema
  action       text not null,    -- INSERT | UPDATE | DELETE | DOWNLOAD | VIEW | ...
  table_name   text not null,
  record_id    text,
  company_id   uuid,
  old_data     jsonb,
  new_data     jsonb,
  context      text
);
create index audit_logs_company_idx on public.audit_logs (company_id, occurred_at desc);
create index audit_logs_table_idx on public.audit_logs (table_name, record_id);
create index audit_logs_time_idx on public.audit_logs (occurred_at desc);

create table public.system_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid references public.profiles (id) default auth.uid(),
  updated_at  timestamptz not null default now()
);
create trigger trg_settings_updated before update on public.system_settings
  for each row execute function public.set_updated_at();

create table public.job_runs (
  id           bigint generated always as identity primary key,
  job          text not null,
  triggered_by uuid,          -- null = agendamento automático
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  result       jsonb,
  error        text
);
create index job_runs_job_idx on public.job_runs (job, started_at desc);

-- -----------------------------------------------------------------------------
-- Auditoria genérica (grava apenas os campos alterados)
-- -----------------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  ign text[] := array['updated_at', 'updated_by'];
  o_diff jsonb; n_diff jsonb;
  v_company uuid;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, o -> key), jsonb_object_agg(key, value)
      into o_diff, n_diff
      from jsonb_each(n)
     where not (key = any (ign)) and (o -> key) is distinct from value;
    if n_diff is null then return null; end if;   -- nada relevante mudou
    o := o_diff; n := n_diff;
  end if;

  v_company := case
    when tg_table_name = 'companies' then (r ->> 'id')::uuid
    when r ? 'company_id' then (r ->> 'company_id')::uuid
  end;

  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce(r ->> 'id', (r ->> 'company_id') || ':' || (r ->> 'user_id'), r ->> 'key'),
          v_company, o, n);
  return null;
end $$;

-- document_versions não tem company_id: tratamos à parte.
create or replace function public.audit_version_trigger()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, new_data, old_data)
  select auth.uid(), tg_op, 'document_versions', new.id::text, d.company_id,
         case when tg_op = 'INSERT' then jsonb_build_object(
           'document_id', new.document_id, 'version_number', new.version_number,
           'file_name', new.file_name, 'issue_date', new.issue_date, 'expiry_date', new.expiry_date)
         else jsonb_build_object('is_current', new.is_current, 'superseded_by', new.superseded_by) end,
         case when tg_op = 'UPDATE' then jsonb_build_object('is_current', old.is_current) end
    from public.documents d where d.id = new.document_id;
  return null;
end $$;

create trigger audit_companies after insert or update or delete on public.companies
  for each row execute function public.audit_trigger();
create trigger audit_contacts after insert or update or delete on public.company_contacts
  for each row execute function public.audit_trigger();
create trigger audit_company_users after insert or update or delete on public.company_users
  for each row execute function public.audit_trigger();
create trigger audit_documents after insert or update or delete on public.documents
  for each row execute function public.audit_trigger();
create trigger audit_versions after insert or update on public.document_versions
  for each row execute function public.audit_version_trigger();
create trigger audit_tasks after insert or update or delete on public.renewal_tasks
  for each row execute function public.audit_trigger();
create trigger audit_categories after insert or update or delete on public.document_categories
  for each row execute function public.audit_trigger();
create trigger audit_rules after insert or update or delete on public.document_renewal_rules
  for each row execute function public.audit_trigger();
create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();
create trigger audit_role_access after insert or update or delete on public.role_category_access
  for each row execute function public.audit_trigger();
create trigger audit_settings after insert or update or delete on public.system_settings
  for each row execute function public.audit_trigger();

-- -----------------------------------------------------------------------------
-- Situação do documento (calculada a cada gravação e pela rotina diária)
-- -----------------------------------------------------------------------------
create or replace function public.compute_document_status(
  p_override public.document_status,
  p_expiry date,
  p_mode public.renewal_mode,
  p_condition_met boolean,
  p_lead int,
  p_alert int,
  p_open_task_status public.task_status,
  p_today date)
returns public.document_status language plpgsql immutable
as $$
begin
  if p_override is not null then return p_override; end if;
  if p_expiry is null then return 'valido'; end if;

  if p_open_task_status is not null then
    if p_open_task_status in ('aguardando_condicao', 'aguardando_pagamento')
       or (p_mode = 'condicional' and not p_condition_met) then
      return 'aguardando_regularizacao';
    end if;
    if p_expiry < p_today then return 'aguardando_emissao'; end if;
    return 'renovacao_programada';
  end if;

  if p_expiry < p_today then return 'vencido'; end if;
  if p_expiry - p_today <= greatest(p_lead, p_alert) then return 'proximo_vencimento'; end if;
  return 'valido';
end $$;

create or replace function public.documents_before_write()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_lead int; v_alert int; v_task public.task_status;
begin
  select coalesce(new.lead_days, r.lead_days, 7), coalesce(new.alert_days, r.alert_days, 30)
    into v_lead, v_alert
    from (select 1) x
    left join public.document_renewal_rules r on r.category_id = new.category_id;

  if tg_op = 'UPDATE' then
    select t.status into v_task
      from public.renewal_tasks t
     where t.document_id = new.id and public.is_open_task_status(t.status)
     order by t.created_at desc limit 1;
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;

  new.status := public.compute_document_status(
    new.status_override, new.expiry_date, new.renewal_mode, new.condition_met,
    v_lead, v_alert, v_task, public.app_today());
  return new;
end $$;

create trigger trg_documents_before before insert or update on public.documents
  for each row execute function public.documents_before_write();
create trigger trg_documents_updated before update on public.documents
  for each row execute function public.set_updated_at();

-- Recalcula a situação de um documento (o trigger BEFORE faz o cálculo).
create or replace function public.refresh_document_status(p_document_id uuid)
returns void language sql security definer set search_path = public
as $$ update public.documents set status = status where id = p_document_id $$;

-- -----------------------------------------------------------------------------
-- Notificações (com deduplicação)
-- -----------------------------------------------------------------------------
create or replace function public.notify_users(
  p_users uuid[], p_kind text, p_title text, p_body text, p_link text,
  p_company uuid, p_document uuid, p_task uuid, p_dedup text)
returns int language plpgsql security definer set search_path = public
as $$
declare n int;
begin
  insert into public.notifications (user_id, kind, title, body, link, company_id, document_id, task_id, dedup_key)
  select u, p_kind, p_title, p_body, p_link, p_company, p_document, p_task,
         case when p_dedup is null then null else p_dedup || ':' || u end
    from unnest(p_users) u
    join public.profiles p on p.id = u and p.active
  on conflict (dedup_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Destinatários padrão: responsável indicado; se não houver, administradores ativos.
create or replace function public.recipients_for(p_user uuid)
returns uuid[] language sql stable security definer set search_path = public
as $$
  select case
    when p_user is not null and exists (select 1 from public.profiles where id = p_user and active)
      then array[p_user]
    else coalesce((select array_agg(id) from public.profiles where role = 'admin' and active), '{}')
  end
$$;

-- -----------------------------------------------------------------------------
-- Tarefas: validações, histórico e reflexo na situação do documento
-- -----------------------------------------------------------------------------
create or replace function public.renewal_tasks_before_write()
returns trigger language plpgsql security definer set search_path = public
as $$
declare d public.documents;
begin
  select * into d from public.documents where id = new.document_id;
  new.company_id := d.company_id;

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    -- Renovação condicional: a tarefa só é liberada quando a condição for atendida.
    if new.renewal_mode = 'condicional' and not d.condition_met
       and new.status in ('pendente', 'em_andamento') then
      new.status := 'aguardando_condicao';
    end if;
    -- Renovação após vencimento: emissão bloqueada antes do vencimento.
    if new.renewal_mode = 'apos_vencimento' and new.status in ('em_andamento', 'concluida')
       and d.expiry_date is not null and public.app_today() <= d.expiry_date
       and new.cycle_expiry_date is not null then
      raise exception 'Este documento só pode ser renovado após o vencimento (%).',
        to_char(d.expiry_date, 'DD/MM/YYYY');
    end if;
    if new.status = 'concluida' and new.resulting_version_id is null then
      raise exception 'Para concluir a tarefa, anexe o documento emitido (nova versão).';
    end if;
    if new.status in ('nao_emitida', 'cancelada') and nullif(trim(new.result_notes), '') is null then
      raise exception 'Informe o motivo no campo de resultado.';
    end if;
    if not public.is_open_task_status(new.status) then
      new.completed_at := coalesce(new.completed_at, now());
      new.completed_by := coalesce(new.completed_by, auth.uid());
    else
      new.completed_at := null;
      new.completed_by := null;
    end if;
  end if;
  return new;
end $$;

create trigger trg_tasks_before before insert or update on public.renewal_tasks
  for each row execute function public.renewal_tasks_before_write();

create or replace function public.renewal_tasks_after_write()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_events (task_id, actor_id, event, to_status, note)
    values (new.id, auth.uid(), 'criada', new.status,
            case when new.origin = 'automatica' then 'Tarefa criada pela rotina de vencimentos.' end);
  else
    if new.status is distinct from old.status then
      insert into public.task_events (task_id, actor_id, event, from_status, to_status, note)
      values (new.id, auth.uid(), 'status', old.status, new.status, new.result_notes);
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      insert into public.task_events (task_id, actor_id, event, note)
      values (new.id, auth.uid(), 'responsavel',
              coalesce((select full_name from public.profiles where id = new.assignee_id), 'Sem responsável'));
      if new.assignee_id is not null and new.assignee_id is distinct from auth.uid() then
        perform public.notify_users(array[new.assignee_id], 'tarefa_atribuida',
          'Tarefa atribuída a você',
          (select title from public.documents where id = new.document_id),
          '/tarefas/' || new.id, new.company_id, new.document_id, new.id,
          'atrib:' || new.id || ':' || new.assignee_id);
      end if;
    end if;
  end if;
  perform public.refresh_document_status(new.document_id);
  return null;
end $$;

create trigger trg_tasks_after after insert or update on public.renewal_tasks
  for each row execute function public.renewal_tasks_after_write();

-- -----------------------------------------------------------------------------
-- RPC: anexar nova versão (nunca sobrescreve a anterior)
-- -----------------------------------------------------------------------------
create or replace function public.add_document_version(
  p_document_id uuid,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_issue_date date,
  p_expiry_date date,
  p_document_number text default null,
  p_notes text default null,
  p_task_id uuid default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  d public.documents;
  g public.category_group;
  v_req_expiry boolean;
  v_prev uuid;
  v_new uuid;
  v_num int;
  v_ext text := lower(substring(p_file_name from '\.([A-Za-z0-9]+)$'));
  v_allowed text[];
begin
  select * into d from public.documents where id = p_document_id for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  select c.category_group, c.requires_expiry into g, v_req_expiry
    from public.document_categories c where c.id = d.category_id;

  if not public.is_staff() or not public.can_write_group(g) then
    raise exception 'Sem permissão para anexar documentos desta categoria.';
  end if;
  if d.archived_at is not null then raise exception 'Documento arquivado.'; end if;

  -- O arquivo precisa estar no bucket privado, na pasta da empresa/documento.
  if p_storage_path not like d.company_id || '/' || d.id || '/%' then
    raise exception 'Caminho de arquivo inválido para este documento.';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = p_storage_path) then
    raise exception 'Arquivo não encontrado no armazenamento. Refaça o upload.';
  end if;

  select array(select jsonb_array_elements_text(value)) into v_allowed
    from public.system_settings where key = 'allowed_extensions';
  if coalesce((select (value)::text::boolean from public.system_settings where key = 'allow_zip'), false) then
    v_allowed := v_allowed || array['zip'];
  end if;
  if v_ext is null or not (v_ext = any (v_allowed)) then
    raise exception 'Formato de arquivo não permitido: %.', coalesce(v_ext, 'sem extensão');
  end if;

  -- Renovação somente após o vencimento: não aceita nova emissão antes da data.
  if d.renewal_mode = 'apos_vencimento' and d.expiry_date is not null
     and public.app_today() <= d.expiry_date then
    raise exception 'Regra "renovação após vencimento": a nova emissão só é aceita a partir de %.',
      to_char(d.expiry_date + 1, 'DD/MM/YYYY');
  end if;

  if v_req_expiry and p_expiry_date is null then
    raise exception 'Esta categoria exige data de vencimento.';
  end if;
  if p_expiry_date is not null and p_issue_date is not null and p_expiry_date < p_issue_date then
    raise exception 'O vencimento não pode ser anterior à emissão.';
  end if;

  select coalesce(max(version_number), 0) + 1 into v_num
    from public.document_versions where document_id = d.id;
  select id into v_prev from public.document_versions where document_id = d.id and is_current;

  if v_prev is not null then
    update public.document_versions set is_current = false, superseded_at = now() where id = v_prev;
  end if;

  insert into public.document_versions (document_id, version_number, storage_path, file_name, mime_type,
    size_bytes, issue_date, expiry_date, document_number, notes, is_current, uploaded_by)
  values (d.id, v_num, p_storage_path, p_file_name, p_mime_type, p_size_bytes, p_issue_date,
    p_expiry_date, coalesce(p_document_number, d.document_number), p_notes, true, auth.uid())
  returning id into v_new;

  if v_prev is not null then
    update public.document_versions set superseded_by = v_new where id = v_prev;
  end if;

  -- Tarefas abertas deste documento são concluídas com a nova versão.
  update public.renewal_tasks
     set status = 'concluida', resulting_version_id = v_new,
         result_notes = coalesce(nullif(trim(result_notes), ''), 'Documento renovado — versão ' || v_num || ' anexada.')
   where document_id = d.id and public.is_open_task_status(status);

  if p_task_id is not null then
    insert into public.task_events (task_id, actor_id, event, note)
    values (p_task_id, auth.uid(), 'versao_anexada', 'Versão ' || v_num || ' — ' || p_file_name);
  end if;

  update public.documents
     set current_version_id = v_new,
         issue_date = p_issue_date,
         expiry_date = p_expiry_date,
         document_number = coalesce(p_document_number, document_number),
         condition_met = false   -- novo ciclo: condição volta a ser exigida
   where id = d.id;

  return v_new;
end $$;

-- -----------------------------------------------------------------------------
-- RPC: marcar condição de renovação como atendida (libera a tarefa)
-- -----------------------------------------------------------------------------
create or replace function public.set_renewal_condition(p_document_id uuid, p_met boolean, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
declare d public.documents; g public.category_group; t record;
begin
  select * into d from public.documents where id = p_document_id for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  select category_group into g from public.document_categories where id = d.category_id;
  if not public.can_write_group(g) then raise exception 'Sem permissão.'; end if;
  if d.renewal_mode <> 'condicional' then raise exception 'O documento não usa renovação condicional.'; end if;
  if nullif(trim(p_note), '') is null then raise exception 'Descreva como a condição foi verificada.'; end if;

  update public.documents set condition_met = p_met where id = d.id;

  for t in select id, status from public.renewal_tasks
            where document_id = d.id and public.is_open_task_status(status) loop
    insert into public.task_events (task_id, actor_id, event, note)
    values (t.id, auth.uid(), 'condicao',
            case when p_met then 'Condição atendida: ' else 'Condição pendente: ' end || p_note);
    if p_met and t.status = 'aguardando_condicao' then
      update public.renewal_tasks set status = 'pendente' where id = t.id;
    elsif not p_met and t.status in ('pendente', 'em_andamento') then
      update public.renewal_tasks set status = 'aguardando_condicao' where id = t.id;
    end if;
  end loop;
  perform public.refresh_document_status(d.id);
end $$;

-- -----------------------------------------------------------------------------
-- RPC: registro de acesso a arquivo (visualização/download) para auditoria
-- -----------------------------------------------------------------------------
create or replace function public.log_file_access(p_version_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_action not in ('DOWNLOAD', 'VIEW') then raise exception 'Ação inválida.'; end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, new_data)
  select auth.uid(), p_action, 'document_versions', v.id::text, d.company_id,
         jsonb_build_object('file_name', v.file_name, 'document_id', d.id, 'version_number', v.version_number)
    from public.document_versions v join public.documents d on d.id = v.document_id
   where v.id = p_version_id;
end $$;

-- -----------------------------------------------------------------------------
-- ROTINA DIÁRIA DE VENCIMENTOS (idempotente)
-- -----------------------------------------------------------------------------
create or replace function public.run_daily_renewal_check()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_today date := public.app_today();
  v_run bigint;
  r record;
  v_task uuid;
  v_tasks int := 0;
  v_notifs int := 0;
  v_status int := 0;
  v_opens date;
  v_due date;
  v_prio public.task_priority;
  v_result jsonb;
begin
  -- Executa pelo agendador (sem usuário) ou por um membro da equipe.
  if auth.uid() is not null and not public.is_staff() then
    raise exception 'Acesso negado.';
  end if;

  insert into public.job_runs (job, triggered_by) values ('renewal_check', auth.uid()) returning id into v_run;

  for r in
    select d.id, d.company_id, d.title, d.expiry_date, d.renewal_mode, d.condition_met,
           d.renewal_condition,
           coalesce(d.lead_days, rr.lead_days, 7)        as lead,
           coalesce(d.alert_days, rr.alert_days, 30)     as alert,
           coalesce(rr.completion_days, 3)               as completion,
           coalesce(d.renewal_assignee_id, rr.default_assignee_id, c.internal_owner_id) as assignee,
           rr.instructions, cat.issuer_portal_url, c.razao_social
      from public.documents d
      join public.companies c on c.id = d.company_id
      join public.document_categories cat on cat.id = d.category_id
      left join public.document_renewal_rules rr on rr.category_id = d.category_id
     where d.archived_at is null
       and d.status_override is null
       and d.expiry_date is not null
       and c.contract_status = 'ativo'
  loop
    v_task := null;
    v_opens := null;

    if r.renewal_mode in ('antecipada', 'condicional') and v_today >= r.expiry_date - r.lead then
      v_opens := r.expiry_date - r.lead;
      v_due := greatest(r.expiry_date - 1, v_opens);
    elsif r.renewal_mode = 'apos_vencimento' and v_today > r.expiry_date then
      v_opens := r.expiry_date + 1;
      v_due := v_opens + r.completion;
    end if;

    if v_opens is not null then
      v_prio := case
        when r.expiry_date < v_today then 'urgente'
        when r.expiry_date - v_today <= 3 then 'alta'
        else 'media' end;

      insert into public.renewal_tasks (document_id, company_id, origin, cycle_expiry_date, renewal_mode,
        status, priority, assignee_id, opens_on, due_date, instructions, created_by)
      values (r.id, r.company_id, 'automatica', r.expiry_date, r.renewal_mode,
        case when r.renewal_mode = 'condicional' and not r.condition_met then 'aguardando_condicao'
             else 'pendente' end::public.task_status,
        v_prio, r.assignee, v_opens, v_due,
        concat_ws(E'\n',
          r.instructions,
          case when r.renewal_mode = 'condicional' then 'Condição: ' || r.renewal_condition end,
          case when r.issuer_portal_url is not null then 'Portal: ' || r.issuer_portal_url end),
        null)
      on conflict (document_id, cycle_expiry_date) where origin = 'automatica' do nothing
      returning id into v_task;

      if v_task is not null then
        v_tasks := v_tasks + 1;
        v_notifs := v_notifs + public.notify_users(public.recipients_for(r.assignee), 'tarefa_criada',
          'Renovação: ' || r.title, r.razao_social || ' — vence em ' || to_char(r.expiry_date, 'DD/MM/YYYY'),
          '/tarefas/' || v_task, r.company_id, r.id, v_task, 'task:' || v_task);
      end if;
    end if;

    -- Alertas (todas as modalidades, inclusive "sem renovação automática").
    if r.expiry_date >= v_today and r.expiry_date - v_today <= r.alert then
      v_notifs := v_notifs + public.notify_users(public.recipients_for(r.assignee), 'vencimento_proximo',
        'Vence em ' || (r.expiry_date - v_today) || ' dia(s): ' || r.title,
        r.razao_social || ' — vencimento ' || to_char(r.expiry_date, 'DD/MM/YYYY')
          || case when r.renewal_mode = 'apos_vencimento' then ' (renovação somente após o vencimento)' else '' end,
        '/documentos/' || r.id, r.company_id, r.id, null,
        'alerta:' || r.id || ':' || r.expiry_date);
    elsif r.expiry_date < v_today then
      v_notifs := v_notifs + public.notify_users(public.recipients_for(r.assignee), 'documento_vencido',
        'Documento vencido: ' || r.title,
        r.razao_social || ' — venceu em ' || to_char(r.expiry_date, 'DD/MM/YYYY'),
        '/documentos/' || r.id, r.company_id, r.id, null,
        'vencido:' || r.id || ':' || r.expiry_date);
    end if;
  end loop;

  -- Tarefas atrasadas: um aviso por tarefa.
  for r in
    select t.id, t.company_id, t.document_id, t.assignee_id, t.due_date, d.title, c.razao_social
      from public.renewal_tasks t
      join public.documents d on d.id = t.document_id
      join public.companies c on c.id = t.company_id
     where public.is_open_task_status(t.status) and t.due_date < v_today
  loop
    v_notifs := v_notifs + public.notify_users(public.recipients_for(r.assignee_id), 'tarefa_atrasada',
      'Tarefa atrasada: ' || r.title, r.razao_social || ' — prazo era ' || to_char(r.due_date, 'DD/MM/YYYY'),
      '/tarefas/' || r.id, r.company_id, r.document_id, r.id, 'atrasada:' || r.id);
  end loop;

  -- Recalcula a situação de todos os documentos com validade.
  with upd as (
    update public.documents set status = status
     where archived_at is null and expiry_date is not null
    returning 1)
  select count(*) into v_status from upd;

  v_result := jsonb_build_object('date', v_today, 'tasks_created', v_tasks,
                                 'notifications', v_notifs, 'documents_checked', v_status);
  update public.job_runs set finished_at = now(), result = v_result where id = v_run;
  return v_result;
end $$;

-- -----------------------------------------------------------------------------
-- Visão consolidada de documentos (respeita RLS das tabelas base)
-- -----------------------------------------------------------------------------
create view public.v_documents with (security_invoker = true) as
select d.*,
       c.razao_social, c.nome_fantasia, c.cnpj,
       cat.name            as category_name,
       cat.category_group,
       cat.is_certificate,
       cat.is_license,
       cat.issuer_portal_url,
       coalesce(d.lead_days, r.lead_days, 7)     as effective_lead_days,
       coalesce(d.alert_days, r.alert_days, 30)  as effective_alert_days,
       case when d.expiry_date is null then null
            when d.renewal_mode = 'apos_vencimento' then d.expiry_date + 1
            when d.renewal_mode in ('antecipada', 'condicional') then d.expiry_date - coalesce(d.lead_days, r.lead_days, 7)
       end as renewal_opens_on,
       case when d.expiry_date is null then null else d.expiry_date - public.app_today() end as days_to_expiry,
       v.file_name         as current_file_name,
       v.storage_path      as current_storage_path,
       v.mime_type         as current_mime_type,
       v.version_number    as current_version_number,
       (select count(*) from public.document_versions vv where vv.document_id = d.id) as version_count
  from public.documents d
  join public.companies c on c.id = d.company_id
  join public.document_categories cat on cat.id = d.category_id
  left join public.document_renewal_rules r on r.category_id = d.category_id
  left join public.document_versions v on v.id = d.current_version_id;

create view public.v_tasks with (security_invoker = true) as
select t.*,
       d.title as document_title, d.expiry_date as document_expiry_date, d.status as document_status,
       d.renewal_condition, d.condition_met,
       c.razao_social, c.cnpj,
       cat.name as category_name, cat.category_group, cat.issuer_portal_url,
       p.full_name as assignee_name,
       (public.is_open_task_status(t.status) and t.due_date < public.app_today()) as is_overdue
  from public.renewal_tasks t
  join public.documents d on d.id = t.document_id
  join public.companies c on c.id = t.company_id
  join public.document_categories cat on cat.id = d.category_id
  left join public.profiles p on p.id = t.assignee_id;

-- -----------------------------------------------------------------------------
-- RPC: indicadores do dashboard (respeita RLS)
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

-- -----------------------------------------------------------------------------
-- RPC: pesquisa global
-- -----------------------------------------------------------------------------
create or replace function public.global_search(q text)
returns jsonb language plpgsql stable security invoker set search_path = public
as $$
declare
  term text := '%' || trim(q) || '%';
  digits text := public.only_digits(q);
begin
  if length(trim(coalesce(q, ''))) < 2 then return '{}'::jsonb; end if;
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
         order by due_date limit 8) x)
  );
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.profiles               enable row level security;
alter table public.role_category_access   enable row level security;
alter table public.companies              enable row level security;
alter table public.company_contacts       enable row level security;
alter table public.company_users          enable row level security;
alter table public.document_categories    enable row level security;
alter table public.document_renewal_rules enable row level security;
alter table public.documents              enable row level security;
alter table public.document_versions      enable row level security;
alter table public.renewal_tasks          enable row level security;
alter table public.task_events            enable row level security;
alter table public.notifications          enable row level security;
alter table public.audit_logs             enable row level security;
alter table public.system_settings        enable row level security;
alter table public.job_runs               enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- role_category_access
create policy rca_select on public.role_category_access for select to authenticated using (public.is_staff());
create policy rca_write on public.role_category_access for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- companies (clientes acessarão por visões próprias do portal — Fase 3)
create policy companies_select on public.companies for select to authenticated using (public.is_staff());
create policy companies_insert on public.companies for insert to authenticated with check (public.can_manage_companies());
create policy companies_update on public.companies for update to authenticated
  using (public.can_manage_companies()) with check (public.can_manage_companies());
create policy companies_delete on public.companies for delete to authenticated using (public.is_admin());

-- contatos (atendimento também mantém contatos)
create policy contacts_select on public.company_contacts for select to authenticated using (public.is_staff());
create policy contacts_write on public.company_contacts for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- vínculos cliente-empresa
create policy cu_select on public.company_users for select to authenticated
  using (public.is_admin() or user_id = auth.uid() or public.is_staff());
create policy cu_write on public.company_users for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- categorias e regras
create policy categories_select on public.document_categories for select to authenticated using (public.is_staff());
create policy categories_write on public.document_categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy rules_select on public.document_renewal_rules for select to authenticated using (public.is_staff());
create policy rules_write on public.document_renewal_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- documentos (sem DELETE: documentos são arquivados, nunca apagados)
create policy documents_select on public.documents for select to authenticated
  using (public.is_staff() and public.can_read_group(
    (select category_group from public.document_categories c where c.id = category_id)));
create policy documents_insert on public.documents for insert to authenticated
  with check (public.is_staff() and public.can_write_group(
    (select category_group from public.document_categories c where c.id = category_id)));
create policy documents_update on public.documents for update to authenticated
  using (public.is_staff() and public.can_write_group(
    (select category_group from public.document_categories c where c.id = category_id)))
  with check (public.is_staff() and public.can_write_group(
    (select category_group from public.document_categories c where c.id = category_id)));

-- versões: somente leitura (gravação apenas via add_document_version)
create policy versions_select on public.document_versions for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

-- tarefas
create policy tasks_select on public.renewal_tasks for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy tasks_insert on public.renewal_tasks for insert to authenticated
  with check (origin = 'manual' and exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = document_id and public.can_write_group(c.category_group)));
create policy tasks_update on public.renewal_tasks for update to authenticated
  using (exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = document_id and public.can_write_group(c.category_group)))
  with check (true);

create policy task_events_select on public.task_events for select to authenticated
  using (exists (select 1 from public.renewal_tasks t where t.id = task_id));
create policy task_events_note on public.task_events for insert to authenticated
  with check (event = 'nota' and actor_id = auth.uid() and public.is_staff()
              and exists (select 1 from public.renewal_tasks t where t.id = task_id));

-- notificações: cada usuário vê e marca como lidas apenas as suas
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- auditoria: admin vê tudo; equipe vê o histórico por empresa
create policy audit_select on public.audit_logs for select to authenticated
  using (public.is_admin() or (public.is_staff() and company_id is not null));

create policy settings_select on public.system_settings for select to authenticated using (public.is_staff());
create policy settings_write on public.system_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy job_runs_select on public.job_runs for select to authenticated using (public.is_staff());

-- Funções sensíveis não podem ser chamadas por visitantes anônimos.
revoke execute on function public.add_document_version(uuid, text, text, text, bigint, date, date, text, text, uuid) from public, anon;
revoke execute on function public.set_renewal_condition(uuid, boolean, text) from public, anon;
revoke execute on function public.run_daily_renewal_check() from public, anon;
revoke execute on function public.log_file_access(uuid, text) from public, anon;
revoke execute on function public.notify_users(uuid[], text, text, text, text, uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.refresh_document_status(uuid) from public, anon, authenticated;
revoke execute on function public.dashboard_summary() from public, anon;
revoke execute on function public.global_search(text) from public, anon;

-- -----------------------------------------------------------------------------
-- Armazenamento: bucket PRIVADO, caminho <empresa>/<documento>/<arquivo>
-- Sem políticas de UPDATE/DELETE: arquivos enviados são imutáveis.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/xml', 'text/xml',
  'image/jpeg', 'image/png',
  'application/zip', 'application/x-zip-compressed'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.storage_document_from_path(p_name text)
returns uuid language sql immutable
as $$
  select case when split_part(p_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create or replace function public.can_read_storage_object(p_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = public.storage_document_from_path(p_name)
       and p_name like d.company_id || '/' || d.id || '/%'
       and public.is_staff() and public.can_read_group(c.category_group))
$$;

create or replace function public.can_upload_storage_object(p_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = public.storage_document_from_path(p_name)
       and p_name like d.company_id || '/' || d.id || '/%'
       and d.archived_at is null
       and public.is_staff() and public.can_write_group(c.category_group))
$$;

create policy "documents_bucket_read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.can_read_storage_object(name));
create policy "documents_bucket_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_upload_storage_object(name));

-- -----------------------------------------------------------------------------
-- Agendamento diário (06:00 em Brasília = 09:00 UTC) via pg_cron
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'pragmatic-renewal-check';
    perform cron.schedule('pragmatic-renewal-check', '0 9 * * *', 'select public.run_daily_renewal_check()');
  else
    raise notice 'pg_cron indisponível: agende run_daily_renewal_check() manualmente.';
  end if;
end $$;

-- =============================================================================
-- PRAGMATIC GESTÃO — Fase 5
-- Relatórios (com registro de exportação) e automações complementares.
--
-- Princípios:
--   * Os relatórios só leem dados existentes. As funções report_* são SECURITY INVOKER:
--     cada pessoa vê nos relatórios exatamente o que vê nas telas (RLS por grupo).
--   * Cada exportação (Excel/PDF) é registrada: quem, qual relatório, filtros, linhas e quando.
--   * As automações são idempotentes (dedup_key nas notificações) e podem ser desligadas
--     em Configurações. Nenhuma envia e-mail ou WhatsApp: só avisos internos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Registro de exportações
-- -----------------------------------------------------------------------------
create table public.report_exports (
  id           bigint generated always as identity primary key,
  report       text not null check (report ~ '^[a-z_]{3,40}$'),
  format       text not null check (format in ('xlsx', 'pdf')),
  filters      jsonb not null default '{}',
  row_count    int not null check (row_count >= 0),
  exported_by  uuid not null references public.profiles (id) default auth.uid(),
  exported_at  timestamptz not null default now()
);
create index report_exports_time_idx on public.report_exports (exported_at desc);
create index report_exports_user_idx on public.report_exports (exported_by, exported_at desc);

alter table public.report_exports enable row level security;
-- Ninguém altera nem apaga o registro. O administrador vê tudo; cada pessoa vê as próprias exportações.
create policy report_exports_select on public.report_exports for select to authenticated
  using (public.is_admin() or (public.is_staff() and exported_by = auth.uid()));

create or replace function public.log_report_export(p_report text, p_format text, p_filters jsonb, p_row_count int)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_id bigint;
begin
  if not public.is_staff() then raise exception 'Relatórios são exclusivos da equipe.'; end if;
  if p_report = 'acessos' and not public.is_admin() then raise exception 'Relatório restrito a administradores.'; end if;
  insert into public.report_exports (report, format, filters, row_count, exported_by)
  values (p_report, p_format, coalesce(p_filters, '{}'), greatest(coalesce(p_row_count, 0), 0), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.log_report_export(text, text, jsonb, int) from public, anon;

-- -----------------------------------------------------------------------------
-- Relatórios agregados (SECURITY INVOKER: respeitam a RLS de quem consulta)
-- -----------------------------------------------------------------------------

-- Produtividade das tarefas por responsável no período.
create or replace function public.report_productivity(
  p_from date, p_to date, p_group public.category_group default null)
returns table (
  assignee_id uuid, assignee_name text,
  concluidas bigint, concluidas_no_prazo bigint, nao_emitidas bigint,
  abertas bigint, atrasadas bigint, media_dias_conclusao numeric)
language sql stable security invoker set search_path = public
as $$
  select t.assignee_id,
         coalesce(t.assignee_name, 'Sem responsável'),
         count(*) filter (where t.status = 'concluida'
                          and (t.completed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
         count(*) filter (where t.status = 'concluida'
                          and (t.completed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
                          and (t.completed_at at time zone 'America/Sao_Paulo')::date <= t.due_date),
         count(*) filter (where t.status = 'nao_emitida'
                          and (t.updated_at at time zone 'America/Sao_Paulo')::date between p_from and p_to),
         count(*) filter (where public.is_open_task_status(t.status)),
         count(*) filter (where t.is_overdue),
         round(avg(extract(epoch from (t.completed_at - t.created_at)) / 86400.0)
               filter (where t.status = 'concluida'
                       and (t.completed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to), 1)
    from public.v_tasks t
   where (p_group is null or t.category_group = p_group)
   group by t.assignee_id, t.assignee_name
  having count(*) filter (where public.is_open_task_status(t.status)
                          or (t.completed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
                          or (t.status = 'nao_emitida' and (t.updated_at at time zone 'America/Sao_Paulo')::date between p_from and p_to)) > 0
   order by 3 desc, 2
$$;

-- Solicitações abertas no período, agrupadas por situação e canal, com tempo de atendimento.
create or replace function public.report_requests_summary(p_from date, p_to date, p_company uuid default null)
returns table (status public.request_status, channel text, quantidade bigint, encerradas bigint, media_horas_atendimento numeric)
language sql stable security invoker set search_path = public
as $$
  select r.status, r.channel, count(*),
         count(*) filter (where r.closed_at is not null),
         round(avg(extract(epoch from (r.closed_at - r.created_at)) / 3600.0) filter (where r.closed_at is not null), 1)
    from public.document_requests r
   where (r.created_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
     and (p_company is null or r.company_id = p_company)
   group by r.status, r.channel
   order by 3 desc
$$;

-- Envios por WhatsApp por pessoa que preparou, no período.
create or replace function public.report_whatsapp_summary(p_from date, p_to date, p_company uuid default null)
returns table (prepared_by uuid, prepared_by_name text, preparadas bigint, confirmadas bigint,
               descartadas bigint, pendentes bigint, links bigint, acessos_aos_links bigint)
language sql stable security invoker set search_path = public
as $$
  select m.prepared_by, coalesce(m.prepared_by_name, '—'),
         count(*),
         count(*) filter (where m.status = 'confirmada_pelo_usuario'),
         count(*) filter (where m.status = 'descartada'),
         count(*) filter (where m.status = 'preparada'),
         count(m.link_id),
         coalesce(sum(m.link_access_count), 0)
    from public.v_whatsapp_messages m
   where (m.prepared_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
     and (p_company is null or m.company_id = p_company)
   group by m.prepared_by, m.prepared_by_name
   order by 3 desc
$$;

revoke execute on function public.report_productivity(date, date, public.category_group) from public, anon;
revoke execute on function public.report_requests_summary(date, date, uuid) from public, anon;
revoke execute on function public.report_whatsapp_summary(date, date, uuid) from public, anon;

-- -----------------------------------------------------------------------------
-- Automações complementares (avisos internos, idempotentes)
-- -----------------------------------------------------------------------------
insert into public.system_settings (key, value, description) values
  ('automation_stalled_requests', 'true', 'Avisar a equipe sobre solicitações paradas'),
  ('automation_stalled_request_days', '5', 'Dias sem movimentação para considerar uma solicitação parada'),
  ('automation_whatsapp_pending', 'true', 'Lembrar quem preparou mensagens de WhatsApp sem confirmação há mais de 24 h')
on conflict (key) do nothing;

create or replace function public.run_complementary_automations()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_run      bigint;
  v_days     int;
  v_stalled  int := 0;
  v_wa       int := 0;
  r          record;
  v_result   jsonb;
begin
  if auth.uid() is not null and not public.is_staff() then raise exception 'Acesso negado.'; end if;
  insert into public.job_runs (job, triggered_by) values ('automations', auth.uid()) returning id into v_run;

  -- 1) Solicitações sem movimentação (nenhuma mensagem nem alteração) há N dias.
  --    Um aviso por solicitação a cada ciclo de N dias parados (dedup_key).
  if coalesce((select (value)::text::boolean from public.system_settings where key = 'automation_stalled_requests'), false) then
    select greatest(1, least(60, coalesce((value)::text::int, 5))) into v_days
      from public.system_settings where key = 'automation_stalled_request_days';
    v_days := coalesce(v_days, 5);
    for r in
      select q.id, q.protocol, q.company_id, q.assignee_id, q.last_activity,
             floor(extract(epoch from (now() - q.last_activity)) / 86400 / v_days)::int as ciclo
        from (select dr.*, greatest(dr.updated_at,
                       coalesce((select max(m.created_at) from public.request_messages m where m.request_id = dr.id), dr.updated_at)) as last_activity
                from public.document_requests dr
               where not public.is_closed_request_status(dr.status)) q
       where q.last_activity < now() - make_interval(days => v_days)
    loop
      v_stalled := v_stalled + public.notify_users(
        case when r.assignee_id is not null and exists (select 1 from public.profiles where id = r.assignee_id and active)
             then array[r.assignee_id] else public.request_staff_recipients(r.company_id) end,
        'solicitacao_parada',
        'Solicitação ' || r.protocol || ' sem movimentação',
        'Sem mensagens ou alterações desde ' || to_char(r.last_activity at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.',
        '/solicitacoes/' || r.id, r.company_id, null, null,
        'stalled:' || r.id || ':' || to_char(r.last_activity, 'YYYYMMDDHH24MISS') || ':' || r.ciclo);
    end loop;
  end if;

  -- 2) Mensagens de WhatsApp preparadas há mais de 24 h sem confirmação (um lembrete por mensagem).
  if coalesce((select (value)::text::boolean from public.system_settings where key = 'automation_whatsapp_pending'), false) then
    for r in
      select m.id, m.company_id, m.prepared_by, m.recipient_name
        from public.whatsapp_messages m
       where m.status = 'preparada' and m.prepared_at < now() - interval '24 hours' and m.prepared_by is not null
    loop
      v_wa := v_wa + public.notify_users(array[r.prepared_by], 'whatsapp_pendente',
        'WhatsApp para ' || r.recipient_name || ' sem confirmação',
        'Informe na Central de WhatsApp se a mensagem foi enviada ou não.',
        '/whatsapp', r.company_id, null, null, 'wa-pending:' || r.id);
    end loop;
  end if;

  v_result := jsonb_build_object('stalled_request_notifications', v_stalled, 'whatsapp_pending_notifications', v_wa);
  update public.job_runs set finished_at = now(), result = v_result where id = v_run;
  return v_result;
end $$;
revoke execute on function public.run_complementary_automations() from public, anon;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pragmatic-automations';
    perform cron.schedule('pragmatic-automations', '15 9 * * *', 'select public.run_complementary_automations()');
  else
    raise notice 'pg_cron indisponível: agende run_complementary_automations() manualmente.';
  end if;
end $$;

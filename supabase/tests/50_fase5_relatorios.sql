\set QUIET 1
\set ON_ERROR_STOP 1
-- Roda após 40_.
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin execute sql; raise exception 'VULNERAVEL/NAO FALHOU: %', label;
exception when others then if sqlerrm like 'VULNERAVEL%' then raise; end if; raise notice 'ok (%): %', label, sqlerrm; end $$;

\echo '--- Relatórios: admin'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select assignee_name, concluidas, abertas, atrasadas from report_productivity(app_today() - 30, app_today());
select status, channel, quantidade, encerradas from report_requests_summary(app_today() - 30, app_today()) order by status;
select prepared_by_name, preparadas, confirmadas, descartadas, pendentes, links from report_whatsapp_summary(app_today() - 30, app_today());
select log_report_export('vencimentos', 'xlsx', '{"dias":30}', 3) > 0 as exportou;
select log_report_export('acessos', 'pdf', '{}', 1) > 0 as admin_exporta_acessos;
select pg_temp.expect_error($$select log_report_export('vencimentos', 'csv', '{}', 1)$$, 'formato inválido');
select pg_temp.expect_error($$select log_report_export('X; drop', 'pdf', '{}', 1)$$, 'nome de relatório inválido');
reset role;

\echo '--- Relatórios respeitam permissões'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');  -- fiscal
select count(*) filter (where category_group = 'contabil') as fiscal_ve_contabil from v_tasks;
select coalesce(sum(abertas), 0) = (select count(*) from v_tasks where is_open_task_status(status)) as produtividade_coerente
  from report_productivity(app_today() - 30, app_today());
select pg_temp.expect_error($$select log_report_export('acessos', 'pdf', '{}', 1)$$, 'fiscal exporta acessos');
select log_report_export('tarefas', 'pdf', '{}', 2) > 0 as fiscal_exporta;
select count(*) as fiscal_ve_exportacoes from report_exports;  -- só a própria
select pg_temp.expect_error($$insert into report_exports (report, format, row_count) values ('x_y', 'pdf', 1)$$, 'insert direto');
update report_exports set row_count = 0;  -- RLS: 0 linhas
reset role;
select count(*) filter (where row_count = 0) as exportacoes_alteradas, count(*) as total from report_exports;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');  -- cliente
select pg_temp.expect_error($$select log_report_export('vencimentos', 'pdf', '{}', 1)$$, 'cliente exporta');
select count(*) as cliente_produtividade from report_productivity(app_today() - 30, app_today());
select count(*) as cliente_ve_exportacoes from report_exports;
select pg_temp.expect_error($$select run_complementary_automations()$$, 'cliente roda automações');
reset role;

\echo '--- Automações (idempotentes)'
set session_replication_role = replica;  -- simula solicitações antigas sem disparar o trigger de updated_at
update document_requests set updated_at = now() - interval '10 days' where status not in ('concluida', 'nao_emitida', 'documento_disponivel');
update request_messages set created_at = now() - interval '10 days';
set session_replication_role = origin;
select count(*) as abertas_paradas from document_requests where not is_closed_request_status(status);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select prepare_whatsapp_message((select id from company_contacts where name = 'Carlos Sócio'), 'Lembrete teste') is not null as preparou;
reset role;
update whatsapp_messages set prepared_at = now() - interval '2 days' where status = 'preparada';
select run_complementary_automations() as primeira;
select run_complementary_automations() as segunda_nao_repete;
select count(*) filter (where kind = 'solicitacao_parada') as avisos_parada, count(*) filter (where kind = 'whatsapp_pendente') as lembretes_wa from notifications;
update system_settings set value = 'false' where key in ('automation_stalled_requests', 'automation_whatsapp_pending');
delete from notifications where kind in ('solicitacao_parada', 'whatsapp_pendente');
select run_complementary_automations() as desligadas;
select count(*) as runs from job_runs where job = 'automations';

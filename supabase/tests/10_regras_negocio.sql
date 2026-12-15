\set ON_ERROR_STOP 1
\set QUIET 1
-- usuários
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'admin@x.com');
insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-00000000000f', 'fiscal@x.com', '{"role":"fiscal"}');
insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-00000000000c', 'cli@x.com', '{"role":"cliente"}');
select email, role from profiles order by email;

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;

-- admin cria empresa
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
\echo '--- CNPJ inválido deve falhar'
do $$ begin insert into companies (razao_social, cnpj) values ('X Ltda', '11222333000180'); raise exception 'NAO FALHOU';
exception when check_violation then raise notice 'ok: cnpj inválido rejeitado'; end $$;
insert into companies (id, razao_social, cnpj, is_demo) values ('10000000-0000-0000-0000-000000000001', 'Joana Comércio Ltda. [DEMONSTRAÇÃO]', '11222333000181', true);
reset role;

-- fiscal cria CND (ok) e tenta Contrato Social (deve falhar)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
insert into documents (id, company_id, category_id, title, renewal_mode, expiry_date)
select '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, 'CND Municipal', 'antecipada', app_today() + 5
from document_categories where name = 'CND Municipal';
\echo '--- fiscal não grava societário'
do $$ begin
  insert into documents (company_id, category_id, title, renewal_mode)
  select '10000000-0000-0000-0000-000000000001', id, 'Contrato', 'sem_renovacao' from document_categories where name='Contrato Social';
  raise exception 'NAO FALHOU';
exception when insufficient_privilege then raise notice 'ok: RLS bloqueou'; end $$;
select title, status from documents;
reset role;

-- cliente não vê nada
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select 'cliente vê empresas:' as t, count(*) from companies;
select 'cliente vê documentos:' as t, count(*) from documents;
reset role;

-- upload + versão 1 e 2
insert into storage.objects (bucket_id, name) values
 ('documents','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/a.pdf'),
 ('documents','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/b.pdf');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
\echo '--- storage: fiscal lê objeto, cliente não'
select count(*) as fiscal_objs from storage.objects;
select add_document_version('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/a.pdf','cnd.pdf','application/pdf',100, app_today()-25, app_today()+5) is not null as v1;
\echo '--- rotina diária (2x, idempotente)'
select run_daily_renewal_check();
select run_daily_renewal_check();
select count(*) as tarefas, max(status::text) status, max(priority::text) prio from renewal_tasks;
select title, status from documents;
\echo '--- concluir sem versão deve falhar'
do $$ begin update renewal_tasks set status='concluida'; raise exception 'NAO FALHOU';
exception when raise_exception then raise notice 'ok: %', sqlerrm; end $$;
\echo '--- extensão inválida'
do $$ begin perform add_document_version('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/b.pdf','x.exe','x',1,null,null);
raise exception 'NAO FALHOU'; exception when raise_exception then raise notice 'ok: %', sqlerrm; end $$;
select add_document_version('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/b.pdf','cnd2.pdf','application/pdf',100, app_today(), app_today()+90) is not null as v2;
select version_number, is_current, superseded_by is not null as sup from document_versions order by 1;
select status, resulting_version_id is not null as com_versao, completed_by is not null from renewal_tasks;
select title, status, expiry_date - app_today() as dias from documents;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select count(*) as cliente_objs from storage.objects;
reset role;

-- condicional + após vencimento (admin)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into documents (id, company_id, category_id, title, renewal_mode, renewal_condition, expiry_date)
select '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', id, 'CND Estadual', 'condicional', 'Quitar parcelamento ICMS', app_today()+3
from document_categories where name = 'CND Estadual';
insert into documents (id, company_id, category_id, title, renewal_mode, expiry_date)
select '20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', id, 'CRF FGTS', 'apos_vencimento', app_today()+2
from document_categories where name = 'CRF FGTS';
insert into documents (id, company_id, category_id, title, renewal_mode, expiry_date)
select '20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', id, 'CNDT', 'apos_vencimento', app_today()-1
from document_categories where name = 'CNDT';
select run_daily_renewal_check();
select d.title, d.status, t.status as tarefa from documents d left join renewal_tasks t on t.document_id=d.id and is_open_task_status(t.status) order by d.title;
select set_renewal_condition('20000000-0000-0000-0000-000000000002', true, 'Comprovante recebido');
select d.title, d.status, t.status as tarefa from documents d join renewal_tasks t on t.document_id=d.id where d.title='CND Estadual';
insert into storage.objects (bucket_id, name) values ('documents','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000003/c.pdf');
\echo '--- após vencimento bloqueia emissão antecipada'
do $$ begin perform add_document_version('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000003/c.pdf','crf.pdf','application/pdf',1,null,null);
raise exception 'NAO FALHOU'; exception when raise_exception then raise notice 'ok: %', sqlerrm; end $$;
select (dashboard_summary() - 'by_category' - 'productivity' - 'last_job' - 'top_pending_companies');
select jsonb_array_length(global_search('joana')->'companies') busca_empresa, jsonb_array_length(global_search('1122233')->'companies') busca_cnpj;
select count(*) as notifs_admin from notifications;
reset role;
select table_name, action, count(*) from audit_logs group by 1,2 order by 1,2;
select event, count(*) from task_events group by 1;

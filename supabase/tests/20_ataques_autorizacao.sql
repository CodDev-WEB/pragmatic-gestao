\set QUIET 1
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
-- legalização (sem escrita em fiscal) + segunda empresa / documento societário
insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000a1', 'leg@x.com', '{"role":"legalizacao"}');
insert into companies (id, razao_social, cnpj) values ('10000000-0000-0000-0000-000000000002', 'Outra Ltda', '11444777000161');
insert into documents (id, company_id, category_id, title, renewal_mode)
select '20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', id, 'Balancete', 'sem_renovacao' from document_categories where name='Balancete';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');  -- fiscal
\echo 'A1 trocar current_version_id direto'
do $$ begin update documents set current_version_id = (select id from document_versions where version_number=1) where id='20000000-0000-0000-0000-000000000001'; raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A2 mover documento para outra empresa'
do $$ begin update documents set company_id='10000000-0000-0000-0000-000000000002' where id='20000000-0000-0000-0000-000000000001'; raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A3 marcar condição sem RPC'
do $$ begin update documents set condition_met=false where id='20000000-0000-0000-0000-000000000002'; update documents set condition_met=true where id='20000000-0000-0000-0000-000000000002'; raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A4 concluir tarefa com versão de outro documento'
do $$ begin update renewal_tasks set status='concluida', resulting_version_id=(select id from document_versions where version_number=2 limit 1)
  where document_id='20000000-0000-0000-0000-000000000004'; raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A5 trocar document_id da tarefa'
do $$ begin update renewal_tasks set document_id='20000000-0000-0000-0000-000000000001' where document_id='20000000-0000-0000-0000-000000000004'; raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A6 fiscal vê auditoria de documento contábil (deve ser 0)'
select count(*) as audit_vazado from audit_logs where table_name='documents' and record_id='20000000-0000-0000-0000-000000000009';
\echo 'A7 fiscal registra download de arquivo de grupo não legível'
reset role;
insert into storage.objects (bucket_id,name) values ('documents','10000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000009/x.pdf');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select add_document_version('20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000009/x.pdf','c.pdf','application/pdf',1,null,null) is not null as admin_anexou;
reset role; select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin perform log_file_access((select v.id from document_versions v where v.file_name='c.pdf'), 'DOWNLOAD'); raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'A8 fiscal lê objeto contábil no storage (deve ser 0)'
select count(*) as objs_contabil from storage.objects where name like '%20000000-0000-0000-0000-000000000009%';
\echo 'A9 add_document_version com tarefa de outro documento'
reset role;
insert into storage.objects (bucket_id,name) values ('documents','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000002/z.pdf');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
do $$ begin perform add_document_version('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000002/z.pdf','z.pdf','application/pdf',1,null,app_today()+60,null,null,(select id from renewal_tasks where document_id='20000000-0000-0000-0000-000000000004' limit 1)); raise exception 'VULNERAVEL';
exception when raise_exception then if sqlerrm='VULNERAVEL' then raise; end if; raise notice 'bloqueado: %', sqlerrm; end $$;
\echo 'OK fluxo legítimo continua: condição via RPC + anexar'
select set_renewal_condition('20000000-0000-0000-0000-000000000002', true, 'ok');
select add_document_version('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000002/z.pdf','z.pdf','application/pdf',1,app_today(),app_today()+60) is not null as legit;
select title, status, condition_met from documents where id='20000000-0000-0000-0000-000000000002';

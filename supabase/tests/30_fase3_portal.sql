\set QUIET 1
\set ON_ERROR_STOP 1
-- Roda após 10_ e 20_. Empresa 1 = Joana (demo), empresa 2 = Outra Ltda.
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin execute sql; raise exception 'VULNERAVEL/NAO FALHOU: %', label;
exception when others then if sqlerrm like 'VULNERAVEL%' then raise; end if; raise notice 'ok (%): %', label, sqlerrm; end $$;

insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000c2', 'cli2@x.com', '{"role":"cliente"}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into company_users (company_id, user_id, authorization_note) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Autorizado pela sócia por e-mail (teste)'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Autorizado (teste)');
update documents set restricted = true where title = 'CND Estadual';  -- não deve aparecer ao cliente
reset role;

\echo '--- Portal: isolamento'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select count(*) as minhas_empresas from portal_companies();
select title, status, file_name from portal_documents('10000000-0000-0000-0000-000000000001') order by title;
select count(*) as docs_outra_empresa from portal_documents('10000000-0000-0000-0000-000000000002');
select count(*) as tabela_companies, (select count(*) from documents) as tabela_documents from companies;
select global_search('joana') = '{}'::jsonb as busca_bloqueada;

\echo '--- Solicitações'
select create_document_request('10000000-0000-0000-0000-000000000001', (select id from portal_request_types() where name='CND Municipal'), null, null) as r1 \gset
select create_document_request('10000000-0000-0000-0000-000000000001', (select id from portal_request_types() where name='CNDT'), null, 'Preciso para licitação') as r2 \gset
select create_document_request('10000000-0000-0000-0000-000000000001', (select id from portal_request_types() where name='Licença Sanitária'), null, null) as r3 \gset
select create_document_request('10000000-0000-0000-0000-000000000001', null, 'Declaração de faturamento 2026', null) as r4 \gset
select case id when :'r1' then 'CND Municipal (válida)' when :'r2' then 'CNDT (vencida, tarefa aberta)'
               when :'r3' then 'Licença Sanitária (inexistente)' else 'Outros' end as pedido,
       status, task_id is not null as tem_tarefa, document_id is not null as tem_doc
  from document_requests order by created_at;
select pg_temp.expect_error($$select create_document_request('10000000-0000-0000-0000-000000000002', null, 'x', null)$$, 'solicitar para outra empresa');
select pg_temp.expect_error($$select update_request_status((select id from document_requests limit 1), 'concluida', 'x')$$, 'cliente altera situação');
update document_requests set status = 'concluida';  -- RLS: 0 linhas
select count(*) filter (where status = 'concluida') as concluidas_indevidas, count(*) as minhas from document_requests;
select protocol ~ '^PRG-\d{4}-\d{6}$' as protocolo_ok from document_requests limit 1;
reset role;

\echo '--- Cliente 2 não vê nada da empresa 1'
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select count(*) as reqs_visiveis, (select count(*) from request_messages) as msgs_visiveis from document_requests;
select count(*) as objs_empresa1 from storage.objects where name like '10000000-0000-0000-0000-000000000001/%';
reset role;
select id as alheia from document_requests limit 1 \gset
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.expect_error(format($f$insert into request_messages (request_id, author_id, body) values (%L, auth.uid(), 'oi')$f$, :'alheia'), 'mensagem em solicitação alheia');
reset role;

\echo '--- Equipe conduz a tarefa: solicitação acompanha'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
update renewal_tasks set status = 'em_andamento' where document_id = '20000000-0000-0000-0000-000000000004' and is_open_task_status(status);
select r.status as req_cndt from document_requests r where r.document_id = '20000000-0000-0000-0000-000000000004';
reset role;
insert into storage.objects (bucket_id, name) values ('documents','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000004/n.pdf');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
select add_document_version('20000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000004/n.pdf','cndt.pdf','application/pdf',10, app_today(), app_today()+180) is not null as anexou;
select r.status as req_cndt_final, r.closed_at is not null as fechada from document_requests r where r.document_id = '20000000-0000-0000-0000-000000000004';
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select update_request_status((select id from document_requests where other_description is not null), 'aguardando_cliente', '')$$, 'aguardando cliente sem explicação');
select update_request_status((select id from document_requests where other_description is not null), 'aguardando_cliente', 'Envie o período desejado.');
insert into request_messages (request_id, author_id, body, internal) select id, auth.uid(), 'nota interna sigilosa', true from document_requests where other_description is not null;
reset role;

\echo '--- Cliente responde; vê só mensagens públicas'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into request_messages (request_id, author_id, body) select id, auth.uid(), 'Janeiro a novembro.' from document_requests where other_description is not null;
select status as apos_resposta from document_requests where other_description is not null;
select count(*) filter (where internal) as internas_visiveis, count(*) as total from request_messages;
select pg_temp.expect_error($$insert into request_messages (request_id, author_id, body, internal) select id, auth.uid(), 'x', true from document_requests where other_description is not null$$, 'cliente cria nota interna');
select pg_temp.expect_error($$insert into request_messages (request_id, author_id, body) select id, auth.uid(), 'x' from document_requests where status = 'concluida'$$, 'mensagem em solicitação encerrada');
select count(*) as minhas_notificacoes from notifications;

\echo '--- Arquivos: só versão atual visível'
select count(*) as objs_visiveis_cliente from storage.objects;
select pg_temp.expect_error($$select log_file_access((select id from document_versions where file_name='cnd.pdf'), 'DOWNLOAD')$$, 'cliente baixa versão antiga');
select log_file_access((select version_id from portal_documents('10000000-0000-0000-0000-000000000001') where title='CND Municipal'), 'DOWNLOAD');
\echo '--- Contatos'
insert into company_contacts (company_id, name, whatsapp, whatsapp_authorized) values ('10000000-0000-0000-0000-000000000001', 'Joana', '11999990000', true);
select pg_temp.expect_error($$insert into company_contacts (company_id, name) values ('10000000-0000-0000-0000-000000000002', 'Invasor')$$, 'contato em outra empresa');
reset role;
select (dashboard_summary() -> 'requests_open') as abertas_total;

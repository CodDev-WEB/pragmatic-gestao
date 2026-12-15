\set QUIET 1
\set ON_ERROR_STOP 1
-- Roda após 30_. Empresa 1 = Joana (demo), empresa 2 = Outra Ltda.
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin execute sql; raise exception 'VULNERAVEL/NAO FALHOU: %', label;
exception when others then if sqlerrm like 'VULNERAVEL%' then raise; end if; raise notice 'ok (%): %', label, sqlerrm; end $$;

\echo '--- Telefone'
select normalize_whatsapp('(11) 99999-0000') as celular, normalize_whatsapp('+55 11 3333-4444') as fixo,
       normalize_whatsapp('9999-0000') is null as sem_ddd_invalido;

\echo '--- Consentimento'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select name, whatsapp_consent_source, whatsapp_consent_at is not null as tem_data from company_contacts where name = 'Joana';
select pg_temp.expect_error($$insert into company_contacts (company_id, name, whatsapp, whatsapp_authorized) values ('10000000-0000-0000-0000-000000000001', 'Sem origem', '11988887777', true)$$, 'autorizar sem origem');
select pg_temp.expect_error($$insert into company_contacts (company_id, name, whatsapp, whatsapp_authorized, whatsapp_consent_source) values ('10000000-0000-0000-0000-000000000001', 'Sem número', '123', true, 'x')$$, 'autorizar sem número válido');
insert into company_contacts (company_id, name, whatsapp, whatsapp_authorized, whatsapp_consent_source)
values ('10000000-0000-0000-0000-000000000001', 'Carlos Sócio', '11988887777', true, 'E-mail do sócio de 10/12/2026');
insert into company_contacts (company_id, name, whatsapp) values ('10000000-0000-0000-0000-000000000001', 'Sem consentimento', '11977776666');
insert into company_contacts (company_id, name, whatsapp, whatsapp_authorized, whatsapp_consent_source)
values ('10000000-0000-0000-0000-000000000002', 'Contato Outra', '21988887777', true, 'Contrato de prestação, cláusula 9');
-- origem não pode ser reescrita depois
update company_contacts set whatsapp_consent_source = 'alterado' where name = 'Carlos Sócio';
select whatsapp_consent_source as origem_preservada from company_contacts where name = 'Carlos Sócio';
reset role;
select id as carlos from company_contacts where name = 'Carlos Sócio' \gset
select id as semconsent from company_contacts where name = 'Sem consentimento' \gset
select id as outra from company_contacts where name = 'Contato Outra' \gset
select id as cndm from documents where title = 'CND Municipal' and company_id = '10000000-0000-0000-0000-000000000001' \gset
select id as tpl from whatsapp_templates where name = 'Envio de documento' \gset

\echo '--- Preparar mensagem (equipe)'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select prepare_whatsapp_message(:'carlos', 'Olá {link}', :'tpl', :'cndm', null, true, 'https://gestao.exemplo.com.br') as prep \gset
select :'prep'::jsonb ->> 'phone' as telefone,
       (:'prep'::jsonb ->> 'body') ~ '^Olá https://gestao\.exemplo\.com\.br/d/[0-9a-f]{64}$' as link_no_texto,
       ((:'prep'::jsonb ->> 'expires_at')::timestamptz - now()) between interval '23 hours 59 minutes' and interval '24 hours' as expira_24h;
select regexp_replace(:'prep'::jsonb ->> 'body', '^.*/d/', '') as token \gset
select status, position(:'token' in body) = 0 as token_nao_gravado, version_id is not null as versao from whatsapp_messages;
select count(*) = 0 as token_fora_da_auditoria from audit_logs where new_data::text like '%' || :'token' || '%';
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi')$f$, :'semconsent'), 'contato sem consentimento');
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi', null, %L)$f$, :'outra', :'cndm'), 'documento de outra empresa');
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi {link}', null, %L, null, false)$f$, :'carlos', :'cndm'), '{link} sem link');
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi', null, %L, null, true, 'javascript:alert(1)')$f$, :'carlos', :'cndm'), 'URL do app inválida');
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi', null, (select id from documents where title='CND Estadual'), null, true, 'https://a.b')$f$, :'carlos'), 'documento restrito por link');
-- nada é gravado diretamente
select pg_temp.expect_error($$insert into whatsapp_messages (company_id, recipient_name, phone, body) values ('10000000-0000-0000-0000-000000000001', 'x', '5511999990000', 'x')$$, 'insert direto');
update whatsapp_messages set status = 'confirmada_pelo_usuario';  -- RLS: 0 linhas
select status as continua_preparada from whatsapp_messages;
reset role;

\echo '--- Link: só a service_role consome'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error(format($f$select * from consume_share_link(%L)$f$, :'token'), 'equipe chama consume_share_link');
reset role;
set role anon;
select pg_temp.expect_error(format($f$select * from consume_share_link(%L)$f$, :'token'), 'anônimo chama consume_share_link');
select count(*) as anon_ve_links, (select count(*) from whatsapp_messages) as anon_ve_msgs from document_share_links;
reset role;
set role service_role;
select file_name, document_title from consume_share_link(:'token');
select pg_temp.expect_error($$select * from consume_share_link(repeat('0', 64))$$, 'token inexistente');
select pg_temp.expect_error($$select * from consume_share_link('abc')$$, 'token malformado');
reset role;
select access_count as acessos from document_share_links;
select count(*) as downloads_auditados from audit_logs where context = 'Link enviado por WhatsApp';
update document_share_links set expires_at = now() - interval '1 minute';
set role service_role;
select pg_temp.expect_error(format($f$select * from consume_share_link(%L)$f$, :'token'), 'link expirado');
reset role;

\echo '--- Confirmar / descartar'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select (prepare_whatsapp_message(:'carlos', 'Segundo envio {link}', null, :'cndm', null, true, 'http://localhost:5173') ->> 'body') as body2 \gset
select regexp_replace(:'body2', '^.*/d/', '') as token2 \gset
select confirm_whatsapp_message((select id from whatsapp_messages where body like 'Olá%'), true);
select pg_temp.expect_error($$select confirm_whatsapp_message((select id from whatsapp_messages where body like 'Olá%'), false)$$, 'mudar após confirmar');
select confirm_whatsapp_message((select id from whatsapp_messages where body like 'Segundo%'), false, 'Número não atendeu');
select left(body, 12) as msg, status, confirmed_by_name, discard_reason, link_revoked_at is not null as link_revogado
  from v_whatsapp_messages order by prepared_at;
reset role;
set role service_role;
select pg_temp.expect_error(format($f$select * from consume_share_link(%L)$f$, :'token2'), 'link de mensagem descartada');
reset role;

\echo '--- Solicitação: confirmação vira nota interna'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select id as req from document_requests where document_id = :'cndm' limit 1 \gset
select (prepare_whatsapp_message(:'carlos', 'Seu protocolo', null, null, :'req') ->> 'message_id') as m3 \gset
select confirm_whatsapp_message(:'m3', true);
select internal, body like 'WhatsApp para Carlos%' as nota from request_messages where request_id = :'req' order by id desc limit 1;
reset role;

\echo '--- Isolamento'
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');  -- cliente
select count(*) as cliente_ve_msgs, (select count(*) from document_share_links) as cliente_ve_links,
       (select count(*) from whatsapp_templates) as cliente_ve_modelos from whatsapp_messages;
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi')$f$, :'carlos'), 'cliente prepara mensagem');
-- cliente autoriza contato pelo portal: origem registrada automaticamente
update company_contacts set whatsapp_authorized = true where name = 'Sem consentimento';
select whatsapp_consent_source from company_contacts where name = 'Sem consentimento';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');  -- fiscal: não lê grupo contábil
select pg_temp.expect_error(format($f$select prepare_whatsapp_message(%L, 'oi', null, '20000000-0000-0000-0000-000000000009', null, true, 'https://a.b')$f$, :'outra'), 'fiscal envia balancete');
update whatsapp_templates set body = 'x';  -- RLS: só admin altera
select count(*) as fiscal_altera_modelo from whatsapp_templates where body = 'x';
reset role;

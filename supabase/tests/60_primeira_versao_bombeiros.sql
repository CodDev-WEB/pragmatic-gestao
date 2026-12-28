\set ON_ERROR_STOP 1
\set QUIET 1
-- Correções de 28/12/2026: regra B só na renovação; categorias do Corpo de Bombeiros.
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into documents (id, company_id, category_id, title, renewal_mode, issue_date, expiry_date)
select '60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, 'Alvará (regra B)', 'apos_vencimento', app_today() - 5, app_today() + 30
from document_categories where name = 'Alvará de Funcionamento';
reset role;
insert into storage.objects (bucket_id, name) values
  ('documents','10000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000001/v1.pdf'),
  ('documents','10000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000001/v2.pdf');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

\echo '--- regra B: o primeiro arquivo de um documento novo é aceito'
select add_document_version('60000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000001/v1.pdf', 'alvara.pdf', 'application/pdf', 10,
  app_today() - 5, app_today() + 30) is not null as primeira_versao_ok;
do $$ begin
  if (select count(*) from document_versions where document_id = '60000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'NAO FALHOU: primeira versão não registrada'; end if;
end $$;

\echo '--- regra B: renovar antes do vencimento continua bloqueado'
do $$ begin
  perform add_document_version('60000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001/60000000-0000-0000-0000-000000000001/v2.pdf', 'alvara2.pdf', 'application/pdf', 10,
    app_today(), app_today() + 400);
  raise exception 'NAO FALHOU';
exception when raise_exception then
  if sqlerrm not like '%renovação após vencimento%' then raise exception 'NAO FALHOU pelo motivo certo: %', sqlerrm; end if;
  raise notice 'ok: %', sqlerrm;
end $$;
reset role;

\echo '--- categorias do Corpo de Bombeiros'
select c.name, c.category_group, c.requires_expiry, c.is_license, r.renewal_mode, r.lead_days
  from document_categories c join document_renewal_rules r on r.category_id = c.id
 where c.name like '%Corpo de Bombeiros%' order by c.sort_order;
do $$ begin
  if (select count(*) from document_categories where name like '%Corpo de Bombeiros%' and active) <> 2 then
    raise exception 'NAO FALHOU: categorias de bombeiros ausentes'; end if;
end $$;

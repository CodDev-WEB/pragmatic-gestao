-- Correções após o uso real (28/12/2026):
-- 1) A regra "renovação após vencimento" (modo B) bloqueava o PRIMEIRO arquivo de um documento novo,
--    porque o vencimento informado no cadastro já constava no documento. Ela passa a valer só para
--    renovações (documento que já tem versão anexada).
-- 2) Categorias do Corpo de Bombeiros (AVCB e CLCB), que faltavam.

create or replace function public.add_document_version(
  p_document_id uuid, p_storage_path text, p_file_name text, p_mime_type text, p_size_bytes bigint,
  p_issue_date date, p_expiry_date date, p_document_number text default null, p_notes text default null,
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
  if p_task_id is not null and not exists (
       select 1 from public.renewal_tasks where id = p_task_id and document_id = d.id) then
    raise exception 'A tarefa informada não pertence a este documento.';
  end if;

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

  -- A regra B vale para a RENOVAÇÃO: só se aplica quando já existe uma versão anexada.
  -- O primeiro arquivo de um documento novo é sempre aceito.
  if d.renewal_mode = 'apos_vencimento' and d.current_version_id is not null
     and d.expiry_date is not null and public.app_today() <= d.expiry_date then
    raise exception 'Regra "renovação após vencimento": a nova emissão só é aceita a partir de %.',
      to_char(d.expiry_date + 1, 'DD/MM/YYYY');
  end if;
  if v_req_expiry and p_expiry_date is null then
    raise exception 'Esta categoria exige data de vencimento.';
  end if;
  if p_expiry_date is not null and p_issue_date is not null and p_expiry_date < p_issue_date then
    raise exception 'O vencimento não pode ser anterior à emissão.';
  end if;

  perform set_config('pragmatic.trusted', 'on', true);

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

  update public.renewal_tasks
     set status = 'concluida', resulting_version_id = v_new,
         result_notes = coalesce(nullif(trim(result_notes), ''), 'Documento renovado — versão ' || v_num || ' anexada.')
   where document_id = d.id and public.is_open_task_status(status);

  if p_task_id is not null then
    insert into public.task_events (task_id, actor_id, event, note)
    values (p_task_id, auth.uid(), 'versao_anexada', 'Versão ' || v_num || ' — ' || p_file_name);
  end if;

  update public.documents
     set current_version_id = v_new, issue_date = p_issue_date, expiry_date = p_expiry_date,
         document_number = coalesce(p_document_number, document_number), condition_met = false
   where id = d.id;

  perform set_config('pragmatic.trusted', 'off', true);
  return v_new;
end $$;

insert into public.document_categories
  (name, category_group, requires_expiry, is_certificate, is_license, default_issuer, issuer_portal_url, sort_order, is_system)
values
  ('AVCB – Auto de Vistoria do Corpo de Bombeiros', 'municipal', true, false, true, 'Corpo de Bombeiros Militar', null, 35, true),
  ('CLCB – Certificado de Licença do Corpo de Bombeiros', 'municipal', true, false, true, 'Corpo de Bombeiros Militar', null, 36, true)
on conflict (name) do nothing;

insert into public.document_renewal_rules (category_id, renewal_mode, lead_days, alert_days, instructions)
select c.id, 'antecipada', r.lead, r.alert, r.instr
  from (values
    ('AVCB – Auto de Vistoria do Corpo de Bombeiros', 90, 120,
     'Pedir a renovação no sistema do Corpo de Bombeiros do estado com antecedência: a vistoria pode demorar. Conferir projeto aprovado, extintores, sinalização e laudos (elétrico, brigada) antes do pedido.'),
    ('CLCB – Certificado de Licença do Corpo de Bombeiros', 60, 90,
     'Pedir a renovação no sistema do Corpo de Bombeiros do estado. Conferir a declaração de atendimento às medidas de segurança e os extintores dentro da validade.')
  ) as r(cat, lead, alert, instr)
  join public.document_categories c on c.name = r.cat
on conflict (category_id) do nothing;

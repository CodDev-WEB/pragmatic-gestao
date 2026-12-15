-- =============================================================================
-- Endurecimento de segurança (auditoria de autorização — ver docs/SEGURANCA.md)
--
-- S1  Tarefas: UPDATE não pode trocar documento/origem/ciclo; a versão que
--     conclui a tarefa precisa pertencer ao mesmo documento (BOLA).
-- S2  Documentos: current_version_id, company_id e condition_met só mudam pelas
--     funções controladas (add_document_version / set_renewal_condition).
-- S3  Auditoria: a equipe só vê registros de documentos/versões/tarefas que
--     consegue ler.
-- S4  log_file_access: só registra acesso a arquivos que o usuário pode ler.
-- =============================================================================

-- Marcador de contexto confiável, válido só dentro da transação atual.
create or replace function public.in_trusted_context()
returns boolean language sql stable
as $$ select coalesce(current_setting('pragmatic.trusted', true), '') = 'on' $$;

-- S2 ------------------------------------------------------------------------
create or replace function public.documents_guard_columns()
returns trigger language plpgsql
as $$
begin
  if auth.uid() is null or public.in_trusted_context() then
    return new;   -- rotina do sistema ou função controlada
  end if;
  if tg_op = 'INSERT' then
    if new.current_version_id is not null then
      raise exception 'A versão do arquivo é definida apenas pelo upload.';
    end if;
    new.condition_met := false;
    return new;
  end if;
  if new.company_id is distinct from old.company_id then
    raise exception 'Não é permitido transferir um documento para outra empresa.';
  end if;
  if new.current_version_id is distinct from old.current_version_id then
    raise exception 'A versão atual só muda ao anexar um novo arquivo.';
  end if;
  if new.condition_met is distinct from old.condition_met then
    raise exception 'Use "marcar condição" para registrar a condição de renovação.';
  end if;
  return new;
end $$;

-- Roda antes do cálculo de situação (ordem alfabética dos triggers).
create trigger trg_documents_aaa_guard before insert or update on public.documents
  for each row execute function public.documents_guard_columns();

-- S1 ------------------------------------------------------------------------
create or replace function public.renewal_tasks_guard_columns()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.in_trusted_context() then
    if new.document_id is distinct from old.document_id
       or new.origin is distinct from old.origin
       or new.cycle_expiry_date is distinct from old.cycle_expiry_date
       or new.renewal_mode is distinct from old.renewal_mode then
      raise exception 'Documento, origem e ciclo da tarefa não podem ser alterados.';
    end if;
  end if;
  if new.resulting_version_id is not null and not exists (
       select 1 from public.document_versions v
        where v.id = new.resulting_version_id and v.document_id = new.document_id) then
    raise exception 'A versão informada não pertence ao documento desta tarefa.';
  end if;
  return new;
end $$;

create trigger trg_tasks_aaa_guard before insert or update on public.renewal_tasks
  for each row execute function public.renewal_tasks_guard_columns();

drop policy tasks_update on public.renewal_tasks;
create policy tasks_update on public.renewal_tasks for update to authenticated
  using (exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = document_id and public.can_write_group(c.category_group)))
  with check (exists (
    select 1 from public.documents d join public.document_categories c on c.id = d.category_id
     where d.id = document_id and public.can_write_group(c.category_group)));

-- Funções controladas passam a abrir o contexto confiável.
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

create or replace function public.set_renewal_condition(p_document_id uuid, p_met boolean, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
declare d public.documents; g public.category_group; t record;
begin
  select * into d from public.documents where id = p_document_id for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  select category_group into g from public.document_categories where id = d.category_id;
  if not public.is_staff() or not public.can_write_group(g) then raise exception 'Sem permissão.'; end if;
  if d.renewal_mode <> 'condicional' then raise exception 'O documento não usa renovação condicional.'; end if;
  if nullif(trim(p_note), '') is null then raise exception 'Descreva como a condição foi verificada.'; end if;

  perform set_config('pragmatic.trusted', 'on', true);
  update public.documents set condition_met = p_met where id = d.id;
  perform set_config('pragmatic.trusted', 'off', true);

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

revoke execute on function public.add_document_version(uuid, text, text, text, bigint, date, date, text, text, uuid) from public, anon;
revoke execute on function public.set_renewal_condition(uuid, boolean, text) from public, anon;

-- S3 ------------------------------------------------------------------------
drop policy audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select to authenticated
  using (
    public.is_admin()
    or (public.is_staff() and company_id is not null and (
         table_name in ('companies', 'company_contacts', 'company_users')
      or (table_name = 'documents' and exists (
            select 1 from public.documents d where d.id::text = record_id))
      or (table_name = 'document_versions' and exists (
            select 1 from public.document_versions v where v.id::text = record_id))
      or (table_name = 'renewal_tasks' and exists (
            select 1 from public.renewal_tasks t where t.id::text = record_id))
    )));

-- S4 ------------------------------------------------------------------------
create or replace function public.log_file_access(p_version_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if p_action not in ('DOWNLOAD', 'VIEW') then raise exception 'Ação inválida.'; end if;
  if not exists (
    select 1 from public.document_versions v
      join public.documents d on d.id = v.document_id
      join public.document_categories c on c.id = d.category_id
     where v.id = p_version_id and public.is_staff() and public.can_read_group(c.category_group)) then
    raise exception 'Sem permissão para este arquivo.';
  end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, company_id, new_data)
  select auth.uid(), p_action, 'document_versions', v.id::text, d.company_id,
         jsonb_build_object('file_name', v.file_name, 'document_id', d.id, 'version_number', v.version_number)
    from public.document_versions v join public.documents d on d.id = v.document_id
   where v.id = p_version_id;
end $$;
revoke execute on function public.log_file_access(uuid, text) from public, anon;

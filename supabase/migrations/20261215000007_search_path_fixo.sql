-- Fixa o search_path das funções auxiliares que ainda não o tinham
-- (alerta 0011 do Supabase: function_search_path_mutable).
-- Não muda o comportamento: elas já resolviam os nomes em "public".
alter function public.app_today() set search_path = public, pg_temp;
alter function public.compute_document_status(public.document_status, date, public.renewal_mode, boolean, integer, integer, public.task_status, date) set search_path = public, pg_temp;
alter function public.document_requests_guard() set search_path = public, pg_temp;
alter function public.documents_guard_columns() set search_path = public, pg_temp;
alter function public.in_trusted_context() set search_path = public, pg_temp;
alter function public.is_closed_request_status(public.request_status) set search_path = public, pg_temp;
alter function public.is_open_task_status(public.task_status) set search_path = public, pg_temp;
alter function public.is_valid_cnpj(text) set search_path = public, pg_temp;
alter function public.normalize_whatsapp(text) set search_path = public, pg_temp;
alter function public.only_digits(text) set search_path = public, pg_temp;
alter function public.request_status_label(public.request_status) set search_path = public, pg_temp;
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.storage_document_from_path(text) set search_path = public, pg_temp;

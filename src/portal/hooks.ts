import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import type { DocumentRequest, PortalDocument, RequestType } from '@/lib/types';

export function usePortalDocuments(companyId: string) {
  return useQuery({
    queryKey: ['portal-documents', companyId],
    queryFn: async () => unwrap(await supabase.rpc('portal_documents', { p_company_id: companyId })) as PortalDocument[],
  });
}

export function usePortalRequests(companyId: string) {
  return useQuery({
    queryKey: ['portal-requests', companyId],
    queryFn: async () => unwrap(await supabase.from('document_requests')
      .select('id, protocol, company_id, category_id, other_description, client_notes, status, created_at, updated_at, closed_at, channel, requested_by, document_id, priority, assignee_id, task_id, due_date')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(200)) as DocumentRequest[],
  });
}

export function useRequestTypes() {
  return useQuery({
    queryKey: ['request-types'],
    queryFn: async () => unwrap(await supabase.rpc('portal_request_types')) as RequestType[],
    staleTime: 10 * 60_000,
  });
}

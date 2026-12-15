import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import { ACTION_LABEL, TABLE_LABEL } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';
import { EmptyState, ErrorBox, Spinner } from './ui';
import type { AuditLog } from '@/lib/types';
import { useStaff } from '@/lib/queries';

const HIDDEN = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'company_id', 'current_version_id', 'socios']);
const FIELD_LABEL: Record<string, string> = {
  expiry_date: 'validade', issue_date: 'emissão', status: 'situação', renewal_mode: 'regra de renovação', title: 'nome',
  lead_days: 'antecedência', alert_days: 'alerta', assignee_id: 'responsável', renewal_assignee_id: 'responsável',
  condition_met: 'condição atendida', file_name: 'arquivo', version_number: 'versão', razao_social: 'razão social',
  contract_status: 'contrato', internal_owner_id: 'responsável interno', result_notes: 'resultado', is_current: 'versão atual',
};

function describe(v: unknown) {
  if (v === null || v === undefined || v === '') return '∅';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function AuditTimeline({ companyId, recordIds }: { companyId?: string; recordIds?: string[] }) {
  const staff = useStaff();
  const { data, isLoading, error } = useQuery({
    queryKey: ['audit', companyId, recordIds],
    queryFn: async () => {
      let q = supabase.from('audit_logs').select('*').order('occurred_at', { ascending: false }).limit(100);
      if (companyId) q = q.eq('company_id', companyId);
      if (recordIds) q = q.in('record_id', recordIds);
      return unwrap(await q) as AuditLog[];
    },
  });
  const name = (id: string | null) => id ? staff.data?.find((p) => p.id === id)?.full_name ?? 'Usuário' : 'Sistema (rotina automática)';

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!data?.length) return <EmptyState title="Sem registros de histórico" />;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {data.map((log) => {
        const keys = Object.keys(log.new_data ?? log.old_data ?? {}).filter((k) => !HIDDEN.has(k));
        return (
          <li key={log.id} className="relative">
            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
            <p className="text-sm text-slate-800">
              <strong className="font-medium">{ACTION_LABEL[log.action] ?? log.action}</strong> · {TABLE_LABEL[log.table_name] ?? log.table_name}
            </p>
            <p className="text-xs text-slate-500">{formatDateTime(log.occurred_at)} · {name(log.actor_id)}</p>
            {log.action === 'UPDATE' && keys.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                {keys.slice(0, 8).map((k) => (
                  <li key={k}><span className="text-slate-500">{FIELD_LABEL[k] ?? k}:</span> {describe(log.old_data?.[k])} → <strong className="font-medium">{describe(log.new_data?.[k])}</strong></li>
                ))}
              </ul>
            )}
            {(log.action === 'DOWNLOAD' || log.action === 'VIEW' || (log.action === 'INSERT' && log.table_name === 'document_versions')) && log.new_data && (
              <p className="mt-0.5 text-xs text-slate-600">{describe(log.new_data.file_name)}{log.new_data.version_number ? ` · v${log.new_data.version_number}` : ''}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

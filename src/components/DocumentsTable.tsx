import { useNavigate } from 'react-router-dom';
import { Paperclip } from 'lucide-react';
import { DocStatusBadge } from './StatusBadge';
import { daysLabel, formatDate } from '@/lib/format';
import { MODE_LABEL } from '@/lib/labels';
import type { DocumentView } from '@/lib/types';

export function DocumentsTable({ rows, showCompany = true }: { rows: DocumentView[]; showCompany?: boolean }) {
  const navigate = useNavigate();
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-5 py-2.5">Documento</th>
            {showCompany && <th className="px-3 py-2.5">Empresa</th>}
            <th className="px-3 py-2.5">Emissão</th>
            <th className="px-3 py-2.5">Validade</th>
            <th className="px-3 py-2.5">Regra</th>
            <th className="px-5 py-2.5">Situação</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((d) => (
            <tr key={d.id} onClick={() => navigate(`/documentos/${d.id}`)} className="cursor-pointer hover:bg-slate-50">
              <td className="px-5 py-3">
                <p className="flex items-center gap-1.5 font-medium text-slate-800">
                  {d.title}
                  {d.current_version_id ? <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-label="Com arquivo" /> : <span className="text-[11px] font-normal text-red-600">sem arquivo</span>}
                </p>
                <p className="text-xs text-slate-500">{d.category_name}{d.version_count > 1 && ` · ${d.version_count} versões`}</p>
              </td>
              {showCompany && <td className="px-3 py-3 text-slate-600">{d.razao_social}</td>}
              <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDate(d.issue_date)}</td>
              <td className="whitespace-nowrap px-3 py-3">
                <p className="text-slate-700">{formatDate(d.expiry_date)}</p>
                {d.days_to_expiry !== null && <p className={`text-xs ${d.days_to_expiry < 0 ? 'text-red-600' : d.days_to_expiry <= d.effective_alert_days ? 'text-amber-700' : 'text-slate-400'}`}>{daysLabel(d.days_to_expiry)}</p>}
              </td>
              <td className="px-3 py-3 text-xs text-slate-500">{MODE_LABEL[d.renewal_mode].split(' · ')[1]}</td>
              <td className="px-5 py-3"><DocStatusBadge status={d.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

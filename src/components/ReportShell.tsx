import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button, Card, EmptyState, ErrorBox, Spinner } from './ui';
import { displayValue, type ReportColumn, type ReportDocument } from '@/lib/export/types';
import { downloadXlsx } from '@/lib/export/xlsx';
import { openPrintWindow, printReport } from '@/lib/export/pdf';

const PREVIEW = 200;

export interface ReportShellProps<T> {
  reportKey: string;
  title: string;
  description: string;
  filters: ReactNode;
  /** Filtros aplicados, em texto (vão para o arquivo e para o registro de exportação) */
  lines: string[];
  filterValues: Record<string, unknown>;
  columns: ReportColumn<T>[];
  rows: T[] | undefined;
  loading: boolean;
  error: unknown;
  summary?: ReactNode;
  /** Mensagem quando faltam filtros obrigatórios */
  notReady?: string | null;
}

export function ReportShell<T>(p: ReportShellProps<T>) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<unknown>(null);

  const doc = (): ReportDocument<T> => ({
    key: p.reportKey, title: p.title, lines: p.lines, columns: p.columns, rows: p.rows ?? [],
    generatedBy: profile?.full_name || profile?.email || 'usuário', generatedAt: new Date(),
  });

  // Registra a exportação ANTES de gerar o arquivo: sem registro, não há exportação.
  async function log(format: 'xlsx' | 'pdf') {
    unwrap(await supabase.rpc('log_report_export', {
      p_report: p.reportKey, p_format: format, p_filters: p.filterValues, p_row_count: p.rows?.length ?? 0,
    }));
    qc.invalidateQueries({ queryKey: ['report-exports'] });
  }

  async function exportXlsx() {
    setBusy('xlsx'); setExportError(null);
    try { await log('xlsx'); downloadXlsx(doc()); } catch (e) { setExportError(e); } finally { setBusy(null); }
  }
  async function exportPdf() {
    const win = openPrintWindow();   // aberta no clique, antes de qualquer espera
    setBusy('pdf'); setExportError(null);
    try {
      if (!win) throw new Error('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.');
      await log('pdf'); printReport(win, doc());
    } catch (e) { win?.close(); setExportError(e); } finally { setBusy(null); }
  }

  const rows = p.rows ?? [];
  const canExport = !p.loading && !p.error && !p.notReady && p.rows !== undefined;
  const numeric = (t?: string) => t === 'number' || t === 'percent';

  return (
    <div className="space-y-4">
      <Card>
        <p className="mb-4 text-sm text-slate-600">{p.description}</p>
        {p.filters}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">{p.notReady ?? (p.loading ? 'Carregando…' : `${rows.length} registro(s)`)} · As exportações ficam registradas.</p>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!canExport} loading={busy === 'xlsx'} onClick={() => void exportXlsx()}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
            <Button variant="secondary" disabled={!canExport} loading={busy === 'pdf'} onClick={() => void exportPdf()}><Printer className="h-4 w-4" /> PDF</Button>
          </div>
        </div>
        {exportError ? <div className="mt-3"><ErrorBox error={exportError} /></div> : null}
      </Card>

      {p.summary}

      <Card>
        {p.notReady ? <EmptyState title={p.notReady} /> : p.loading ? <Spinner /> : p.error ? <ErrorBox error={p.error} /> : !rows.length ? (
          <EmptyState title="Nenhum registro para os filtros escolhidos" />
        ) : (
          <>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-y border-slate-100 bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>{p.columns.map((c) => <th key={c.key} className={`px-3 py-2.5 first:pl-5 last:pr-5 ${numeric(c.type) ? 'text-right' : ''}`}>{c.label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, PREVIEW).map((r, i) => (
                    <tr key={i}>{p.columns.map((c) => (
                      <td key={c.key} className={`px-3 py-2 text-slate-700 first:pl-5 last:pr-5 ${numeric(c.type) ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{displayValue(c.type, c.value(r))}</td>
                    ))}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > PREVIEW && <p className="mt-3 text-xs text-slate-500">Mostrando {PREVIEW} de {rows.length}. A exportação inclui todos.</p>}
          </>
        )}
      </Card>
    </div>
  );
}

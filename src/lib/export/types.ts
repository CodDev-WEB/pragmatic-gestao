/** Horário de Brasília em todos os relatórios, independentemente do computador. */
export const TZ = 'America/Sao_Paulo';
export const stamp = (d: Date) => d.toLocaleString('pt-BR', { timeZone: TZ });

export type CellType = 'text' | 'number' | 'date' | 'datetime' | 'percent';

export interface ReportColumn<T> {
  key: string;
  label: string;
  type?: CellType;
  /** Largura aproximada em caracteres (Excel) */
  width?: number;
  value: (row: T) => string | number | null | undefined;
}

export interface ReportDocument<T> {
  /** Identificador do relatório, usado no nome do arquivo e no registro de exportação */
  key: string;
  title: string;
  /** Linhas descritivas: filtros aplicados, resumo etc. */
  lines: string[];
  columns: ReportColumn<T>[];
  rows: T[];
  generatedBy: string;
  generatedAt: Date;
}

/** Valor já formatado para exibição (tabela, PDF). */
export function displayValue(type: CellType | undefined, v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  switch (type) {
    case 'number': return typeof v === 'number' ? v.toLocaleString('pt-BR') : String(v);
    case 'percent': return typeof v === 'number' ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : String(v);
    case 'date': { const s = String(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s; }
    case 'datetime': return new Date(String(v)).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: TZ });
    default: return String(v);
  }
}

export function fileName(doc: ReportDocument<unknown>, ext: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(doc.generatedAt).map((x) => [x.type, x.value]));
  return `pragmatic-${doc.key}-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}.${ext}`;
}

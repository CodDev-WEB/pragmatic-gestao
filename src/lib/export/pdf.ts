// PDF pelo diálogo de impressão do navegador ("Salvar como PDF"). Nenhum dado sai do computador.
// O relatório é montado numa janela própria, com folha de estilo de impressão e identidade PRAGMATIC.
import { displayValue, fileName, stamp, type ReportDocument } from './types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildPrintHtml<T>(doc: ReportDocument<T>) {
  const numeric = (t?: string) => t === 'number' || t === 'percent';
  const head = doc.columns.map((c) => `<th class="${numeric(c.type) ? 'n' : ''}">${esc(c.label)}</th>`).join('');
  const body = doc.rows.length
    ? doc.rows.map((r) => `<tr>${doc.columns.map((c) => `<td class="${numeric(c.type) ? 'n' : ''}">${esc(displayValue(c.type, c.value(r)))}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${doc.columns.length}" class="empty">Nenhum registro para os filtros escolhidos.</td></tr>`;
  const landscape = doc.columns.length > 6;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${esc(fileName(doc as ReportDocument<unknown>, 'pdf').replace(/\.pdf$/, ''))}</title>
<style>
  @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 14mm 12mm 16mm;
    @bottom-left { content: "PRAGMATIC – Contabilidade, Perícia e Auditoria"; font: 8pt Arial, sans-serif; color: #64748b; }
    @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt Arial, sans-serif; color: #64748b; } }
  * { box-sizing: border-box; }
  body { font: 9.5pt/1.35 Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #dcb484; padding-bottom: 8px; margin-bottom: 10px; }
  .brand { font-size: 15pt; color: #022135; letter-spacing: 3px; font-family: Georgia, "Times New Roman", serif; }
  .brand small { display: block; font-size: 7.5pt; font-weight: 400; letter-spacing: 1.5px; color: #7c552a; text-transform: uppercase; font-family: Arial, sans-serif; }
  h1 { font-size: 13pt; margin: 0; text-align: right; }
  .meta { color: #475569; font-size: 8.5pt; margin: 0 0 10px; }
  .meta p { margin: 1px 0; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { background: #022135; color: #fff; text-align: left; font-weight: 600; padding: 5px 6px; font-size: 8.5pt; }
  td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  tr { break-inside: avoid; }
  .n { text-align: right; white-space: nowrap; }
  .empty { text-align: center; color: #64748b; padding: 16px; }
  .hint { margin-top: 14px; font-size: 8pt; color: #64748b; }
  @media screen { body { max-width: 1100px; margin: 20px auto; padding: 0 16px; } .hint { display: block; } }
  @media print { .hint { display: none; } }
</style></head><body>
<header><div class="brand">PRAGMATIC<small>Contabilidade, Perícia e Auditoria</small></div><h1>${esc(doc.title)}</h1></header>
<div class="meta">${doc.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
<p>Gerado em ${esc(stamp(doc.generatedAt))} por ${esc(doc.generatedBy)} · ${doc.rows.length} registro(s)</p></div>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
<p class="hint">Na janela de impressão, escolha "Salvar como PDF".</p>
</body></html>`;
}

/** Deve ser chamada diretamente no clique, para o navegador não bloquear a janela. */
export function openPrintWindow(): Window | null {
  return window.open('', '_blank');
}

export function printReport<T>(win: Window, doc: ReportDocument<T>) {
  win.opener = null;
  win.document.open();
  win.document.write(buildPrintHtml(doc));
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

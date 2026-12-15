export function onlyDigits(v: string | null | undefined) {
  return (v ?? '').replace(/\D/g, '');
}

export function formatCnpj(v: string | null | undefined) {
  const d = onlyDigits(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function isValidCnpj(v: string) {
  const c = onlyDigits(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const s = w.reduce((acc, wi, i) => acc + Number(c[i]) * wi, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export function formatPhone(v: string | null | undefined): string {
  const d = onlyDigits(v);
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return `+55 ${formatPhone(d.slice(2))}`;
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return v ?? '';
}

/** Datas "YYYY-MM-DD" do banco, exibidas sem conversão de fuso. */
export function formatDate(v: string | null | undefined) {
  if (!v) return '—';
  const [y, m, d] = v.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatDateTime(v: string | null | undefined) {
  if (!v) return '—';
  return new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
}

export function formatBytes(n: number | null | undefined) {
  if (!n && n !== 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export function daysLabel(days: number | null | undefined) {
  if (days === null || days === undefined) return '';
  if (days < 0) return `venceu há ${-days} dia${days === -1 ? '' : 's'}`;
  if (days === 0) return 'vence hoje';
  return `vence em ${days} dia${days === 1 ? '' : 's'}`;
}

/** "Hoje" no fuso de Brasília, formato YYYY-MM-DD. */
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

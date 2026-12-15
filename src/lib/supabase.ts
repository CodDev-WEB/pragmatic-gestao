import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Converte erros do Supabase/Postgres em mensagens legíveis. */
export function errorMessage(e: unknown): string {
  if (!e) return 'Erro desconhecido.';
  if (typeof e === 'string') return e;
  const err = e as { message?: string; code?: string; details?: string };
  if (err.code === '23505') return 'Registro duplicado: já existe um cadastro com estes dados.';
  if (err.code === '23514') return 'Dados inválidos: verifique os campos (ex.: CNPJ, datas).';
  if (err.code === '42501') return 'Você não tem permissão para esta operação.';
  if (err.code === '23503') return 'Este registro está vinculado a outros e não pode ser removido.';
  return err.message ?? 'Erro inesperado.';
}

/** Lança o erro de uma resposta do Supabase, ou devolve os dados. */
export function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw new Error(errorMessage(res.error));
  return res.data as T;
}

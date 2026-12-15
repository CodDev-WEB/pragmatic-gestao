import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from './supabase';
import type { CategoryGroup, Category, Profile, RenewalRule } from './types';
import { useAuth } from '@/contexts/AuthContext';

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => unwrap(await supabase.from('document_categories').select('*').order('sort_order').order('name')) as Category[],
    staleTime: 5 * 60_000,
  });
}

export function useRules() {
  return useQuery({
    queryKey: ['rules'],
    queryFn: async () => unwrap(await supabase.from('document_renewal_rules').select('*')) as RenewalRule[],
    staleTime: 5 * 60_000,
  });
}

export function useStaff() {
  return useQuery({
    queryKey: ['staff'],
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').neq('role', 'cliente').eq('active', true).order('full_name')) as Profile[],
    staleTime: 5 * 60_000,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('system_settings').select('key, value')) as { key: string; value: unknown }[];
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      return {
        allowZip: map.allow_zip === true,
        maxMb: Number(map.max_file_mb ?? 25),
        extensions: (map.allowed_extensions as string[] | undefined) ?? undefined,
        raw: rows,
      };
    },
    staleTime: 5 * 60_000,
  });
}

/** Grupos de documentos em que o perfil atual pode gravar. */
export function useWritableGroups() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['writable-groups', profile?.role],
    enabled: !!profile,
    queryFn: async () => {
      const all: CategoryGroup[] = ['societario', 'fiscal', 'municipal', 'profissional', 'contabil', 'outros'];
      if (profile?.role === 'admin') return all;
      const rows = unwrap(await supabase.from('role_category_access').select('category_group')
        .eq('role', profile!.role).eq('can_write', true)) as { category_group: CategoryGroup }[];
      return rows.map((r) => r.category_group);
    },
  });
}

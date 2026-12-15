import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, unwrap } from '@/lib/supabase';
import type { PortalCompany } from '@/lib/types';
import { useAuth } from '@/contexts/AuthContext';

interface PortalState {
  companies: PortalCompany[];
  company: PortalCompany | null;
  setCompanyId: (id: string) => void;
  loading: boolean;
  error: unknown;
}
const Ctx = createContext<PortalState | null>(null);

export function PortalProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const key = `pragmatic.portal.company.${profile?.id}`;
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(key));
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['portal-companies'],
    queryFn: async () => unwrap(await supabase.rpc('portal_companies')) as PortalCompany[],
  });
  useEffect(() => {
    if (data.length && !data.some((c) => c.id === selected)) setSelected(data[0].id);
  }, [data, selected]);

  const value: PortalState = {
    companies: data,
    company: data.find((c) => c.id === selected) ?? null,
    setCompanyId: (id) => { setSelected(id); localStorage.setItem(key, id); },
    loading: isLoading,
    error,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePortal() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePortal fora do PortalProvider');
  return c;
}

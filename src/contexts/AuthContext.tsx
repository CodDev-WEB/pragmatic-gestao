import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
  /** A pessoa chegou pelo link de "Esqueci minha senha" e precisa definir uma senha nova. */
  recovering: boolean;
  finishRecovery: () => void;
}

export const RECOVERY_PATH = '/redefinir-senha';
const RECOVERY_KEY = 'pragmatic-recuperacao-senha';
// Lido antes de o roteador mexer no endereço: o link do e-mail chega em /redefinir-senha#...type=recovery.
const arrivedByRecoveryLink = typeof window !== 'undefined'
  && (window.location.pathname === RECOVERY_PATH || /type=recovery/.test(window.location.hash))
  && !/error/.test(window.location.hash);

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(() => {
    if (arrivedByRecoveryLink) sessionStorage.setItem(RECOVERY_KEY, '1');
    return sessionStorage.getItem(RECOVERY_KEY) === '1';
  });

  async function loadProfile(userId: string | undefined) {
    if (!userId) { setProfile(null); setProfileError(null); return; }
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Perfil de usuário não encontrado. Fale com o administrador.');
      setProfile(data as Profile);
      setProfileError(null);
    } catch (e) {
      setProfile(null);
      setProfileError((e as Error).message || 'Não foi possível carregar seu perfil.');
    }
  }

  useEffect(() => {
    supabase.auth.getSession()
      .then(async ({ data }) => {
        setSession(data.session);
        await loadProfile(data.session?.user.id);
      })
      .catch((e) => setProfileError((e as Error).message))
      .finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') { sessionStorage.setItem(RECOVERY_KEY, '1'); setRecovering(true); }
      if (event === 'SIGNED_OUT') { sessionStorage.removeItem(RECOVERY_KEY); setRecovering(false); }
      // Evita chamadas ao Supabase dentro do callback (recomendação da biblioteca).
      setTimeout(() => { void loadProfile(s?.user.id); }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    session, profile, loading, profileError,
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
    },
    async signOut() { await supabase.auth.signOut(); },
    async reloadProfile() { await loadProfile(session?.user.id); },
    recovering,
    finishRecovery() {
      sessionStorage.removeItem(RECOVERY_KEY);
      setRecovering(false);
      window.history.replaceState(null, '', '/');
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

/** Permissões derivadas do perfil (as regras definitivas estão no RLS do banco). */
export function usePermissions() {
  const { profile } = useAuth();
  const role = profile?.role;
  return {
    role,
    isAdmin: role === 'admin',
    isStaff: !!role && role !== 'cliente',
    canManageCompanies: role === 'admin' || role === 'contabil' || role === 'legalizacao',
  };
}

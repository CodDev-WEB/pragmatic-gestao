import { useState, type FormEvent } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null); setLoading(true);
    try { await signIn(email.trim(), password); } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  }

  async function forgot() {
    setError(null); setInfo(null);
    if (!email.trim()) { setError('Informe seu e-mail para redefinir a senha.'); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    if (error) setError(error.message); else setInfo('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  }

  return (
    <div className="flex min-h-screen">
      <div className="hidden flex-1 flex-col justify-between bg-brand-900 p-12 text-white lg:flex">
        <div>
          <p className="text-2xl font-bold tracking-wide">PRAGMATIC</p>
          <p className="text-sm text-brand-200">Contabilidade, Perícia e Auditoria</p>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">Central de Gestão Documental</h1>
          <p className="mt-3 text-brand-100">Empresas, documentos, certidões e vencimentos sob controle — com renovação preventiva antes que o cliente precise pedir.</p>
        </div>
        <p className="text-xs text-brand-300">Acesso restrito. Todas as operações são registradas.</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div className="lg:hidden">
            <p className="text-xl font-bold text-brand-900">PRAGMATIC</p>
            <p className="text-xs text-slate-500">Central de Gestão</p>
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Entrar</h2>
          <Field label="E-mail" required>
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Senha" required>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {info && <p className="text-sm text-emerald-700">{info}</p>}
          <Button type="submit" loading={loading} className="w-full">Entrar</Button>
          <button type="button" onClick={forgot} className="w-full text-center text-sm text-brand-700 hover:underline">Esqueci minha senha</button>
        </form>
      </div>
    </div>
  );
}

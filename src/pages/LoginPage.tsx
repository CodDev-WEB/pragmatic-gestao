import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Brand } from '@/components/layout/Brand';
import { Button, Field, Input } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

export default function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => { document.title = 'Entrar · PRAGMATIC Gestão'; }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null); setInfo(null); setLoading(true);
    try { await signIn(email.trim(), password); }
    catch (err) {
      const msg = (err as Error).message;
      setError(/invalid login credentials/i.test(msg) ? 'E-mail ou senha incorretos. Confira os dados e tente novamente.' : msg);
    }
    finally { setLoading(false); }
  }

  async function forgot() {
    setError(null); setInfo(null);
    if (!email.trim()) { setError('Informe seu e-mail acima para receber o link de redefinição de senha.'); return; }
    setSending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setSending(false);
    if (error) setError(error.message); else setInfo('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  }

  return (
    <div className="flex min-h-screen min-h-dvh bg-canvas">
      <aside className="hidden w-[42%] max-w-xl flex-col justify-between bg-brand-900 p-12 text-white lg:flex">

        <Brand tone="dark" size="lg" />
        <div className="max-w-sm">
          <span aria-hidden className="mb-5 block h-px w-12 bg-gold-300" />
          <p className="font-display text-3xl leading-snug">Central de Gestão Documental</p>
          <p className="mt-3 text-sm leading-6 text-brand-100">Cadastro de empresas, guarda de documentos e controle de validade das certidões dos clientes do escritório.</p>
        </div>
        <p className="text-xs text-brand-200">Acesso restrito à equipe e aos clientes cadastrados. Os acessos ficam registrados.</p>
      </aside>
      <main className="flex flex-1 items-center justify-center p-5 sm:p-8">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <Brand tone="light" size="sm" subtitle="Central de Gestão" className="lg:hidden" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">Entrar</h1>
            <p className="mt-1 text-sm text-slate-600">Use o e-mail e a senha que o escritório cadastrou para você.</p>
          </div>
          <Field label="E-mail" required>
            <Input type="email" name="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
              value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <div>
            <label htmlFor="login-senha" className="mb-1.5 block text-sm font-medium text-slate-700 sm:text-xs">Senha<span className="text-red-600" aria-hidden> *</span></label>
            <div className="relative">
              <Input id="login-senha" type={show ? 'text' : 'password'} name="password" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} required aria-required className="pr-12" />
              <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls="login-senha"
                aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-600 hover:text-slate-900">
                {show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {info && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{info}</p>}
          <Button type="submit" loading={loading} className="w-full">{loading ? 'Entrando…' : 'Entrar'}</Button>
          <button type="button" onClick={forgot} disabled={sending}
            className="flex min-h-11 w-full items-center justify-center text-sm font-medium text-brand-700 hover:underline disabled:opacity-60 sm:min-h-9">
            {sending ? 'Enviando link…' : 'Esqueci minha senha'}
          </button>
        </form>
      </main>
    </div>
  );
}

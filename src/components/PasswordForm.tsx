import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export const MIN_PASSWORD = 10;

/** Traduz os erros do Supabase Auth na troca de senha. */
function passwordError(e: { message?: string; code?: string }): string {
  const msg = e.message ?? '';
  if (e.code === 'same_password' || /different from the old/i.test(msg)) return 'A nova senha precisa ser diferente da atual.';
  if (e.code === 'weak_password' || /weak|at least/i.test(msg)) return `Senha fraca. Use pelo menos ${MIN_PASSWORD} caracteres, misturando letras e números.`;
  if (/session|jwt|expired/i.test(msg)) return 'Sua sessão expirou. Entre de novo e repita a troca.';
  return msg || 'Não foi possível trocar a senha. Tente novamente.';
}

function PasswordInput({ id, value, onChange, autoComplete, show }:
  { id: string; value: string; onChange: (v: string) => void; autoComplete: string; show: boolean }) {
  return <Input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value}
    onChange={(e) => onChange(e.target.value)} required />;
}

/**
 * Formulário de nova senha. Com `email`, pede a senha atual e a confere antes de trocar
 * (tela Minha conta). Sem `email`, só pede a nova senha (retorno do link de recuperação).
 */
export function PasswordForm({ email, submitLabel, onDone }: { email?: string; submitLabel: string; onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [fieldError, setFieldError] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const fe: typeof fieldError = {};
    if (email && !current) fe.current = 'Informe a senha atual.';
    if (next.length < MIN_PASSWORD) fe.next = `Use pelo menos ${MIN_PASSWORD} caracteres.`;
    else if (email && next === current) fe.next = 'A nova senha precisa ser diferente da atual.';
    if (!fe.next && confirm !== next) fe.confirm = 'As duas senhas não são iguais.';
    setFieldError(fe);
    if (Object.keys(fe).length) return;

    setSaving(true);
    try {
      if (email) {
        const { error: authErr } = await supabase.auth.signInWithPassword({ email, password: current });
        if (authErr) { setFieldError({ current: 'Senha atual incorreta.' }); return; }
      }
      const { error: upErr } = await supabase.auth.updateUser({ password: next });
      if (upErr) { setError(passwordError(upErr)); return; }
      setCurrent(''); setNext(''); setConfirm('');
      onDone();
    } catch (err) {
      setError(passwordError(err as Error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-sm space-y-5">
      {email && (
        <Field label="Senha atual" required error={fieldError.current}>
          <PasswordInput id="senha-atual" value={current} onChange={setCurrent} autoComplete="current-password" show={show} />
        </Field>
      )}
      <Field label="Nova senha" required error={fieldError.next} hint={`Pelo menos ${MIN_PASSWORD} caracteres. Evite datas e nomes.`}>
        <PasswordInput id="senha-nova" value={next} onChange={setNext} autoComplete="new-password" show={show} />
      </Field>
      <Field label="Repita a nova senha" required error={fieldError.confirm}>
        <PasswordInput id="senha-confirmacao" value={confirm} onChange={setConfirm} autoComplete="new-password" show={show} />
      </Field>
      <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}
        className="flex min-h-11 items-center gap-2 text-sm text-slate-600 hover:text-slate-900 sm:min-h-9">
        {show ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
        {show ? 'Ocultar senhas' : 'Mostrar senhas'}
      </button>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <Button type="submit" loading={saving}>{saving ? 'Salvando…' : submitLabel}</Button>
    </form>
  );
}

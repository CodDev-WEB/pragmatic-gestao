import { useEffect } from 'react';
import { Brand } from '@/components/layout/Brand';
import { PasswordForm } from '@/components/PasswordForm';
import { useAuth } from '@/contexts/AuthContext';

/** Aberta pelo link de "Esqueci minha senha": a pessoa já está autenticada pelo link e define a senha nova. */
export default function ResetPasswordPage() {
  const { session, finishRecovery, signOut } = useAuth();

  useEffect(() => { document.title = 'Definir nova senha · PRAGMATIC Gestão'; }, []);

  return (
    <div className="flex min-h-screen min-h-dvh items-center justify-center bg-canvas p-5 sm:p-8">
      <main className="w-full max-w-sm space-y-6">
        <Brand tone="light" size="sm" subtitle="Central de Gestão" />
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-slate-900">Definir nova senha</h1>
          <p className="mt-1 text-sm text-slate-500">
            Conta: <span className="font-medium text-slate-700 wrap-anywhere">{session?.user.email}</span>
          </p>
        </div>
        <PasswordForm submitLabel="Salvar nova senha" onDone={finishRecovery} />
        <button type="button" onClick={() => void signOut()}
          className="flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline sm:min-h-9">
          Cancelar e sair
        </button>
      </main>
    </div>
  );
}

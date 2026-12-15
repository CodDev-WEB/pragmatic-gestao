import { Brand } from '@/components/layout/Brand';
import { Button } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

export default function ClientPendingPage({ inactive, noCompany }: { inactive?: boolean; noCompany?: boolean }) {
  const { signOut, profile } = useAuth();
  return (
    <div className="flex min-h-screen min-h-dvh items-center justify-center p-6">
      <div className="max-w-md rounded-lg border border-line border-t-4 border-t-gold-300 bg-white p-8 text-center">
        <Brand tone="light" className="justify-center" />
        <h1 className="mt-6 text-lg font-semibold text-slate-900">{inactive ? 'Acesso desativado' : noCompany ? 'Nenhuma empresa vinculada' : 'Acesso pendente'}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {inactive
            ? 'Seu usuário está desativado. Fale com a equipe PRAGMATIC.'
            : `${profile?.full_name}, seu usuário ainda não está ligado a nenhuma empresa. Peça a liberação à equipe PRAGMATIC.`}
        </p>
        <Button variant="secondary" className="mt-6" onClick={signOut}>Sair</Button>
      </div>
    </div>
  );
}

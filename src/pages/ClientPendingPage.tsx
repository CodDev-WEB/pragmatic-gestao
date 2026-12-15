import { Button } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

export default function ClientPendingPage({ inactive, noCompany }: { inactive?: boolean; noCompany?: boolean }) {
  const { signOut, profile } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-lg font-bold text-brand-900">PRAGMATIC</p>
        <h1 className="mt-4 text-base font-semibold">{inactive ? 'Acesso desativado' : noCompany ? 'Nenhuma empresa vinculada' : 'Acesso pendente'}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {inactive
            ? 'Seu usuário está desativado. Fale com a equipe PRAGMATIC.'
            : `Olá, ${profile?.full_name}. Seu usuário ainda não foi vinculado a nenhuma empresa. Solicite à equipe PRAGMATIC a liberação do acesso.`}
        </p>
        <Button variant="secondary" className="mt-6" onClick={signOut}>Sair</Button>
      </div>
    </div>
  );
}

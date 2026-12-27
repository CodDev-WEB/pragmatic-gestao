import { useEffect, useState } from 'react';
import { Card, InfoRow, PageHeader } from '@/components/ui';
import { PasswordForm } from '@/components/PasswordForm';
import { useAuth } from '@/contexts/AuthContext';
import { ROLE_LABEL } from '@/lib/labels';

export default function AccountPage() {
  const { session, profile } = useAuth();
  const [done, setDone] = useState(false);
  const email = session?.user.email ?? '';

  useEffect(() => { document.title = 'Minha conta · PRAGMATIC Gestão'; }, []);

  return (
    <div className="max-w-2xl">
      <PageHeader title="Minha conta" subtitle="Seus dados de acesso ao sistema." />
      <div className="space-y-6">
        <Card title="Dados de acesso">
          <dl className="space-y-3">
            <InfoRow label="Nome" value={profile?.full_name} />
            <InfoRow label="E-mail" value={email} />
            <InfoRow label="Perfil" value={profile ? ROLE_LABEL[profile.role] : ''} />
          </dl>
        </Card>
        <Card title="Trocar senha">
          {done && (
            <p role="status" className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Senha trocada. Use a nova senha no próximo acesso.
            </p>
          )}
          <PasswordForm email={email} submitLabel="Trocar senha" onDone={() => setDone(true)} />
        </Card>
      </div>
    </div>
  );
}

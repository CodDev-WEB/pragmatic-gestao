import { Card } from '@/components/ui';
import { ContactsPanel } from '@/components/ContactsPanel';
import { usePortal } from './PortalContext';

export default function PortalContacts() {
  const { company } = usePortal();
  return (
    <>
      <h1 className="mb-1 text-xl font-semibold text-slate-900">Contatos autorizados</h1>
      <p className="mb-5 text-sm text-slate-500">
        Pessoas da sua empresa que podem receber documentos da PRAGMATIC (inclusive por WhatsApp). Mantenha esta lista atualizada.
      </p>
      <Card><ContactsPanel companyId={company!.id} /></Card>
    </>
  );
}

import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, FileText, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui';

/**
 * Página pública do link enviado por WhatsApp (/d/:token).
 * O arquivo só é liberado no clique, e não ao abrir a página. Assim a prévia de link do
 * WhatsApp não conta como acesso e não consome nada.
 */
export default function SharePage() {
  const { token = '' } = useParams<{ token: string }>();
  const valid = /^[0-9a-f]{64}$/.test(token);
  const [state, setState] = useState<{ loading: boolean; error: string | null; final?: boolean; done: { title: string; file: string } | null }>(
    { loading: false, error: valid ? null : 'Link inválido. Confira se copiou o endereço completo.', done: null });

  async function download() {
    setState({ loading: true, error: null, done: null });
    const { data, error } = await supabase.functions.invoke('share', { body: { token } });
    if (error || !data?.url) {
      let msg = 'Não foi possível abrir o documento agora. Tente novamente.';
      try { const body = await (error as { context?: Response })?.context?.json(); if (body?.error) msg = body.error; } catch { /* sem corpo */ }
      if (data?.error) msg = data.error;
      // Link inválido, expirado ou cancelado: não adianta tentar de novo.
      setState({ loading: false, error: msg, final: /inválido|expirou|cancelado/i.test(msg), done: null });
      return;
    }
    setState({ loading: false, error: null, done: { title: data.document_title, file: data.file_name } });
    window.location.assign(data.url);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-lg font-semibold tracking-wide text-slate-900">PRAGMATIC</p>
        <p className="text-xs uppercase tracking-wider text-slate-500">Contabilidade, Perícia e Auditoria</p>
        <FileText className="mx-auto mt-6 h-10 w-10 text-brand-600" />
        <h1 className="mt-3 text-base font-semibold text-slate-800">Documento enviado pela PRAGMATIC</h1>
        {state.done ? (
          <p className="mt-2 text-sm text-slate-600">O download de <strong>{state.done.file}</strong> ({state.done.title}) foi iniciado.</p>
        ) : (
          <p className="mt-2 text-sm text-slate-600">Clique para baixar. O link é pessoal, tem validade limitada e cada acesso é registrado.</p>
        )}
        {state.error && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
        {valid && !state.final && (
          <Button className="mt-6 w-full" loading={state.loading} onClick={() => void download()}>
            <Download className="h-4 w-4" /> {state.done ? 'Baixar novamente' : 'Baixar documento'}
          </Button>
        )}
        <p className="mt-6 flex items-center justify-center gap-1 text-xs text-slate-400"><ShieldCheck className="h-3.5 w-3.5" /> Não repasse este link.</p>
      </div>
    </div>
  );
}

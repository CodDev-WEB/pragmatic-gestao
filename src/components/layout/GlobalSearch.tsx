import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileText, Inbox, ListChecks, Search } from 'lucide-react';
import { supabase, unwrap } from '@/lib/supabase';
import { formatCnpj, formatDate } from '@/lib/format';
import { Kbd } from '@/components/ui';
import { DocStatusBadge, RequestStatusBadge, TaskStatusBadge } from '../StatusBadge';
import type { DocumentStatus, RequestStatus, TaskStatus } from '@/lib/types';

interface Results {
  companies?: { id: string; razao_social: string; nome_fantasia: string | null; cnpj: string; responsavel_nome: string | null }[];
  documents?: { id: string; title: string; category_name: string; razao_social: string; status: DocumentStatus; expiry_date: string | null }[];
  tasks?: { id: string; document_title: string; razao_social: string; status: TaskStatus; due_date: string }[];
  requests?: { id: string; protocol: string; document_label: string; razao_social: string; status: RequestStatus; created_at: string }[];
}

export function GlobalSearch() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const navigate = useNavigate();

  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  // Atalho: Ctrl/⌘ K em qualquer lugar; "/" quando não se está digitando.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault(); input.current?.focus(); input.current?.select();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const { data, isFetching, error } = useQuery({
    queryKey: ['search', debounced],
    enabled: debounced.length >= 2,
    queryFn: async () => unwrap(await supabase.rpc('global_search', { q: debounced })) as Results,
  });

  const go = (path: string) => { setOpen(false); setQ(''); navigate(path); };
  const empty = data && !data.companies?.length && !data.documents?.length && !data.tasks?.length && !data.requests?.length;

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
      <input
        ref={input}
        aria-keyshortcuts={mac ? 'Meta+K /' : 'Control+K /'}
        type="search"
        role="combobox"
        aria-expanded={open && debounced.length >= 2}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } else setQ(''); } }}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Buscar empresa, CNPJ, documento ou protocolo"
        className="min-h-11 w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-base transition-colors duration-fast placeholder:text-slate-500 hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-brand-500/15 sm:min-h-9 sm:pr-16 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        aria-label="Pesquisa global"
      />
      {!q && <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center gap-1 sm:flex" aria-hidden><Kbd>{mac ? '⌘' : 'Ctrl'}</Kbd><Kbd>K</Kbd></span>}
      {open && debounced.length >= 2 && (
        <div id={listId} aria-busy={isFetching} className="animate-pop-in absolute left-0 right-0 top-full z-drawer mt-2 max-h-[70dvh] overflow-y-auto overscroll-contain rounded-lg border border-line bg-white p-2 shadow-overlay">
          <p className="sr-only" aria-live="polite">{isFetching ? 'Pesquisando' : data ? 'Resultados atualizados' : ''}</p>
          {isFetching && !data && <p className="p-3 text-sm text-slate-500">Pesquisando…</p>}
          {error && <p className="p-3 text-sm text-red-700" role="alert">Não foi possível pesquisar agora. Tente novamente em instantes.</p>}
          {empty && <p className="p-3 text-sm text-slate-500">Nenhum resultado para “{debounced}”.</p>}
          {!!data?.companies?.length && (
            <Group icon={<Building2 className="h-3.5 w-3.5" aria-hidden />} title="Empresas">
              {data.companies.map((c) => (
                <Item key={c.id} onClick={() => go(`/empresas/${c.id}`)}
                  primary={c.razao_social} secondary={`${formatCnpj(c.cnpj)}${c.nome_fantasia ? ' · ' + c.nome_fantasia : ''}${c.responsavel_nome ? ' · ' + c.responsavel_nome : ''}`} />
              ))}
            </Group>
          )}
          {!!data?.documents?.length && (
            <Group icon={<FileText className="h-3.5 w-3.5" aria-hidden />} title="Documentos e certidões">
              {data.documents.map((d) => (
                <Item key={d.id} onClick={() => go(`/documentos/${d.id}`)} primary={d.title}
                  secondary={`${d.razao_social} · validade ${formatDate(d.expiry_date)}`} right={<DocStatusBadge status={d.status} />} />
              ))}
            </Group>
          )}
          {!!data?.requests?.length && (
            <Group icon={<Inbox className="h-3.5 w-3.5" aria-hidden />} title="Solicitações">
              {data.requests.map((r) => (
                <Item key={r.id} onClick={() => go(`/solicitacoes/${r.id}`)} primary={`${r.protocol} · ${r.document_label}`}
                  secondary={r.razao_social} right={<RequestStatusBadge status={r.status} />} />
              ))}
            </Group>
          )}
          {!!data?.tasks?.length && (
            <Group icon={<ListChecks className="h-3.5 w-3.5" aria-hidden />} title="Tarefas abertas">
              {data.tasks.map((t) => (
                <Item key={t.id} onClick={() => go(`/tarefas/${t.id}`)} primary={t.document_title}
                  secondary={`${t.razao_social} · prazo ${formatDate(t.due_date)}`} right={<TaskStatusBadge status={t.status} />} />
              ))}
            </Group>
          )}
        </div>
      )}
    </div>
  );
}

function Group({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mb-1">
      <p className="flex items-center gap-1.5 px-2 pb-1 pt-2 text-13 font-medium text-slate-500">{icon}{title}</p>
      {children}
    </div>
  );
}

function Item({ primary, secondary, right, onClick }: { primary: string; secondary: string; right?: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50">
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-slate-900">{primary}</span>
        <span className="block truncate text-xs text-slate-500">{secondary}</span>
      </span>
      {right}
    </button>
  );
}

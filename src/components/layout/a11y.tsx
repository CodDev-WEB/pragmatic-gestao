import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** Primeiro item do Tab: pula o menu e vai direto ao conteúdo. */
export function SkipLink() {
  return (
    <a href="#conteudo"
      onClick={(e) => { e.preventDefault(); document.getElementById('conteudo')?.focus(); }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-toast focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-brand-800 focus:shadow-overlay">
      Pular para o conteúdo
    </a>
  );
}

/**
 * Em SPA o leitor de tela não percebe a troca de página: ao mudar o caminho (não os filtros da URL),
 * o foco vai para o <main> e o título da aba acompanha a página.
 */
export function useRouteFocus() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const main = document.getElementById('conteudo');
    main?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    const h1 = main?.querySelector('h1')?.textContent?.trim();
    document.title = h1 ? `${h1} · PRAGMATIC Gestão` : 'PRAGMATIC Gestão';
  }, [pathname]);
}

export function initials(name?: string | null) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

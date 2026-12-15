import clsx from 'clsx';

/**
 * Identidade PRAGMATIC: símbolo dourado + nome em serifa (Marcellus) com tracking largo,
 * como na capa oficial. `tone="dark"` para fundo azul-marinho; `tone="light"` para fundo branco
 * (símbolo em dourado escuro e nome em azul-marinho, ambos com contraste suficiente).
 */
export function Brand({ tone = 'dark', subtitle = 'Contabilidade, Perícia e Auditoria', size = 'md', className }:
  { tone?: 'dark' | 'light'; subtitle?: string | null; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const mark = size === 'lg' ? 'h-14' : size === 'sm' ? 'h-8' : 'h-10';
  const name = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';
  return (
    <div className={clsx('flex items-center gap-3', className)}>
      <img src={tone === 'dark' ? '/brand/simbolo-dourado.png' : '/brand/simbolo-escuro.png'} alt="" aria-hidden
        className={clsx(mark, 'w-auto shrink-0 select-none')} width={166} height={187} decoding="async" draggable={false} />
      <span className="min-w-0">
        <span className={clsx('block font-display leading-none tracking-[0.14em]', name, tone === 'dark' ? 'text-white' : 'text-brand-900')}>PRAGMATIC</span>
        {subtitle && (
          <span className={clsx('mt-1 block truncate text-[0.75rem] uppercase leading-tight tracking-[0.12em]', tone === 'dark' ? 'text-gold-300' : 'text-gold-700')}>{subtitle}</span>
        )}
      </span>
    </div>
  );
}

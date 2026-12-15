import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '../atoms/Button';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const dialogStack: symbol[] = [];
export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void, active = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!active) return;
    const me = Symbol('dialog');
    dialogStack.push(me);
    const previous = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root');
    const overflow = document.body.style.overflow;
    root?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';

    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]')
      ?? el?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])')
      ?? el;
    requestAnimationFrame(() => first?.focus({ preventScroll: true }));

    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== me || !el) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!items.length) { e.preventDefault(); el.focus(); return; }
      const a = items[0], z = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      dialogStack.splice(dialogStack.indexOf(me), 1);
      if (!dialogStack.length) { root?.removeAttribute('inert'); document.body.style.overflow = overflow; }
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [ref, active]);
}
export function Modal({ open, onClose, title, children, footer, size = 'md' }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' | 'xl' }) {
  if (!open) return null;
  return <ModalInner onClose={onClose} title={title} footer={footer} size={size}>{children}</ModalInner>;
}
function ModalInner({ onClose, title, children, footer, size }:
  { onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size: 'md' | 'lg' | 'xl' }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialog(ref, onClose);
  return createPortal(
    <div className="fixed inset-0 z-modal flex items-end justify-center sm:items-center sm:p-4">
      <div className="animate-fade-in absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onMouseDown={onClose} aria-hidden />
      <div
        ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={clsx('animate-pop-in relative flex max-h-[92vh] w-full flex-col rounded-t-lg bg-white shadow-overlay outline-none supports-[height:100dvh]:max-h-[92dvh] sm:rounded-lg',
          size === 'md' && 'sm:max-w-lg', size === 'lg' && 'sm:max-w-2xl', size === 'xl' && 'sm:max-w-4xl')}
      >
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 pl-5 pr-2">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}><X aria-hidden /></IconButton>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-b-lg">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

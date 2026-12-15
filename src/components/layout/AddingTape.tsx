import { useState } from 'react';
import { Pause, Play } from 'lucide-react';

/**
 * Bobina de uma calculadora de fita, usada só como ilustração na tela de login.
 * Usa os tributos da reforma (CBS no lugar de PIS/COFINS, IBS no lugar de ICMS/ISS).
 * Os valores são ilustrativos (não são dados de cliente) e somam exatamente o total.
 * A animação se repete (imprime, para 5 s, recomeça). Como passa de 5 s, tem botão de pausa
 * (WCAG 2.2.2). Com movimento reduzido a fita aparece parada e completa (ver .tape-feed em index.css).
 */
const LINES: { label: string; value: string; op: string }[] = [
  { label: 'CBS', value: '4.410,00', op: '+' },
  { label: 'IBS', value: '2.590,50', op: '+' },
  { label: 'IRPJ', value: '8.940,00', op: '+' },
  { label: 'CSLL', value: '3.218,40', op: '+' },
  { label: 'INSS', value: '3.120,00', op: '+' },
  { label: '', value: '22.278,90', op: '*' },
];

export function AddingTape() {
  const [paused, setPaused] = useState(false);
  return (
    <div className={`flex flex-col items-center ${paused ? 'tape-paused' : ''}`}>
      <div aria-hidden className="flex select-none flex-col items-center">
      <div
        className="relative h-[19rem] w-72 overflow-hidden bg-[#f6f3ea]"
        style={{ maskImage: 'linear-gradient(to bottom, transparent, #000 40%)', WebkitMaskImage: 'linear-gradient(to bottom, transparent, #000 40%)' }}
      >
        <div className="tape-feed absolute inset-x-0 bottom-0 px-6 font-mono text-[15px] tabular-nums text-brand-900">
          {LINES.map((l, i) => (
            <div key={i} className={`grid h-[30px] grid-cols-[1fr_auto_1.25rem] items-center ${l.op === '*' ? 'font-semibold' : ''}`}>
              <span className="text-xs tracking-wide text-slate-500">{l.label}</span>
              <span className="text-right">{l.value}</span>
              <span className="text-right">{l.op}</span>
            </div>
          ))}
          <div className="grid h-[30px] grid-cols-[1fr_auto_1.25rem] items-start">
            <span />
            <span className="mt-0.5 space-y-[3px]">
              <span className="block h-px w-24 bg-brand-900" />
              <span className="block h-px w-24 bg-brand-900" />
            </span>
            <span />
          </div>
        </div>
      </div>
      <div className="h-3 w-80 rounded-[3px] bg-brand-950 ring-1 ring-white/15" />
      </div>
      <button type="button" onClick={() => setPaused((v) => !v)} aria-pressed={paused}
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-13 text-slate-300 transition-colors hover:text-white focus-visible:outline-gold-300 motion-reduce:hidden">
        {paused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
        {paused ? 'Retomar animação' : 'Pausar animação'}
      </button>
    </div>
  );
}

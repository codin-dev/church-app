import { useState } from 'react';
import type { Point } from './address-quality/quality';

export default function Coordinates({ point, onChange }: { point: Point | null; onChange: (p: Point) => void }) {
  const [text, setText] = useState('');
  const values = text.trim().split(/[,;\s]+/).map(Number);
  const valid = /^-?\d+(?:\.\d+)?(?:\s*[,;]\s*|\s+)-?\d+(?:\.\d+)?$/.test(text.trim()) && values.length === 2 && values.every(Number.isFinite) &&
    Math.abs(values[0]) <= 85.051128 && Math.abs(values[1]) <= 180;
  return <div className="mt-3 text-sm">
    <p aria-live="polite" className="tabular-nums text-ink-soft">
      {point ? 'Poziție aleasă: ' + point.latitude.toFixed(6) + ', ' + point.longitude.toFixed(6) : 'Nu ai ales încă o poziție.'}
    </p>
    <details className="mt-2">
      <summary className="cursor-pointer font-semibold text-brand-ink">Introdu coordonatele</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <input aria-label="Latitudine, longitudine" placeholder="Latitudine, longitudine" value={text}
          onChange={event => setText(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-line-strong px-3 py-2"/>
        <button className="rounded-lg border border-line-strong px-3 py-2 font-semibold disabled:opacity-50"
          disabled={!valid} onClick={() => { onChange({ latitude: values[0], longitude: values[1] }); setText(''); }}>Aplică pe hartă</button>
      </div>
      {text && !valid && <p className="mt-1 text-ink-soft">Folosește grade zecimale, de exemplu 45.123, 25.456.</p>}
    </details>
  </div>;
}

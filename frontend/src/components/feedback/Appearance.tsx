'use client';

import { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';

const modes = { system: Monitor, light: Sun, dark: Moon };
type Mode = keyof typeof modes;

export function Appearance() {
  const [mode, setMode] = useState<Mode>('system');
  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.dataset.appearance;
      setMode(current === 'light' || current === 'dark' ? current : 'system');
    };
    sync();
    function update(event: StorageEvent) {
      if (event.key !== 'appearance') return;
      document.documentElement.dataset.appearance = event.newValue ?? 'system';
      sync();
    }
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const Icon = modes[mode];
  return (
    <label className="relative grid size-12 shrink-0 place-items-center rounded-xl text-ink-soft hover:bg-slate-100 focus-within:ring-2 focus-within:ring-focus">
      <Icon aria-hidden size={20} />
      <select aria-label="Aspectul aplicației" title="Aspectul aplicației" className="absolute inset-0 w-full cursor-pointer opacity-0"
        value={mode} onChange={event => {
          const next = event.target.value as Mode;
          setMode(next);
          document.documentElement.dataset.appearance = next;
          try { localStorage.setItem('appearance', next); } catch { /* Session only */ }
        }}>
        <option value="system">După sistem</option>
        <option value="light">Luminos</option>
        <option value="dark">Întunecat</option>
      </select>
    </label>
  );
}

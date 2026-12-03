'use client';

import { useRef } from 'react';

export interface MemberTab<T extends string> {
  id: T;
  label: string;
}

interface Props<T extends string> {
  tabs: MemberTab<T>[];
  active: T;
  onSelect: (id: T) => void;
}

/** The record's sections as tabs; arrow keys move between them, as screen readers expect */
export default function MemberTabs<T extends string>({ tabs, active, onSelect }: Props<T>) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (from: number, step: number) => {
    const next = tabs[(from + step + tabs.length) % tabs.length];
    onSelect(next.id);
    refs.current[next.id]?.focus();
  };

  return (
    <div role="tablist" aria-label="Secțiunile fișei" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab, i) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={el => { refs.current[tab.id] = el; }}
            type="button"
            role="tab"
            id={`member-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`member-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={e => {
              if (e.key === 'ArrowRight') move(i, 1);
              if (e.key === 'ArrowLeft') move(i, -1);
            }}
            className={`-mb-px min-h-12 whitespace-nowrap border-b-2 px-4 text-base transition focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 ${
              selected ? 'border-ink font-semibold text-ink' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

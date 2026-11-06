'use client';

import { useRef, type KeyboardEvent } from 'react';

const tabId = (idPrefix: string, key: string) => `${idPrefix}-tab-${key}`;
const panelId = (idPrefix: string, key: string) => `${idPrefix}-panel-${key}`;

/** Props for the element holding the active tab's content. */
export function tabPanelProps(idPrefix: string, key: string) {
  return { role: 'tabpanel', id: panelId(idPrefix, key), 'aria-labelledby': tabId(idPrefix, key) } as const;
}

/**
 * Two or three tabs over a panel, in the style of the invite dialog's switch. Follows the ARIA
 * tab pattern: only the active tab is a Tab stop, arrow keys, Home and End move between tabs.
 * Pair it with `tabPanelProps` on the content.
 */
export default function PanelTabs<K extends string>({ tabs, active, onChange, label, idPrefix }: {
  tabs: { key: K; label: string }[];
  active: K;
  onChange: (key: K) => void;
  label: string;
  idPrefix: string;
}) {
  const refs = useRef(new Map<K, HTMLButtonElement>());

  const onKeyDown = (event: KeyboardEvent) => {
    const index = tabs.findIndex(tab => tab.key === active);
    const next = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(tabs[next].key);
    refs.current.get(tabs[next].key)?.focus();
  };

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 rounded-xl bg-slate-100 p-1">
      {tabs.map(tab => (
        <button
          key={tab.key}
          ref={element => { if (element) refs.current.set(tab.key, element); }}
          type="button"
          role="tab"
          id={tabId(idPrefix, tab.key)}
          aria-selected={active === tab.key}
          aria-controls={panelId(idPrefix, tab.key)}
          tabIndex={active === tab.key ? 0 : -1}
          onClick={() => onChange(tab.key)}
          className={`min-h-11 flex-1 rounded-lg px-3 font-semibold ${active === tab.key ? 'bg-white text-ink shadow-sm' : 'text-slate-600'}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

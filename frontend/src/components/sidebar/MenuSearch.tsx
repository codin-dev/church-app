import { Search, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface Props {
  rail: boolean;
  expand: () => void;
  query: string;
  update: (value: string) => void;
}

export default function MenuSearch({ rail, expand, query, update }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);

  function focusSearch() {
    if (rail) {
      pending.current = true;
      expand();
    } else {
      input.current?.focus();
      input.current?.select();
    }
  }

  useEffect(() => {
    if (!rail && pending.current) {
      pending.current = false;
      input.current?.focus();
    }
  }, [rail]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented ||
        !window.matchMedia('(min-width: 64rem)').matches || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;
      event.preventDefault();
      focusSearch();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  });

  if (rail) return (
    <button type="button" aria-label="Caută în meniu" title="Caută în meniu (/)" onClick={focusSearch}
      className="mx-3 mt-3 flex min-h-11 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/10">
      <Search size={19} aria-hidden="true" />
    </button>
  );
  return (
    <div role="search" aria-label="Navigare" className="mx-3 mt-3 flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-white/25 bg-white/5 px-3 text-white focus-within:ring-2 focus-within:ring-white">
      <Search size={18} aria-hidden="true" />
      <input ref={input} value={query} onChange={event => update(event.target.value)}
        placeholder="Caută în meniu" aria-label="Caută în meniu" aria-controls="sidebar-links"
        className="min-w-0 flex-1 bg-transparent py-2 text-base text-white outline-none placeholder:text-brand-200 lg:text-sm"
        autoComplete="off" enterKeyHint="go"
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          const link = document.querySelector<HTMLAnchorElement>('#sidebar-links a[href]');
          if (event.key === 'Enter' && query.trim()) link?.click();
          if (event.key === 'ArrowDown') { event.preventDefault(); link?.focus(); }
        }} />
      {query ? (
        <button type="button" className="-mr-3 grid size-11 place-items-center" aria-label="Șterge căutarea"
          onClick={() => { update(''); input.current?.focus(); }}>
          <X size={18} aria-hidden="true" />
        </button>
      ) : <kbd className="hidden rounded border border-white/30 px-1.5 text-xs lg:block">/</kbd>}
    </div>
  );
}

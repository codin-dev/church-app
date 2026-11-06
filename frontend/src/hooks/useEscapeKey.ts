import { useEffect, useRef } from 'react';

/** Calls `onEscape` when Escape is pressed while the component is mounted (dialogs, bottom sheets). */
export function useEscapeKey(onEscape: () => void, active = true): void {
  // Latest callback without re-subscribing on every render
  const handler = useRef(onEscape);
  handler.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') handler.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);
}

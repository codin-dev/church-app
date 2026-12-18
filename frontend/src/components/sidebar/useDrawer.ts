import { useEffect, useRef } from 'react';

export function useDrawer(open: boolean, close: () => void) {
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const onResize = () => { if (desktop.matches) close(); };
    desktop.addEventListener('change', onResize);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = drawer.current;
    panel?.querySelector<HTMLButtonElement>('[data-close-menu]')?.focus();
    const cycle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panel) return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('a[href],button,input'))
        .filter(control => control.getClientRects().length && !control.matches(':disabled'));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (first && last && document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    panel?.addEventListener('keydown', cycle);
    return () => {
      panel?.removeEventListener('keydown', cycle);
      desktop.removeEventListener('change', onResize);
      document.body.style.overflow = previousOverflow;
      document.getElementById('menu-trigger')?.focus({ preventScroll: true });
    };
  }, [open, close]);
  return drawer;
}

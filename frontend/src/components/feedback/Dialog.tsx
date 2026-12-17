'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { confirmAction } from './feedback';

interface DialogProps {
  children: ReactNode;
  onDismiss: () => void;
  busy?: boolean;
  expanded?: boolean;
  protectChanges?: boolean;
  modified?: boolean;
  id?: string;
  descriptionId?: string;
  label?: string;
  labelledBy?: string;
}

const stack: HTMLDialogElement[] = [];
export const currentDialog = () => stack.at(-1);
const changed = () => window.dispatchEvent(new Event('dialog-stack-change'));

/** The browser owns focus containment, focus return and inertness of lower layers. */
export function Dialog({ children, onDismiss, busy, expanded, protectChanges, modified, id, label, labelledBy, descriptionId }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dirty = useRef(false);
  const start = useRef<number | null>(null);

  useLayoutEffect(() => {
    const node = ref.current!;
    const title = node.querySelector<HTMLElement>('h2,h3');
    if (title && !label && !labelledBy) title.id = titleId;
    node.showModal();
    node.firstElementChild?.scrollTo(0, 0);
    stack.push(node);
    changed();
    node.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    function resize() {
      if (!viewport || viewport.scale !== 1) return;
      node.style.setProperty('--available-height', viewport.height + 'px');
      node.style.setProperty('--viewport-top', viewport.offsetTop + 'px');
    }
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      stack.splice(stack.indexOf(node), 1);
      node.close();
      changed();
    };
  }, [labelledBy, titleId, label]);

  async function dismiss() {
    if (busy || ref.current !== currentDialog()) return;
    if ((modified ?? (dirty.current && protectChanges)) && !await confirmAction(
      'Renunți la modificări?', 'Modificările nesalvate se vor pierde.', 'Renunță la modificări', true,
    )) return;
    if (ref.current === currentDialog()) onDismiss();
  }

  return (
    <dialog ref={ref} id={id} className="app-dialog" data-expanded={expanded}
      aria-modal="true" aria-label={label} aria-labelledby={label ? undefined : labelledBy ?? titleId}
      aria-describedby={descriptionId} aria-busy={busy}
      onCancel={event => { event.preventDefault(); void dismiss(); }}
      onInputCapture={() => { dirty.current = true; }}
      onChangeCapture={() => { dirty.current = true; }}
      onClick={event => { if (event.target === event.currentTarget && !protectChanges && !modified) void dismiss(); }}
      onClickCapture={event => {
        if (event.currentTarget === currentDialog() && (event.target as Element).closest('[data-dismiss]')) {
          event.preventDefault();
          event.stopPropagation();
          void dismiss();
        }
      }}
      onTouchStart={event => {
        const panel = ref.current!.firstElementChild;
        const y = event.touches[0].clientY;
        start.current = panel && !expanded && !panel.scrollTop && y < panel.getBoundingClientRect().top + 64
          && window.matchMedia('(max-width: 639px)').matches ? y : null;
      }}
      onTouchEnd={event => {
        if (start.current !== null && event.changedTouches[0].clientY - start.current > 90) void dismiss();
        start.current = null;
      }}>
      {children}
    </dialog>
  );
}

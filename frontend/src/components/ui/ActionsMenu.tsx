'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { EllipsisVertical, type LucideIcon } from 'lucide-react';

export interface ActionsMenuItem {
  label: string;
  icon: LucideIcon;
  href?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Set to true to leave the item out (e.g. missing permission) */
  hidden?: boolean;
}

interface ActionsMenuProps {
  items: ActionsMenuItem[];
  /** Accessible name of the "⋮" button, e.g. "Acțiuni pentru Ion Pop" */
  label: string;
  /** Classes for the trigger button; defaults to a 48px ghost square */
  triggerClassName?: string;
  /** What the trigger shows instead of the "⋮" icon, e.g. a phone number to tap */
  trigger?: ReactNode;
  /** Which edge of the trigger the menu lines up with; defaults to the right */
  align?: 'left' | 'right';
  /** Extra classes for the wrapper, e.g. "inline-block" when the trigger sits inside a line of text */
  className?: string;
}

const itemClass =
  'flex w-full items-center gap-3 px-4 min-h-12 text-left text-sm text-slate-800 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none disabled:opacity-50';

/**
 * "⋮" button with a small dropdown of actions. Used on list rows so a row
 * keeps one tap target instead of three coloured icon buttons.
 * Clicks inside never bubble up to a clickable row.
 */
export default function ActionsMenu({ items, label, triggerClassName, trigger, align = 'right', className = '' }: ActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const visible = items.filter((item) => !item.hidden);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (visible.length === 0) return null;

  const toggle = () => {
    if (!open && buttonRef.current) {
      // Open upwards when the button sits near the bottom of the screen
      const rect = buttonRef.current.getBoundingClientRect();
      setOpenUp(window.innerHeight - rect.bottom < 56 * visible.length + 16);
    }
    setOpen(!open);
  };

  return (
    <div ref={rootRef} className={`relative ${className}`} onClick={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className={triggerClassName || 'flex h-12 w-12 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-focus/40'}
      >
        {trigger ?? <EllipsisVertical className="h-5 w-5" aria-hidden="true" />}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} z-30 w-56 overflow-hidden rounded-2xl border border-line bg-white py-1 shadow-sheet ${
            openUp ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {visible.map((item, i) => {
            const Icon = item.icon;
            const cls = `${itemClass} ${item.danger ? 'text-red-700 hover:bg-red-50 focus:bg-red-50' : ''} ${
              item.danger && i > 0 ? 'border-t border-line' : ''
            }`;
            const content = (
              <>
                <Icon className={`h-5 w-5 ${item.danger ? '' : 'text-slate-500'}`} aria-hidden="true" />
                {item.label}
              </>
            );
            if (item.href) {
              const external = item.href.startsWith('tel:') || item.href.startsWith('mailto:');
              return external ? (
                <a key={`${i}-${item.label}`} role="menuitem" href={item.href} className={cls}>{content}</a>
              ) : (
                <Link key={`${i}-${item.label}`} role="menuitem" href={item.href} className={cls}>{content}</Link>
              );
            }
            return (
              <button
                key={`${i}-${item.label}`}
                role="menuitem"
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                  item.onClick?.();
                }}
                className={cls}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

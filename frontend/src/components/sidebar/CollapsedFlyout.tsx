'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { MenuCategory } from '@/components/sidebar/menuConfig';

interface CollapsedFlyoutProps {
  category: MenuCategory;
  /** Viewport y of the hovered category icon */
  anchorTop: number;
  /** Viewport x where the rail ends */
  anchorLeft: number;
  pathname: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onNavigate: () => void;
  /** Close and return focus to the category button (Escape, click outside) */
  onClose: () => void;
  /** Move focus into the menu (opened from the keyboard) */
  autoFocus?: boolean;
}

const HEADER_HEIGHT = 44;
const ITEM_HEIGHT = 44;
const MARGIN = 8;

/**
 * Category menu shown beside the collapsed sidebar rail. Rendered in a portal so the
 * rail can keep its own scrolling without clipping the menu, and clamped to the viewport.
 */
export default function CollapsedFlyout({
  category, anchorTop, anchorLeft, pathname, onMouseEnter, onMouseLeave, onNavigate, onClose, autoFocus,
}: CollapsedFlyoutProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.querySelector<HTMLElement>('a')?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest('[data-category-button]')) onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  const height = HEADER_HEIGHT + category.items.length * ITEM_HEIGHT + 16;
  const top = Math.max(MARGIN, Math.min(anchorTop, window.innerHeight - height - MARGIN));

  return createPortal(
    // pl-3 is a transparent bridge so the pointer can travel from the rail into the menu
    <div
      ref={ref}
      role="menu"
      aria-label={category.label}
      className="fixed z-50 pl-3"
      style={{ top, left: anchorLeft, maxHeight: window.innerHeight - 2 * MARGIN }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const links = Array.from(ref.current?.querySelectorAll<HTMLElement>('a') ?? []);
          const i = links.indexOf(document.activeElement as HTMLElement);
          links[(i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length]?.focus();
        }
      }}
    >
      <div className="min-w-52 max-h-[inherit] overflow-y-auto rounded-xl bg-slate-900 py-2 whitespace-nowrap shadow-lg">
        <div className="mb-1 border-b border-white/10 px-4 pb-2 text-xs font-semibold uppercase tracking-[0.12em] text-brand-200">
          {category.label}
        </div>
        {category.items.map((item) => {
          const ItemIcon = item.icon;
          const itemClassName = `flex min-h-11 items-center gap-3 px-4 py-2 text-sm hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white ${!item.external && pathname === item.href ? 'bg-white/15 border-l-4 border-amber-300 text-white font-semibold' : 'text-brand-100'}`;
          if (item.external) {
            return (
              <a key={item.label} href={item.href} role="menuitem" className={itemClassName}>
                <ItemIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </a>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              aria-current={pathname === item.href ? 'page' : undefined}
              onClick={onNavigate}
              className={itemClassName}
            >
              <ItemIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

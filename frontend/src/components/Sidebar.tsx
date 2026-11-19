'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronsLeft, ChevronsRight, House, X } from 'lucide-react';
import { buildMenuCategories, type MenuCategory, type MenuItem } from '@/components/sidebar/menuConfig';
import { hasAnyPermission } from '@/lib/access';
import { api } from '@/lib/api';
import { songsHubMenuTarget, type SongsHubLinkReply } from '@/lib/songsHubMenu';
import CollapsedFlyout from '@/components/sidebar/CollapsedFlyout';
import ChurchMark from '@/components/ChurchMark';
import { useChurchIdentity } from '@/hooks/useChurchIdentity';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { FALLBACK_CHURCH_TITLE } from '@/lib/churchIdentity';

interface SidebarProps {
  isCollapsed: boolean;
  isMobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

const EXPANDED_CATEGORIES_KEY = 'menuExpandedCategories';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/** The 3px gold tick that marks the active menu item (design system: `accent`). */
function ActiveTick() {
  return <span aria-hidden="true" className="absolute -left-3 top-2.5 bottom-2.5 w-[3px] rounded-full bg-accent" />;
}

export default function Sidebar({ isCollapsed, isMobileOpen, onToggleCollapse, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const { hasPermission, user } = useAuth();
  const church = useChurchIdentity();
  const leader = useLeaderWords();
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [initialized, setInitialized] = useState(false);
  const [flyout, setFlyout] = useState<{ id: string; top: number; left: number; viaKeyboard?: boolean } | null>(null);
  // Where "Cântări" points; null until known, and any failure keeps the item hidden
  const [songsHubTarget, setSongsHubTarget] = useState<ReturnType<typeof songsHubMenuTarget>>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The icon-only rail is a desktop mode; the mobile drawer always shows the full menu
  const isRail = isCollapsed && !isMobileOpen;

  const isVisible = (item: MenuItem) => {
    if (item.module && church.disabledModules.includes(item.module)) return false;
    if (item.hiddenWith && hasAnyPermission(hasPermission, item.hiddenWith)) return false;
    if (item.songsHubLink && !songsHubTarget) return false;
    if (!item.permission) return true;
    return hasAnyPermission(hasPermission, Array.isArray(item.permission) ? item.permission : [item.permission]);
  };

  const withSongsHubTarget = (item: MenuItem): MenuItem =>
    item.songsHubLink && songsHubTarget ? { ...item, href: songsHubTarget.href, external: songsHubTarget.external } : item;

  // Filter categories to only include those with visible items
  const filteredCategories = buildMenuCategories(leader.ofThePlural)
    .map(category => ({ ...category, items: category.items.filter(isVisible).map(withSongsHubTarget) }))
    .filter(category => category.items.length > 0);

  // People who work in the secretariat get the staff layout (more categories open by default)
  const isStaff = filteredCategories.some(category => category.id === 'secretariat');

  // Load expanded state from localStorage or set defaults
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const saved = localStorage.getItem(EXPANDED_CATEGORIES_KEY);
    if (saved) {
      try {
        setExpandedCategories(JSON.parse(saved));
      } catch {
        // Invalid JSON, use defaults
        setDefaultExpanded();
      }
    } else {
      setDefaultExpanded();
    }
    setInitialized(true);
  }, [isStaff]);

  const setDefaultExpanded = () => {
    const defaults: Record<string, boolean> = {};
    filteredCategories.forEach(category => {
      defaults[category.id] = isStaff
        ? category.adminExpandedByDefault
        : category.expandedByDefault;
    });
    setExpandedCategories(defaults);
  };

  // One request per page load: where "Cântări" points. Any failure keeps the item hidden.
  const songsAllowed = !church.disabledModules.includes('songs') && hasPermission('view_songs');
  useEffect(() => {
    if (!songsAllowed) {
      setSongsHubTarget(null);
      return;
    }
    let cancelled = false;
    api.requestWithStatus<SongsHubLinkReply['body']>('GET', '/songs-hub/link')
      .then((reply) => { if (!cancelled) setSongsHubTarget(songsHubMenuTarget(reply)); })
      .catch(() => { if (!cancelled) setSongsHubTarget(null); });
    return () => { cancelled = true; };
  }, [songsAllowed]);

  // Always open the category that holds the current page
  useEffect(() => {
    if (!initialized) return;
    const active = filteredCategories.find(category => category.items.some(item => !item.external && item.href === pathname));
    if (active && !expandedCategories[active.id]) {
      setExpandedCategories(prev => ({ ...prev, [active.id]: true }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, initialized]);

  // Save to localStorage when expanded state changes
  useEffect(() => {
    if (initialized && typeof window !== 'undefined') {
      localStorage.setItem(EXPANDED_CATEGORIES_KEY, JSON.stringify(expandedCategories));
    }
  }, [expandedCategories, initialized]);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId],
    }));
  };

  // Check if any item in a category is active
  const isCategoryActive = (category: MenuCategory) => {
    return category.items.some(item => !item.external && pathname === item.href);
  };

  const openFlyout = (categoryId: string, target: HTMLElement, viaKeyboard = false) => {
    if (!isRail) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    const rect = target.getBoundingClientRect();
    setFlyout({ id: categoryId, top: rect.top, left: rect.right, viaKeyboard });
  };
  const keepFlyout = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const closeFlyout = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setFlyout(null), 150);
  };
  useEffect(() => {
    if (!isRail) setFlyout(null);
  }, [isRail]);
  // The flyout is positioned once; close it when the layout moves under it
  useEffect(() => {
    if (!flyout) return;
    const close = () => setFlyout(null);
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [flyout]);
  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const itemClass = (isActive: boolean) => `
    relative flex items-center gap-3 min-h-10 px-3 rounded-xl text-sm transition group ${focusRing}
    ${isRail ? 'lg:justify-center lg:px-0' : ''}
    ${isActive ? 'bg-white/10 text-white font-semibold' : 'text-brand-100 hover:bg-white/5 hover:text-white'}
  `;

  return (
    <>
      {/* Mobile overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar */}
      <aside
        onScroll={() => flyout && setFlyout(null)}
        className={`
          fixed lg:static inset-y-0 left-0 z-50
          bg-brand-deep text-brand-100 min-h-screen h-screen overflow-y-auto
          transition-all duration-300 ease-in-out
          ${isRail ? 'lg:w-20' : 'lg:w-64'}
          ${isMobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-3 border-b border-white/10 px-5 py-5 ${isRail ? 'lg:flex-col lg:px-3' : ''}`}>
          <div className="flex min-w-0 items-center gap-3">
            <ChurchMark church={church} className={church.logoVersion ? 'bg-white ring-1 ring-white/15' : 'bg-brand ring-1 ring-white/15'} />
            <div className={`min-w-0 ${isRail ? 'lg:hidden' : ''}`}>
              <p className="font-display text-lg font-semibold leading-tight text-white">{church.shortName || church.name || FALLBACK_CHURCH_TITLE}</p>
              <p className="truncate text-xs text-brand-200">{user?.email}</p>
            </div>
          </div>

          {/* Desktop toggle button */}
          <button
            onClick={onToggleCollapse}
            className={`hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-brand-200 hover:bg-white/10 hover:text-white transition ${focusRing}`}
            title={isCollapsed ? 'Extinde meniul' : 'Restrânge meniul'}
            aria-label={isCollapsed ? 'Extinde meniul' : 'Restrânge meniul'}
          >
            {isCollapsed ? <ChevronsRight className="h-5 w-5" /> : <ChevronsLeft className="h-5 w-5" />}
          </button>

          {/* Mobile close button */}
          <button
            onClick={onCloseMobile}
            className={`lg:hidden flex h-8 w-8 items-center justify-center rounded-lg text-brand-200 hover:bg-white/10 hover:text-white transition ${focusRing}`}
            aria-label="Închide meniul"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="px-3 py-4">
          {/* Dashboard - always visible, no category */}
          <Link
            href="/dashboard"
            onClick={() => onCloseMobile()}
            className={itemClass(pathname === '/dashboard')}
            title={isRail ? 'Dashboard' : ''}
            aria-current={pathname === '/dashboard' ? 'page' : undefined}
          >
            {pathname === '/dashboard' && <ActiveTick />}
            <House className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className={isRail ? 'lg:hidden' : ''}>Dashboard</span>
          </Link>

          {/* Categories with items */}
          {filteredCategories.map((category) => {
            const isExpanded = expandedCategories[category.id] ?? false;
            const categoryActive = isCategoryActive(category);
            const CategoryIcon = category.icon;

            return (
              <div
                key={category.id}
                className="relative mt-4"
                onMouseEnter={(e) => openFlyout(category.id, e.currentTarget)}
                onMouseLeave={closeFlyout}
              >
                {/* Category header */}
                <button
                  onClick={(e) => {
                    if (!isRail) return toggleCategory(category.id);
                    // In the rail, a click/Enter opens the category's flyout (keyboard and touch access)
                    if (flyout?.id === category.id) return setFlyout(null);
                    openFlyout(category.id, e.currentTarget.parentElement as HTMLElement, e.detail === 0);
                  }}
                  className={`
                    w-full flex items-center justify-between min-h-9 px-3 rounded-lg transition group relative ${focusRing}
                    ${isRail ? 'lg:justify-center lg:px-0 lg:min-h-10 hover:bg-white/5' : 'hover:text-white'}
                    ${isRail && categoryActive ? 'lg:bg-white/10' : ''}
                  `}
                  aria-label={category.label}
                  aria-expanded={isRail ? flyout?.id === category.id : isExpanded}
                  aria-haspopup={isRail ? 'menu' : undefined}
                  data-category-button={category.id}
                >
                  <CategoryIcon className={`h-[18px] w-[18px] shrink-0 ${isRail ? 'hidden lg:block' : 'hidden'}`} aria-hidden="true" />
                  <span className={`text-xs font-semibold uppercase tracking-[0.12em] ${categoryActive ? 'text-white' : 'text-brand-200'} ${isRail ? 'lg:hidden' : ''}`}>
                    {category.label}
                  </span>

                  {/* Chevron indicator */}
                  {!isRail && (
                    <ChevronDown
                      className={`h-4 w-4 text-brand-200 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                </button>

                {/* Category items */}
                <div
                  className={`
                    mt-1 space-y-0.5 overflow-hidden transition-all duration-200 ease-in-out
                    ${isExpanded && !isRail ? 'max-h-[40rem] opacity-100' : 'max-h-0 opacity-0'}
                  `}
                >
                  {category.items.map((item) => {
                    const isActive = !item.external && pathname === item.href;
                    const ItemIcon = item.icon;
                    const content = (
                      <>
                        {isActive && <ActiveTick />}
                        <ItemIcon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </>
                    );
                    const tabIndex = isExpanded && !isRail ? undefined : -1;
                    if (item.external) {
                      return (
                        <a key={item.label} href={item.href} className={itemClass(false)} tabIndex={tabIndex}>
                          {content}
                        </a>
                      );
                    }
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => onCloseMobile()}
                        className={itemClass(isActive)}
                        aria-current={isActive ? 'page' : undefined}
                        tabIndex={tabIndex}
                      >
                        {content}
                      </Link>
                    );
                  })}
                </div>

                {/* Items as a flyout beside the rail */}
                {isRail && flyout?.id === category.id && (
                  <CollapsedFlyout
                    category={category}
                    anchorTop={flyout.top}
                    anchorLeft={flyout.left}
                    pathname={pathname}
                    onMouseEnter={keepFlyout}
                    onMouseLeave={closeFlyout}
                    autoFocus={!!flyout.viaKeyboard}
                    onClose={() => {
                      setFlyout(null);
                      document.querySelector<HTMLElement>(`[data-category-button="${category.id}"]`)?.focus();
                    }}
                    onNavigate={() => { setFlyout(null); onCloseMobile(); }}
                  />
                )}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

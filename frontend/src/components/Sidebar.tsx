'use client';

import ScrollableMenu from './sidebar/ScrollableMenu';
import MenuSearch from './sidebar/MenuSearch';
import { currentMenuHref, normalizeMenuText, searchMenu } from './sidebar/menuNavigation';
import { useDrawer } from './sidebar/useDrawer';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronsLeft, ChevronsRight, House, X } from 'lucide-react';
import { buildMenuCategories, type MenuItem } from '@/components/sidebar/menuConfig';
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

/** The 3px gold tick marking the current destination. */
function ActiveTick() {
  return <span aria-hidden="true" className="absolute left-1 top-2.5 bottom-2.5 w-[3px] rounded-full bg-amber-300" />;
}

export default function Sidebar({ isCollapsed, isMobileOpen, onToggleCollapse, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const drawer = useDrawer(isMobileOpen, onCloseMobile);
  const [query, setQuery] = useState('');
  const searching = Boolean(query.trim());
  useEffect(() => { setQuery(''); }, [pathname, isCollapsed, isMobileOpen]);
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
    if (item.href === '/dashboard/availability' && church.disabledModules.includes('songs') &&
        church.disabledModules.includes('schedules')) return false;
    if (item.module && church.disabledModules.includes(item.module)) return false;
    if (item.requiresAll && !item.requiresAll.every(hasPermission)) return false;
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

  const activeHref = currentMenuHref(filteredCategories, pathname);
  const activeId = filteredCategories.find(group => group.items.some(item => item.href === activeHref))?.id;
  const groups = searching ? searchMenu(filteredCategories, query) : filteredCategories;
  const showHome = !searching || normalizeMenuText('Acasă Dashboard').includes(normalizeMenuText(query));
  const count = groups.reduce((sum, group) => sum + group.items.length, Number(showHome));
  useEffect(() => {
    if (initialized && activeId) setExpandedCategories(prev => ({ ...prev, [activeId]: true }));
  }, [pathname, activeId, initialized]);

  const activeExpanded = activeId && expandedCategories[activeId];
  // Scroll the list only, never the surrounding page.
  useEffect(() => {
    const nav = drawer.current?.querySelector('nav');
    if (!nav) return;
    if (searching) {
      nav.scrollTop = 0;
      return;
    }
    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!current || !current.getClientRects().length) return;
    const row = current.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (row.bottom > bounds.bottom - 44 || row.top < bounds.top + 44) {
      nav.scrollTop += row.top - bounds.top - nav.clientHeight / 2;
    }
  }, [drawer, pathname, query, searching, activeId, isMobileOpen, isRail, activeExpanded]);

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

  const navigate = () => {
    setQuery('');
    onCloseMobile();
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
    relative flex items-center gap-3 min-h-12 lg:min-h-11 px-3 rounded-xl text-sm transition group ${focusRing}
    ${isRail ? 'lg:justify-center lg:px-0' : ''}
    ${isActive ? 'bg-white/15 text-white font-semibold' : 'text-brand-100 hover:bg-white/5 hover:text-white'}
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
        id="app-sidebar" ref={drawer}
        role={isMobileOpen ? 'dialog' : undefined} aria-modal={isMobileOpen || undefined}
        aria-label="Meniu principal"
        onKeyDown={event => {
          if (event.key === 'Escape' && !flyout) {
            if (query) { setQuery(''); drawer.current?.querySelector('input')?.focus(); }
            else if (isMobileOpen) onCloseMobile();
          }
        }}
        className={`
          fixed lg:sticky top-0 left-0 z-50 flex shrink-0 flex-col self-start
          sidebar-surface text-brand-100 h-dvh
          motion-safe:transition-[width,translate] duration-200
          ${isRail ? 'lg:w-20' : 'lg:w-72'}
          ${isMobileOpen ? 'translate-x-0 w-[min(90vw,20rem)]' : 'invisible -translate-x-full lg:visible lg:translate-x-0'}
        `}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 ${isRail ? 'lg:flex-col lg:px-3' : ''}`}>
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
            className={`hidden lg:flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-brand-200 hover:bg-white/10 hover:text-white transition ${focusRing}`}
            title={isCollapsed ? 'Extinde meniul' : 'Restrânge meniul'}
            aria-label={isCollapsed ? 'Extinde meniul' : 'Restrânge meniul'}
          >
            {isCollapsed ? <ChevronsRight className="h-5 w-5" /> : <ChevronsLeft className="h-5 w-5" />}
          </button>

          {/* Mobile close button */}
          <button
            data-close-menu onClick={onCloseMobile}
            className={`lg:hidden flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-brand-200 hover:bg-white/10 hover:text-white transition ${focusRing}`}
            aria-label="Închide meniul"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <MenuSearch rail={isRail} expand={onToggleCollapse} query={query} update={setQuery} />
        <ScrollableMenu
          onScroll={() => flyout && setFlyout(null)}
          onKeyDown={event => {
            if (!searching || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            const links = Array.from(event.currentTarget.querySelectorAll('a'));
            const next = links.indexOf(document.activeElement as HTMLAnchorElement) + (event.key === 'ArrowUp' ? -1 : 1);
            (links[next] ?? drawer.current?.querySelector('input'))?.focus();
          }}>
          <div role="status" className={count ? 'sr-only' : 'px-3 py-5 text-sm text-white'}>
            {searching && (count ? (count === 1 ? 'Un rezultat' : count + ' rezultate') : 'Niciun rezultat. Încearcă alt cuvânt.')}
          </div>
          {/* Dashboard - always visible, no category */}
          {showHome && <Link
            href="/dashboard"
            onClick={navigate}
            className={itemClass(pathname === '/dashboard')}
            aria-label="Acasă" title={isRail ? 'Acasă' : ''}
            aria-current={pathname === '/dashboard' ? 'page' : undefined}
          >
            {pathname === '/dashboard' && <ActiveTick />}
            <House className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span className={isRail ? 'lg:hidden' : ''}>Acasă</span>
          </Link>}

          {/* Categories with items */}
          {groups.map((category) => {
            const isExpanded = searching || Boolean(expandedCategories[category.id]);
            const categoryActive = activeId === category.id;
            const CategoryIcon = category.icon;

            return (
              <div
                key={category.id}
                className="relative mt-1"
                onMouseEnter={(e) => openFlyout(category.id, e.currentTarget)}
                onMouseLeave={closeFlyout}
              >
                {searching ? <h3 className="px-3 pt-3 pb-1 text-xs font-semibold text-brand-200">{category.label}</h3> : (
                <button
                  onClick={(e) => {
                    if (!isRail) return toggleCategory(category.id);
                    // In the rail, a click/Enter opens the category's flyout (keyboard and touch access)
                    if (flyout?.id === category.id) return setFlyout(null);
                    openFlyout(category.id, e.currentTarget.parentElement as HTMLElement, e.detail === 0);
                  }}
                  className={`
                    w-full flex items-center gap-3 min-h-12 lg:min-h-11 px-3 rounded-lg transition group relative ${focusRing}
                    ${isRail ? 'lg:justify-center lg:px-0 hover:bg-white/5' : 'hover:text-white'}
                    ${(isRail || !isExpanded) && categoryActive ? 'bg-white/15' : ''}
                  `}
                  aria-label={category.label}
                  aria-expanded={isRail ? flyout?.id === category.id : isExpanded}
                  aria-haspopup={isRail ? 'menu' : undefined}
                  data-category-button={category.id}
                >
                  {categoryActive && (isRail || !isExpanded) && <ActiveTick />}
                  <CategoryIcon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className={`text-sm font-semibold ${categoryActive ? 'text-white' : 'text-brand-200'} ${isRail ? 'lg:hidden' : ''}`}>
                    {category.label}
                  </span>

                  {/* Chevron indicator */}
                  {!isRail && (
                    <ChevronDown
                      className={`ml-auto h-4 w-4 text-brand-200 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                </button>)}

                {/* Category items */}
                <div hidden={!isExpanded || isRail} className="space-y-0.5 [&>a]:pl-7">
                  {category.items.map((item) => {
                    const isActive = !item.external && activeHref === item.href;
                    const ItemIcon = item.icon;
                    const content = (
                      <>
                        {isActive && <ActiveTick />}
                        <ItemIcon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </>
                    );
                    if (item.external) {
                      return (
                        <a key={item.label} href={item.href} className={itemClass(false)} onClick={navigate}>
                          {content}
                        </a>
                      );
                    }
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={navigate}
                        className={itemClass(isActive)}
                        aria-current={isActive ? 'page' : undefined}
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
                    pathname={activeHref}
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
        </ScrollableMenu>
      </aside>
    </>
  );
}

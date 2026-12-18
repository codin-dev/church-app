import type { MenuCategory } from './menuConfig';

export function normalizeMenuText(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Only accept categories that have already passed the permission and module checks. */
export function searchMenu(visible: MenuCategory[], query: string) {
  const words = normalizeMenuText(query).split(/\s+/);
  return visible.map(category => ({
    ...category,
    items: category.items.filter(item => {
      const text = normalizeMenuText(category.label + ' ' + item.label);
      return words.every(word => text.includes(word));
    }),
  })).filter(category => category.items.length);
}

export function currentMenuHref(visible: MenuCategory[], pathname: string) {
  const path = pathname === '/dashboard/certificates/request' ? '/dashboard/requests' : pathname;
  let match = '';
  for (const { items } of visible) {
    for (const { href, external } of items) {
      if (!external && href.length > match.length && (path === href || path.startsWith(href + '/'))) {
        match = href;
      }
    }
  }
  return match;
}

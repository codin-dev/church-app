import type { MemberTag } from '@/types';

/** The tag name folded as the server compares names: lower case, no diacritics, single spaces. */
export function foldTagName(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Tags whose name contains what was typed (all of them for an empty query), and the tag with exactly that
 * name, if any: the picker offers to create a tag only when there is none, so near-duplicates do not pile up.
 */
export function matchTags(tags: MemberTag[], query: string): { matches: MemberTag[]; exact: MemberTag | null } {
  const folded = foldTagName(query);
  const matches = folded ? tags.filter(tag => foldTagName(tag.name).includes(folded)) : tags;
  return { matches, exact: folded ? tags.find(tag => foldTagName(tag.name) === folded) ?? null : null };
}

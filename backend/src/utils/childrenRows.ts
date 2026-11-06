/**
 * Up to 5 children go one per row; a bigger family is listed in two columns side by side,
 * so even a big family fits on the first page of a document.
 */
export function childrenRows<T>(children: T[]): { children: T[]; childPairs: { left: T; right: T | null }[] | null } {
  if (children.length <= 5) return { children, childPairs: null };
  const half = Math.ceil(children.length / 2);
  const childPairs = children.slice(0, half).map((left, index) => ({ left, right: children[half + index] ?? null }));
  return { children, childPairs };
}

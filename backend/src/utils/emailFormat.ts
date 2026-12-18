/** Require one @ and a dot inside the domain, with no overlapping regex repetitions. */
export function hasEmailFormat(value: string): boolean {
  if (typeof value !== 'string' || value.length > 255 || /\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const dot = value.indexOf('.', at + 2);
  return dot !== -1 && dot < value.length - 1;
}

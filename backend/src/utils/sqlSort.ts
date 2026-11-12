/**
 * Sort values from a request never reach the SQL text: they only pick one entry of a fixed map.
 * `columns` maps the value a client may send to the SQL expression to sort by.
 */
export function sortColumn(value: unknown, columns: Record<string, string>, fallback: string): string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(columns, value) ? columns[value] : fallback;
}

/** Any spelling of asc/desc; anything else gives `fallback` */
export function sortDirection(value: unknown, fallback: 'ASC' | 'DESC'): 'ASC' | 'DESC' {
  const upper = typeof value === 'string' ? value.toUpperCase() : '';
  return upper === 'ASC' || upper === 'DESC' ? upper : fallback;
}

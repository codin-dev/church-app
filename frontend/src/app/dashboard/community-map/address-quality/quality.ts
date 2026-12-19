export const categories = {
  unmatched: { label: 'Nelocalizate', dot: 'bg-rose-500' },
  missing: { label: 'Fără adresă', dot: 'bg-slate-400' },
  locality: { label: 'Localitate', dot: 'bg-orange-500' },
  street: { label: 'Stradă', dot: 'bg-amber-400' },
  house: { label: 'Număr stradal', dot: 'bg-sky-500' },
  confirmed: { label: 'Confirmate', dot: 'bg-emerald-500' },
};
export type Category = keyof typeof categories;
export const keys = Object.keys(categories) as Category[];
export const reasons = {
  ambiguous: 'Mai multe rezultate',
  pending: 'În curs de localizare',
  unmatched: 'Adresă negăsită',
  failed: 'Localizare nereușită',
};

export interface AddressRow {
  id: number;
  full_name: string;
  address_city: string | null;
  address_street: string | null;
  address_street_no: string | null;
  address_block_no: string | null;
  address_stairway: string | null;
  address_floor: number | null;
  address_appartment_no: number | null;
  latitude: number | null;
  longitude: number | null;
  version: string;
  category: Category;
  job: keyof typeof reasons | null;
}

export interface ListResult {
  counts: Partial<Record<Category, number>>;
  items: AddressRow[];
  pageSize: number;
}

export type Point = { latitude: number; longitude: number };

export function label(row: AddressRow) {
  if (row.category === 'unmatched') return row.job ? reasons[row.job] : 'Lipsește localitatea';
  return ({
    locality: 'Estimare pe localitate', street: 'Estimare pe stradă', confirmed: 'Confirmată manual',
    house: 'Număr stradal', missing: 'Fără adresă',
  })[row.category];
}

export function formatted(row: Pick<AddressRow, Extract<keyof AddressRow, `address_${string}`>>) {
  const part = (prefix: string, value: string | number | null) =>
    value == null || value === '' ? '' : prefix + value;
  return [row.address_city, row.address_street, part('nr. ', row.address_street_no),
    part('bl. ', row.address_block_no), part('sc. ', row.address_stairway), part('et. ', row.address_floor),
    part('ap. ', row.address_appartment_no)].filter(Boolean).join(', ') || 'Adresa nu este completată';
}

export function exactPoint(row: AddressRow): Point | null {
  return ['house', 'confirmed'].includes(row.category) && row.latitude !== null && row.longitude !== null
    ? { latitude: row.latitude, longitude: row.longitude } : null;
}

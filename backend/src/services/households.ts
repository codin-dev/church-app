export interface Resident {
  id: number;
  latitude: number;
  longitude: number;
  address_city: string | null;
  address_street: string | null;
  address_street_no: string | null;
  address_block_no: string | null;
  address_stairway: string | null;
  address_floor: number | null;
  address_appartment_no: number | null;
}

function normalize(value: string | null) {
  return (value ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// The address identifies a dwelling, not a family. A pin is never a unit identifier.
function building(person: Resident) {
  return [normalize(person.address_city), normalize(person.address_street).replace(/^str(?:ada|\.)?\s+/, ''),
    normalize(person.address_street_no)];
}

export function groupLocations<T extends Resident>(residents: T[]) {
  const apartments = new Set<string>();
  const floors = new Map<string, Set<number>>();
  const entrances = new Set<string>();
  const blocks = new Set<string>();
  const positions = new Map<string, Set<string>>();
  const entries = residents.map(person => {
    const parts = building(person);
    const base = JSON.stringify(parts);
    const block = normalize(person.address_block_no);
    const entrance = normalize(person.address_stairway);
    const apartment = person.address_appartment_no;
    const unit = JSON.stringify([base, block, entrance, apartment]);
    const point = [person.latitude, person.longitude].join(',');
    if (block) blocks.add(base);
    if (entrance) entrances.add(base);
    if (block || entrance || apartment != null || person.address_floor != null) apartments.add(base);
    if (!positions.has(unit)) positions.set(unit, new Set());
    positions.get(unit)!.add(point);
    if (!floors.has(unit)) floors.set(unit, new Set());
    if (person.address_floor != null) floors.get(unit)!.add(person.address_floor);
    return { person, base, unit, point, block, entrance, apartment, complete: parts.every(Boolean) };
  });

  type Unit = { uncertain: boolean; residents: T[] };
  const points = new Map<string, Map<string, Unit>>();
  for (const { person, base, unit, point, block, entrance, apartment, complete } of entries) {
    const incomplete = !complete || (!block && blocks.has(base)) || (!entrance && entrances.has(base))
      || (apartment == null && apartments.has(base)) || floors.get(unit)!.size > 1;
    const uncertain = incomplete || positions.get(unit)!.size > 1;
    if (!points.has(point)) points.set(point, new Map());
    const units = points.get(point)!;
    const key = incomplete ? String(person.id) : unit;
    if (!units.has(key)) units.set(key, { uncertain, residents: [] });
    units.get(key)!.residents.push(person);
  }

  return Array.from(points.values(), grouped => {
    const units = Array.from(grouped.values());
    const { id, latitude, longitude } = units[0].residents[0];
    return { id, latitude, longitude, units };
  });
}

import L from 'leaflet';
import { distanceRings, formatDistance, type NearbyMember, type NearbyQuery, type NearbyResult } from './useNearby';

export function drawNearby(map: L.Map, query: NearbyQuery, result: NearbyResult) {
  const { origin } = result;
  if (!origin) return;
  const layer = L.layerGroup().addTo(map);
  const position = L.latLng(origin.latitude, origin.longitude);
  const bounds = L.latLngBounds([position]);
  for (const radius of distanceRings(query)) {
    const outer = radius === query.radius;
    const ring = L.circle(position, {
      radius, color: '#0f766e', weight: outer ? 2 : 1.5, dashArray: outer ? undefined : '5 5',
      fillOpacity: outer ? 0.08 : 0, interactive: false,
    }).addTo(layer);
    bounds.extend(ring.getBounds());
  }

  const sharedPositions = new Map<string, NearbyMember[]>();
  for (const person of result.members) {
    const key = `${person.latitude},${person.longitude}`;
    const group = sharedPositions.get(key);
    if (group) group.push(person);
    else sharedPositions.set(key, [person]);
  }

  for (const residents of sharedPositions.values()) {
    const first = residents[0];
    const label = residents.length === 1 ? 'O persoană' : residents.length + ' persoane';
    const popup = document.createElement('div');
    for (const person of residents) {
      const row = document.createElement('p');
      const link = document.createElement('a');
      link.href = '/dashboard/members/' + person.id;
      link.textContent = person.fullName;
      row.append(link, ' · ' + formatDistance(person.meters));
      popup.append(row);
    }
    L.marker([first.latitude, first.longitude], {
      title: label, alt: label,
      icon: L.divIcon({
        className: 'community-badge community-point community-nearby-point',
        html: '<span>' + residents.length + '</span>', iconSize: [28, 28], iconAnchor: [14, 32],
      }),
    }).bindPopup(popup, { maxHeight: 250 }).addTo(layer);
  }

  // Keep the search origin distinct even when residents share its exact coordinates.
  const title = origin.name ?? 'Biserica';
  L.marker(position, {
    title, alt: title, zIndexOffset: 1000, interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'community-origin', iconSize: [19, 19], iconAnchor: [9.5, 9.5] }),
  }).addTo(layer);
  return { layer, bounds };
}

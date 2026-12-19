import type { MapCoordinates } from '../types/communityMap';

const EARTH_RADIUS_METERS = 6371008.8;
const radians = (degrees: number) => degrees * Math.PI / 180;

export function distanceMeters(a: MapCoordinates, b: MapCoordinates) {
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude))
    * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function isWithinRadius(distance: number, radius: number) {
  // Allow for floating-point roundoff at the boundary, before rounding distances for display.
  return distance <= radius + 1e-6;
}

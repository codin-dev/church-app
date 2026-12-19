import type { Mode, Snapshot } from './useLiveMap';

export const densityBands = [
  { min: 1, label: '1–4', color: '#67e8f9' },
  { min: 5, label: '5–9', color: '#2dd4bf' },
  { min: 10, label: '10–24', color: '#a3e635' },
  { min: 25, label: '25–49', color: '#fbbf24' },
  { min: 50, label: '50+', color: '#f97316' },
];

export function densityColor(count: number) {
  return densityBands.reduce((color, band) => count >= band.min ? band.color : color, densityBands[0].color);
}

export interface CellPosition { x: number; y: number }
interface DensityCell extends CellPosition { count: number }

export function cellKey(cell: CellPosition) {
  return cell.x + ',' + cell.y;
}

export function densityCells(data: Snapshot, mode: Mode): { size: number; cells: DensityCell[] } {
  if ('cells' in data) return { size: data.cellSizeDegrees, cells: data.cells };

  const cells = new Map<string, DensityCell>();
  // Fixed cells make the map comparable as the user zooms or changes filters.
  const scale = 200;
  for (const point of data.points) {
    const x = Math.floor(point.longitude * scale);
    const y = Math.floor(point.latitude * scale);
    const key = cellKey({ x, y });
    const existing = cells.get(key);
    if (existing) existing.count += point[mode];
    else cells.set(key, { x, y, count: point[mode] });
  }
  return { size: 1 / scale, cells: [...cells.values()] };
}

import type { Listing } from './listings.ts';

export type Bounds = [number, number, number, number];
export interface MapSelection {
  level: number;
  key: string;
  label: string;
}

// Use the same region or grid cell for drawing the pin and filtering subsequent searches.
export function mapGroupKey(home: Listing, level: number): string {
  if (level >= 8) return home.sourceDistrict;
  if (level === 7) return `${home.sourceDistrict}:${home.legalDong}`;
  const cell = Math.max(0.00008, 0.00032 * 2 ** (level - 2));
  return `${Math.floor(home.lon / cell)}:${Math.floor(home.lat / cell)}`;
}

export function withinMapSearch(home: Listing, selection: MapSelection | null, bounds: Bounds | null) {
  if (selection && mapGroupKey(home, selection.level) !== selection.key) return false;
  if (!bounds) return true;
  const [west, south, east, north] = bounds;
  return home.lon >= west && home.lon <= east && home.lat >= south && home.lat <= north;
}

import type { KakaoMapsSdk, KakaoPlaceResult } from './kakao-maps.ts';

export const cultureFacilities = [
  { id: 'library', label: '도서관' },
  { id: 'convenience', label: '편의점' },
  { id: 'cinema', label: '영화관' },
] as const;
export type CultureFacility = typeof cultureFacilities[number]['id'];
export type LiveCultureFacility = Exclude<CultureFacility, 'library'>;
export const cultureRadiusM = 3000;
export const cultureFacilityLabel = (id: CultureFacility) => cultureFacilities.find(option => option.id === id)!.label;

interface Point { lat: number; lon: number }
export interface CulturePlace { name: string; distanceM: number; url: string }
export type CultureAccess = { status: 'loading' | 'empty' | 'error' } | { status: 'ok'; place: CulturePlace };

export function straightDistanceM(a: Point, b: Point) {
  const radians = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lon - a.lon) * radians / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))));
}

export function nearestSmallLibrary(origin: Point, libraries: readonly (Point & { name: string })[]): CultureAccess {
  const place = libraries.filter(library => Number.isFinite(library.lat) && Number.isFinite(library.lon)).map(library => ({
    name: library.name,
    distanceM: straightDistanceM(origin, library),
    url: `https://map.kakao.com/link/map/${encodeURIComponent(library.name)},${library.lat},${library.lon}`,
  })).filter(row => row.distanceM <= cultureRadiusM).sort((a, b) => a.distanceM - b.distanceM)[0];
  return place ? { status: 'ok', place } : { status: 'empty' };
}

export function nearestCulturePlace(rows: readonly KakaoPlaceResult[], facility: LiveCultureFacility): CultureAccess {
  const places = rows.flatMap(row => {
    const categoryMatches = facility === 'convenience' ? row.category_group_code === 'CS2'
      : row.category_name?.split('>').some(part => part.trim() === '영화관');
    const distanceM = row.distance?.trim() ? Number(row.distance) : NaN;
    if (!categoryMatches || !/^\d+$/.test(row.id) || !row.place_name?.trim() ||
        !Number.isFinite(distanceM) || distanceM < 0 || distanceM > cultureRadiusM) return [];
    return [{ name: row.place_name.trim(), distanceM: Math.round(distanceM), url: `https://place.map.kakao.com/${row.id}` }];
  }).sort((a, b) => a.distanceM - b.distanceM);
  return places[0] ? { status: 'ok', place: places[0] } : { status: 'empty' };
}

export function createCultureSearch(timeoutMs = 10000) {
  const cache = new Map<string, { expires: number; result: CultureAccess }>();
  const pending = new Map<string, Promise<CultureAccess>>();
  return (sdk: KakaoMapsSdk, origin: Point, facility: LiveCultureFacility): Promise<CultureAccess> => {
    const key = `${facility}:${origin.lat}:${origin.lon}`;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached.result);
    const inFlight = pending.get(key);
    if (inFlight) return inFlight;
    const query = new Promise<CultureAccess>(resolve => {
      let settled = false;
      const finish = (result: CultureAccess) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (result.status === 'ok' || result.status === 'empty') {
          if (cache.size >= 120) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: Date.now() + 900000, result });
        }
        resolve(result);
      };
      const timer = setTimeout(() => finish({ status: 'error' }), timeoutMs);
      try {
        const service = new sdk.services.Places();
        const options = { location: new sdk.LatLng(origin.lat, origin.lon), radius: cultureRadiusM, size: 15, sort: sdk.services.SortBy.DISTANCE };
        const callback = (rows: KakaoPlaceResult[], status: string) => {
          if (status === sdk.services.Status.ZERO_RESULT) finish({ status: 'empty' });
          else if (status === sdk.services.Status.OK && Array.isArray(rows)) finish(nearestCulturePlace(rows, facility));
          else finish({ status: 'error' });
        };
        if (facility === 'convenience') service.categorySearch('CS2', callback, options);
        else service.keywordSearch('영화관', callback, options);
      } catch { finish({ status: 'error' }); }
    });
    pending.set(key, query);
    void query.then(() => pending.delete(key));
    return query;
  };
}
export const searchCulturePlaces = createCultureSearch();

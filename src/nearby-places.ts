import type { KakaoMapsSdk, KakaoPlaceResult } from './kakao-maps.ts';
import type { LiveCategory, NearbyPlace } from './surroundings.ts';

export const liveCategories: { id: LiveCategory; code: string; label: string }[] = [
  { id: 'subway', code: 'SW8', label: '지하철' }, { id: 'convenience', code: 'CS2', label: '편의점' },
  { id: 'mart', code: 'MT1', label: '대형마트' }, { id: 'hospital', code: 'HP8', label: '병원' },
  { id: 'pharmacy', code: 'PM9', label: '약국' }, { id: 'cafe', code: 'CE7', label: '카페' },
];
export interface PlaceSearchResult {
  status: 'loading' | 'ok' | 'empty' | 'error';
  places: NearbyPlace[];
  checkedAt?: number;
}
export type PlaceSearchResults = Partial<Record<LiveCategory, PlaceSearchResult>>;
export function normalizePlaces(rows: KakaoPlaceResult[], category: LiveCategory): NearbyPlace[] {
  const definition = liveCategories.find(c => c.id === category)!;
  const seen = new Set<string>();
  return rows.flatMap(row => {
    const lat = row.y?.trim() ? Number(row.y) : NaN, lon = row.x?.trim() ? Number(row.x) : NaN;
    const distance = row.distance?.trim() ? Number(row.distance) : NaN;
    if (!/^\d+$/.test(row.id) || seen.has(row.id) || !row.place_name?.trim() || row.category_group_code !== definition.code
      || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < 33 || lat > 39 || lon < 124 || lon > 132
      || !Number.isFinite(distance) || distance < 0 || distance > 1000) return [];
    seen.add(row.id);
    const address = row.road_address_name || row.address_name || '';
    return [{ id: `kakao-${row.id}`, category, name: row.place_name, description: address || row.category_name,
      lat, lon, distanceM: Math.round(distance), sourceId: 'KAKAO_PLACES',
      positionNote: `${address ? address + ' · ' : ''}제공 매물 위치에서 직선거리. 영업 여부는 장소 정보에서 확인하세요.`,
      url: `https://place.map.kakao.com/${row.id}` }];
  }).sort((a, b) => a.distanceM - b.distanceM).slice(0, 5);
}

/** Only a selected home's public coordinates are sent. Successful responses live in memory for 15 minutes. */
export function createPlaceSearch(options: { now?: () => number; timeoutMs?: number } = {}) {
  const now = options.now ?? Date.now;
  const cache = new Map<string, { expires: number; result: PlaceSearchResult }>();
  const pending = new Map<string, Promise<PlaceSearchResult>>();
  return (sdk: KakaoMapsSdk, lat: number, lon: number, category: LiveCategory): Promise<PlaceSearchResult> => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 33 || lat > 39 || lon < 124 || lon > 132)
      return Promise.resolve({ status: 'error', places: [] });
    const key = `${lat}:${lon}:${category}:1000`;
    const saved = cache.get(key);
    if (saved && saved.expires > now()) return Promise.resolve(saved.result);
    if (pending.has(key)) return pending.get(key)!;
    const request = new Promise<PlaceSearchResult>(resolve => {
      let settled = false;
      const finish = (status: PlaceSearchResult['status'], places: NearbyPlace[] = []) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        const result = { status, places, checkedAt: now() };
        if (status === 'ok' || status === 'empty') {
          if (cache.size >= 600) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: now() + 15 * 60 * 1000, result });
        }
        resolve(result);
      };
      const timer = setTimeout(() => finish('error'), options.timeoutMs ?? 12000);
      try {
        const service = new sdk.services.Places();
        service.categorySearch(liveCategories.find(c => c.id === category)!.code, (rows, status) => {
          if (status === sdk.services.Status.ZERO_RESULT) finish('empty');
          else if (status === sdk.services.Status.OK && Array.isArray(rows)) {
            const places = normalizePlaces(rows, category);
            // Malformed results must not be presented as an absence of real facilities.
            finish(places.length ? 'ok' : 'error', places);
          } else finish('error');
        }, { location: new sdk.LatLng(lat, lon), radius: 1000, size: 5, sort: sdk.services.SortBy.DISTANCE });
      } catch { finish('error'); }
    });
    pending.set(key, request);
    void request.then(() => pending.delete(key));
    return request;
  };
}
export const searchNearbyPlaces = createPlaceSearch();

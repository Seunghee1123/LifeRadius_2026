import type { KakaoAddressResult, KakaoMapsSdk, KakaoPlaceResult } from './kakao-maps.ts';

export interface Workplace {
  name: string;
  address?: string;
  lat: number;
  lon: number;
}

export const defaultWorkplace: Workplace = { name: '예시 목적지', lat: 37.39, lon: 127.12 };
const storageKey = 'wonhomes:commute:workplace:v1';

function validLocation(place: Workplace) {
  return typeof place.name === 'string' && place.name.trim().length > 0 && place.name.length <= 240
    && Number.isFinite(place.lat) && place.lat >= 33 && place.lat <= 39
    && Number.isFinite(place.lon) && place.lon >= 124 && place.lon <= 132;
}

export function readWorkplace(): Workplace {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (saved && validLocation(saved)) {
      return {
        name: saved.name, lat: saved.lat, lon: saved.lon,
        address: typeof saved.address === 'string' ? saved.address : undefined,
      };
    }
  } catch { /* Private browsing can disable local storage. */ }
  return defaultWorkplace;
}

export function saveWorkplace(place: Workplace) {
  if (!validLocation(place)) return;
  try {
    if (place === defaultWorkplace) localStorage.removeItem(storageKey);
    else {
      const { name, address, lat, lon } = place;
      localStorage.setItem(storageKey, JSON.stringify({ name, address, lat, lon }));
    }
  } catch { /* The current selection remains available in the open tab. */ }
}

export function commuteRouteUrl(origin: Workplace, destination: Workplace): string {
  const point = (p: Workplace) => `${encodeURIComponent(p.name.replaceAll(',', ' '))},${p.lat},${p.lon}`;
  return `https://map.kakao.com/link/by/traffic/${point(origin)}/${point(destination)}`;
}

function requestRows<T>(
  sdk: KakaoMapsSdk,
  send: (done: (results: T[], status: string) => void) => void,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('직장 검색 시간 초과')), 8000);
    try {
      send((rows, status) => {
        clearTimeout(timer);
        if (status === sdk.services.Status.ZERO_RESULT) resolve([]);
        else if (status === sdk.services.Status.OK && Array.isArray(rows)) resolve(rows);
        else reject(new Error('직장 검색 실패'));
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

export async function searchWorkplaces(sdk: KakaoMapsSdk, query: string): Promise<Workplace[]> {
  const term = query.trim();
  if (!term) return [];
  const [places, addresses] = await Promise.allSettled([
    requestRows<KakaoPlaceResult>(sdk, done => new sdk.services.Places().keywordSearch(term, done, { size: 6 })),
    requestRows<KakaoAddressResult>(sdk, done => new sdk.services.Geocoder().addressSearch(term, done, { size: 4 })),
  ]);
  const named = places.status === 'fulfilled' ? places.value.map(p => ({
    name: p.place_name,
    address: p.road_address_name || p.address_name,
    lat: Number(p.y),
    lon: Number(p.x),
  })) : [];
  const byAddress = addresses.status === 'fulfilled' ? addresses.value
    .filter(p => p.address_type === 'ROAD_ADDR' || p.address_type === 'REGION_ADDR')
    .map(p => ({
      name: p.road_address?.building_name || p.road_address?.address_name || p.address_name,
      address: p.road_address?.address_name || p.address_name,
      lat: Number(p.y),
      lon: Number(p.x),
    })) : [];

  const matches = new Map<string, Workplace>();
  for (const place of [...byAddress, ...named]) {
    if (validLocation(place)) matches.set(`${place.name}/${place.lat}/${place.lon}`, place);
  }
  if (!matches.size && (places.status === 'rejected' || addresses.status === 'rejected')) {
    throw new Error('직장 검색 실패');
  }
  return [...matches.values()];
}

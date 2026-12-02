/** Minimal types for the official Kakao Maps JavaScript SDK used by this UI. */
export interface KakaoLatLng { getLat(): number; getLng(): number }
export interface KakaoBounds { extend(position: KakaoLatLng): void; contain(position: KakaoLatLng): boolean; isEmpty(): boolean; getSouthWest(): KakaoLatLng; getNorthEast(): KakaoLatLng }
export interface KakaoZoomControl { readonly __controlBrand?: never }
export interface KakaoMap {
  addControl(control: KakaoZoomControl, position: number): void;
  removeControl(control: KakaoZoomControl): void;
  setBounds(bounds: KakaoBounds, top?: number, right?: number, bottom?: number, left?: number): void;
  getBounds(): KakaoBounds;
  setCenter(center: KakaoLatLng): void;
  panTo(center: KakaoLatLng): void;
  getCenter(): KakaoLatLng;
  setLevel(level: number, options?: { animate?: boolean }): void;
  getLevel(): number;
  setMinLevel(level: number): void;
  setMaxLevel(level: number): void;
  relayout(): void;
}
export interface KakaoOverlay { setMap(map: KakaoMap | null): void; setZIndex(zIndex: number): void }
export interface KakaoCircle { setMap(map: KakaoMap | null): void }
export interface PolygonStyle {
  strokeColor: string;
  strokeWeight: number;
  strokeOpacity: number;
  fillColor: string;
  fillOpacity: number;
}
export interface KakaoPolygon {
  setMap(map: KakaoMap | null): void;
  setPath(path: KakaoLatLng[][]): void;
  setOptions(options: PolygonStyle): void;
  setZIndex(index: number): void;
}
export interface KakaoMapsSdk {
  services: {
    Places: new () => {
      categorySearch(code: string, callback: (results: KakaoPlaceResult[], status: string) => void, options: { location: KakaoLatLng; radius: number; size: number; sort: string }): void;
      keywordSearch(keyword: string, callback: (results: KakaoPlaceResult[], status: string) => void, options?: { size?: number; location?: KakaoLatLng; radius?: number; sort?: string }): void;
    };
    Geocoder: new () => {
      addressSearch(address: string, callback: (results: KakaoAddressResult[], status: string) => void, options?: {size?: number}): void;
    };
    Status: { OK: string; ZERO_RESULT: string; ERROR: string };
    SortBy: { DISTANCE: string };
  };
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => KakaoLatLng;
  LatLngBounds: new (southwest?: KakaoLatLng, northeast?: KakaoLatLng) => KakaoBounds;
  Map: new (container: HTMLElement, options: { center: KakaoLatLng; level: number; keyboardShortcuts?: boolean; draggable?: boolean; scrollwheel?: boolean }) => KakaoMap;
  Polygon: new (options: PolygonStyle & { map: KakaoMap; path: KakaoLatLng[][] }) => KakaoPolygon;
  ZoomControl: new () => KakaoZoomControl;
  ControlPosition: { RIGHT: number; BOTTOMRIGHT: number };
  CustomOverlay: new (options: { map?: KakaoMap; content: HTMLElement; position: KakaoLatLng; clickable?: boolean; xAnchor?: number; yAnchor?: number; zIndex?: number }) => KakaoOverlay;
  Circle: new (options: { map?: KakaoMap; center: KakaoLatLng; radius: number; strokeWeight?: number; strokeColor?: string; strokeOpacity?: number; strokeStyle?: 'solid' | 'shortdash' | 'dash'; fillColor?: string; fillOpacity?: number; zIndex?: number }) => KakaoCircle;
  event: {
    addListener(target: KakaoMap | KakaoPolygon, name: string, listener: () => void): void;
    removeListener(target: KakaoMap | KakaoPolygon, name: string, listener: () => void): void;
    preventMap(): void;
  };
}

export interface KakaoPlaceResult {
  id: string; place_name: string; category_group_code: string; category_name: string;
  x: string; y: string; distance: string; address_name: string; road_address_name: string;
  place_url: string;
}

export interface KakaoAddressResult {
  address_name: string;
  address_type: 'REGION' | 'ROAD' | 'REGION_ADDR' | 'ROAD_ADDR';
  x: string; y: string;
  road_address: {address_name: string; building_name: string} | null;
}

declare global {
  interface Window { kakao?: { maps?: KakaoMapsSdk } }
}

export const KAKAO_MAP_ERROR_MESSAGE = '카카오맵을 불러오지 못했어요. 키 설정·등록 도메인·네트워크를 확인해 주세요.';
const SCRIPT_ID = 'seongnam-kakao-maps-sdk';
let sdkPromise: Promise<KakaoMapsSdk> | null = null;
let requestedKey: string | null = null;
let ownedScript: HTMLScriptElement | null = null;

/** Shares one SDK request across mounts; rejection contains no key or request URL. */
export function loadKakaoMaps(javascriptKey: string): Promise<KakaoMapsSdk> {
  const key = javascriptKey.trim();
  if (!key || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error(KAKAO_MAP_ERROR_MESSAGE));
  }
  if (sdkPromise) {
    return requestedKey === key ? sdkPromise : Promise.reject(new Error(KAKAO_MAP_ERROR_MESSAGE));
  }
  // Do not adopt an SDK injected elsewhere with an unknown key.
  if ((document.getElementById(SCRIPT_ID) || document.querySelector('script[src*="dapi.kakao.com/v2/maps/sdk.js"]')) && !ownedScript) {
    return Promise.reject(new Error(KAKAO_MAP_ERROR_MESSAGE));
  }
  requestedKey = key;
  const pending = new Promise<KakaoMapsSdk>((resolve, reject) => {
    const script = document.createElement('script');
    ownedScript = script;
    script.id = SCRIPT_ID;
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
    let settled = false;
    const finish = (sdk?: KakaoMapsSdk) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (sdk) resolve(sdk);
      else {
        script.remove();
        if (ownedScript === script) ownedScript = null;
        reject(new Error(KAKAO_MAP_ERROR_MESSAGE));
      }
    };
    const timeout = window.setTimeout(() => finish(), 15000);
    script.onerror = () => finish();
    script.onload = () => {
      const sdk = window.kakao?.maps;
      if (!sdk || typeof sdk.load !== 'function') { finish(); return; }
      try {
        sdk.load(() => {
          if (typeof sdk.Map === 'function' && typeof sdk.Polygon === 'function') finish(sdk);
          else finish();
        });
      } catch { finish(); }
    };
    document.head.appendChild(script);
  });
  sdkPromise = pending.catch(() => {
    // A retry is explicit. Never fall back to an unrelated provider or key.
    ownedScript?.remove();
    ownedScript = null;
    sdkPromise = null;
    requestedKey = null;
    throw new Error(KAKAO_MAP_ERROR_MESSAGE);
  });
  return sdkPromise;
}

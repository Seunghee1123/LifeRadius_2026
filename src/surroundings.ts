import snapshot from './snapshot/listing-surroundings.json' with { type: 'json' };
import { fitnessFacilities } from './dong-data.ts';
import type { Listing } from './listings.ts';

export type LiveCategory = 'subway' | 'convenience' | 'mart' | 'hospital' | 'pharmacy' | 'cafe';
export type PlaceCategory = 'all' | 'park' | 'library' | LiveCategory;
export const placeCategories: { id: PlaceCategory; label: string }[] = [
  { id: 'all', label: '전체' }, { id: 'subway', label: '지하철' },
  { id: 'convenience', label: '편의점' }, { id: 'mart', label: '대형마트' },
  { id: 'hospital', label: '병원' }, { id: 'pharmacy', label: '약국' },
  { id: 'cafe', label: '카페' }, { id: 'park', label: '공원' },
  { id: 'library', label: '도서관' },
];
export const placeCategoryInfo = (id: PlaceCategory) => placeCategories.find(c => c.id === id)!;
export interface NearbyPlace {
  id: string;
  category: Exclude<PlaceCategory, 'all'>;
  name: string;
  description: string;
  lat: number;
  lon: number;
  distanceM: number;
  sourceId: string;
  positionNote: string;
  url?: string;
}

const records = snapshot.listings as Record<string, { status: string; places: NearbyPlace[] }>;
export const surroundingsMetadata = snapshot.metadata;
export function surroundingsFor(listing: Listing): NearbyPlace[] {
  return listing.dongMatchStatus === 'matched' && records[listing.id]?.status === 'matched'
    ? records[listing.id].places : [];
}
export function fitnessFor(listing: Listing) {
  return fitnessFacilities.filter(p => p.district === listing.district && p.legal_dong === listing.legalDong);
}
export function placeLink(place: NearbyPlace) {
  if (place.url && /^https:\/\/place\.map\.kakao\.com\/\d+$/.test(place.url)) return place.url;
  const label = place.category === 'park' ? '공원 구역 (출입구 미확인)' : place.name;
  return `https://map.kakao.com/link/map/${encodeURIComponent(label)},${place.lat},${place.lon}`;
}

export type ParkShape = { id: string; rings: number[][][] };
let parkShapes: Promise<ParkShape[]> | null = null;
export function getParkShapes() {
  if (!parkShapes) parkShapes = fetch('/data/parks_selected.geojson').then(async response => {
    if (!response.ok) throw new Error('공원 경계를 불러오지 못했어요.');
    const data = await response.json() as { features: { properties: { source_feature_id: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] };
    return data.features.flatMap(f => {
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates as number[][][]] : f.geometry.coordinates as number[][][][];
      return polygons.map(rings => ({ id: f.properties.source_feature_id, rings }));
    });
  }).catch(error => { parkShapes = null; throw error; });
  return parkShapes;
}

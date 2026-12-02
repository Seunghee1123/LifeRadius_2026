import assert from 'node:assert/strict';
import test from 'node:test';
import { createCultureSearch, nearestCulturePlace, nearestSmallLibrary, straightDistanceM } from './culture-access.ts';
import type { KakaoMapsSdk, KakaoPlaceResult } from './kakao-maps.ts';

const origin = { lat: 37.40, lon: 127.1 };
const cinema = (id: string, category_name: string, distance: string): KakaoPlaceResult => ({
  id, place_name: '예시 '+id, category_name, distance, x: '127.1', y: '37.4',
  address_name: '', road_address_name: '', category_group_code: 'CT1', place_url: 'https://invalid.example',
});

test('verified small-library points are compared by bounded straight distance', () => {
  assert.equal(straightDistanceM(origin, origin), 0);
  const near = { ...origin, lat: 37.401, name: '가까운 도서관' };
  const far = { ...origin, lat: 37.45, name: '먼 도서관' };
  assert.deepEqual(nearestSmallLibrary(origin, [far]), { status: 'empty' });
  const result = nearestSmallLibrary(origin, [far, near]);
  assert.equal(result.status, 'ok');
  if (result.status === 'ok') {
    assert.equal(result.place.distanceM, 111);
    assert.equal(result.place.name, near.name);
  }
});

test('cinema results reject unrelated categories, invalid IDs, and out-of-radius rows', () => {
  const category = '문화,예술 > 영화,영상 > 영화관 > CGV';
  const result = nearestCulturePlace([
    cinema('1', '문화,예술 > 공연시설 > 극장', '23'),
    cinema('2', category, '210'),
    cinema('9', category, '3300'),
    cinema('3', category, '52'),
    cinema('5', category, ''),
    cinema('<script>', category, '1'),
  ], 'cinema');
  assert.deepEqual(result, { status: 'ok', place: { name: '예시 3', distanceM: 52, url: 'https://place.map.kakao.com/3' } });
  assert.deepEqual(nearestCulturePlace([cinema('1', category, '15')], 'convenience'), { status: 'empty' });
});

test('category and keyword use the same radius, while repeated queries reuse their result', async () => {
  const recorded: string[] = [];
  class Places {
    categorySearch(code: string, callback: (rows: KakaoPlaceResult[], status: string) => void, options: { radius: number }) {
      recorded.push(code + ':' + options.radius);
      callback([{ ...cinema('7', '가정,생활 > 편의점', '80'), category_group_code: 'CS2' }], 'OK');
    }
    keywordSearch(keyword: string, callback: (rows: KakaoPlaceResult[], status: string) => void, options: { radius: number }) {
      recorded.push(keyword + ':' + options.radius);
      callback([], 'ZERO_RESULT');
    }
  }
  const sdk = { LatLng: class {}, services: { Places, Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT' }, SortBy: { DISTANCE: 'distance' } } } as unknown as KakaoMapsSdk;
  const search = createCultureSearch();
  const [first, second, other] = await Promise.all([search(sdk, origin, 'convenience'), search(sdk, origin, 'convenience'), search(sdk, origin, 'cinema')]);
  assert.equal(first, second);
  assert.equal(first.status, 'ok');
  assert.equal(other.status, 'empty');
  assert.deepEqual(recorded, ['CS2:3000', '영화관:3000']);
});

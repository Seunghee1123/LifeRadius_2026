import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlaceSearch, normalizePlaces } from './nearby-places.ts';
import type { KakaoMapsSdk, KakaoPlaceResult } from './kakao-maps.ts';

const place: KakaoPlaceResult = { id: '1234', place_name: '예시 편의점', category_group_code: 'CS2',
  category_name: '가정,생활 > 편의점', x: '127.13', y: '37.41', distance: '85',
  address_name: '성남시', road_address_name: '', place_url: 'https://place.map.kakao.com/1234' };
function mockSdk(handler: (callback: (rows: KakaoPlaceResult[], status: string) => void) => void) {
  const calls: { code: string; options: { radius: number; size: number; location: { lat: number; lon: number }; sort: string } }[] = [];
  const sdk = { LatLng: class { lat: number; lon: number; constructor(lat: number, lon: number) { this.lat = lat; this.lon = lon; } }, services: {
    Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT', ERROR: 'ERROR' }, SortBy: { DISTANCE: 'distance' },
    Places: class { categorySearch(code: string, callback: (rows: KakaoPlaceResult[], status: string) => void, options: typeof calls[number]['options']) { calls.push({ code, options }); handler(callback); } },
  } } as unknown as KakaoMapsSdk;
  return { sdk, calls };
}

test('invalid, out-of-radius, wrong-category and duplicate places cannot enter a home result', () => {
  const result = normalizePlaces([place, place, { ...place, id: '55', distance: '12' },
    { ...place, id: '56', distance: '' }, { ...place, id: '57', x: 'NaN' }, { ...place, id: '58', y: '0' },
    { ...place, id: '59', distance: '1001' }, { ...place, id: '60', category_group_code: 'HP8' },
    { ...place, id: '<script>' }, { ...place, id: '61', distance: '-3' }], 'convenience');
  assert.deepEqual(result.map(p => [p.id, p.distanceM]), [['kakao-55',12], ['kakao-1234',85]]);
  assert.equal(result[0].url, 'https://place.map.kakao.com/55');
  assert.equal(result[0].sourceId, 'KAKAO_PLACES');
});

test('one selected coordinate is queried with a 1km radius; concurrent and fresh cached searches are reused', async () => {
  let tick = 1000;
  const { sdk, calls } = mockSdk(callback => setTimeout(() => callback([place], 'OK'), 1));
  const search = createPlaceSearch({ now: () => tick });
  const first = search(sdk, 37.41, 127.13, 'convenience');
  const repeated = search(sdk, 37.41, 127.13, 'convenience');
  assert.equal(first, repeated);
  assert.equal((await first).status, 'ok');
  assert.deepEqual(calls[0], { code: 'CS2', options: { location: calls[0].options.location, radius: 1000, size: 5, sort: 'distance' } });
  assert.equal(calls[0].options.location.lat, 37.41);
  assert.equal(calls[0].options.location.lon, 127.13);
  await search(sdk, 37.41, 127.13, 'convenience');
  assert.equal(calls.length, 1);
  await search(sdk, 37.42, 127.13, 'convenience');
  assert.equal(calls.length, 2);
  tick += 15 * 60 * 1000 + 1;
  await search(sdk, 37.41, 127.13, 'convenience');
  assert.equal(calls.length, 3);
});

test('empty results are cached while failed and malformed requests remain retryable', async () => {
  const search = createPlaceSearch();
  const { sdk, calls } = mockSdk(callback => {
    if (calls.length === 1) callback([], 'ERROR');
    else if (calls.length === 2) callback([{ ...place, distance: '' }], 'OK');
    else callback([], 'ZERO_RESULT');
  });
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).status, 'error');
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).status, 'error');
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).status, 'empty');
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).status, 'empty');
  assert.equal(calls.length, 3);
});

test('a timed-out request cannot replace its retry when the old callback arrives late', async () => {
  const callbacks: ((rows: KakaoPlaceResult[], status: string) => void)[] = [];
  const { sdk, calls } = mockSdk(callback => callbacks.push(callback));
  const search = createPlaceSearch({ timeoutMs: 8 });
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).status, 'error');
  const retry = search(sdk, 37.41, 127.13, 'convenience');
  callbacks[1]([{ ...place, id: '77', place_name: '다시 확인한 시설' }], 'OK');
  callbacks[0]([place], 'OK');
  assert.equal((await retry).places[0].name, '다시 확인한 시설');
  assert.equal((await search(sdk, 37.41, 127.13, 'convenience')).places[0].id, 'kakao-77');
  assert.equal((await search(sdk, NaN, 127.13, 'convenience')).status, 'error');
  assert.equal(calls.length, 2);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createTransitRouting as createRouting, scheduleCommuteRequest, type RouteState } from './transit-routing.ts';

const home = { lat: 37.41, lon: 127.13 };
const work = { lat: 37.4, lon: 127.1 };
const exampleEndpoint = 'https://routing.example/api/plan/coords';
const createTransitRouting = (options: NonNullable<Parameters<typeof createRouting>[0]>) =>
  createRouting({ endpoint: exampleEndpoint, ...options });

test('missing or invalid routing configuration never sends a request', async () => {
  for (const endpoint of ['', 'http://routing.example/api', exampleEndpoint + '?token=example']) {
    const route = createRouting({ endpoint, request: async () => assert.fail('request sent without a valid endpoint') });
    assert.deepEqual(await route(home, work, '08:00'), { status: 'error', reason: 'unconfigured' });
    assert.equal(route.cached(home, work, '08:00'), undefined);
  }
});

test('retry acts on a failed journey once and ignores a late response after cancellation', async () => {
  const states: RouteState[] = [];
  const nextTick = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  let calls = 0;
  let resolveRetry!: (route: RouteState) => void;
  const handle = scheduleCommuteRequest(async () => {
    if (++calls === 1) throw new Error('offline');
    return new Promise<RouteState>(resolve => { resolveRetry = resolve; });
  }, state => states.push(state), 0);

  handle.retry();
  await nextTick();
  assert.deepEqual(states, [{ status: 'error', reason: 'network' }]);
  handle.retry();
  handle.retry();
  assert.equal(calls, 2);
  assert.deepEqual(states.at(-1), { status: 'loading' });
  handle.cancel();
  resolveRetry({ status: 'unavailable' });
  await nextTick();
  assert.equal(states.length, 2);
});

test('a completed request with no route is not eligible for retry', async () => {
  let calls = 0;
  const handle = scheduleCommuteRequest(async () => { calls++; return { status: 'unavailable' }; }, () => {}, 0);
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  handle.retry();
  assert.equal(calls, 1);
  handle.cancel();
});
const walk = { mode: 'WALK', from: '출발지', to: '야탑역', min: 4 };
const bus = { mode: 'BUS', route: '55', from: '야탑역', to: '판교역', min: 16 };
const itinerary = {
  found: true, departure: '08:00', arrival: '08:25', durationMin: 25, transfers: 0, legs: [walk, bus],
};
const walking = { ...itinerary, durationMin: 12, arrival: '08:12', legs: [walk] };

function mockResult(body: unknown) {
  return createTransitRouting({ request: async () => Response.json(body) })(home, work, '08:00');
}

test('sends only coordinates, time and alternative count and preserves stops, rides and walking legs', async () => {
  const route = createTransitRouting({ request: async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin + url.pathname, exampleEndpoint);
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      fromLat: '37.41', fromLon: '127.13', toLat: '37.4', toLon: '127.1', time: '08:00', alternatives: '2',
    });
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.referrerPolicy, 'no-referrer');
    return Response.json(itinerary);
  } });
  const result = await route(home, work, '08:00');
  assert.deepEqual(result, {
    status: 'ready', minutes: 25, transfers: 0, departure: '08:00', arrival: '08:25', lines: ['55'],
    legs: [
      { mode: 'WALK', route: '', from: '출발지', to: '야탑역', minutes: 4 },
      { mode: 'BUS', route: '55', from: '야탑역', to: '판교역', minutes: 16 },
    ],
  });
});

test('chooses a validated transit alternative before walking; malformed and unavailable journeys stay distinct', async () => {
  const malformed = { ...itinerary, legs: [walk, { ...bus, to: '' }] };
  const mixed = await mockResult({ ...walking, options: [null, malformed, itinerary] });
  assert.equal(mixed.status, 'ready');
  assert.equal((await mockResult({ ...malformed, options: [walking] })).status, 'walking');
  assert.equal((await mockResult(walking)).status, 'walking');
  assert.equal((await mockResult({ found: false })).status, 'unavailable');
  for (const body of [
    {}, malformed, { ...itinerary, durationMin: -1 }, { ...itinerary, arrival: '' },
    { ...itinerary, legs: [{ ...bus, mode: 'CAR' }] }, { ...itinerary, legs: [] },
  ]) assert.deepEqual(await mockResult(body), { status: 'error', reason: 'invalid' });
});

test('invalid points or departure times make no network request', async () => {
  let calls = 0;
  const route = createTransitRouting({ request: async () => { calls++; return Response.json(itinerary); } });
  for (const time of ['24:00', '8:00', '08:70', '']) {
    assert.deepEqual(await route(home, work, time), { status: 'error', reason: 'invalid' });
  }
  for (const point of [{ lat: NaN, lon: 127 }, { lat: 94, lon: 0 }, { lat: 37, lon: Infinity }]) {
    assert.deepEqual(await route(point, home, '08:00'), { status: 'error', reason: 'invalid' });
  }
  assert.equal(calls, 0);
});

test('coalesces exact requests and caches each coordinate pair and departure independently with expiry and a bound', async () => {
  let calls = 0, clock = 1000;
  const route = createTransitRouting({ cacheSize: 2, now: () => clock, request: async () => {
    calls++;
    return Response.json({ ...itinerary, durationMin: calls });
  } });
  assert.equal(route.cached(home, work, '08:00'), undefined);
  assert.equal(calls, 0);
  const first = route(home, work, '08:00');
  const duplicate = route(home, work, '08:00');
  assert.deepEqual(await first, await duplicate);
  assert.deepEqual(route.cached(home, work, '08:00'), await first);
  assert.equal(route.cached(work, home, '08:00'), undefined);
  assert.equal(route.cached(home, work, '08:15'), undefined);
  assert.deepEqual(await route(home, work, '08:00'), await first);
  const reverse = await route(work, home, '08:00');
  assert.notDeepEqual(reverse, await first);
  const evening = await route(home, work, '18:00');
  assert.notDeepEqual(evening, reverse);
  assert.equal(calls, 3);
  assert.equal(route.cached(home, work, '08:00'), undefined);
  assert.notDeepEqual(await route(home, work, '08:00'), await first);
  assert.equal(calls, 4);
  clock += 15 * 60 * 1000 + 1;
  assert.equal(route.cached(home, work, '18:00'), undefined);
  assert.equal(calls, 4);
  assert.notDeepEqual(await route(home, work, '18:00'), evening);
  assert.equal(calls, 5);
});

test('honors rate limiting across listings and recovers from non-cacheable failures', async () => {
  let calls = 0, clock = 1;
  const responses = [
    new Response(null, { status: 429, headers: { 'Retry-After': '7' } }),
    new Response(null, { status: 503 }), new Response('broken json'),
    new Response(null, { status: 500 }), Response.json({ found: false }),
  ];
  const route = createTransitRouting({ now: () => clock, request: async () => responses[calls++] });
  assert.deepEqual(await route(home, work, '08:00'), { status: 'error', reason: 'rate-limit', retryAfterSeconds: 7 });
  clock += 2000;
  assert.deepEqual(await route(work, home, '18:00'), { status: 'error', reason: 'rate-limit', retryAfterSeconds: 5 });
  assert.equal(calls, 1);
  clock += 5000;
  for (const reason of ['busy', 'invalid', 'network']) {
    assert.deepEqual(await route(home, work, '08:00'), { status: 'error', reason });
  }
  assert.deepEqual(await route(home, work, '08:00'), { status: 'unavailable' });
  assert.deepEqual(await route(home, work, '08:00'), { status: 'unavailable' });
  assert.equal(calls, 5);
});

function pendingFetch() {
  const calls: { time: string; signal: AbortSignal; finish: () => void }[] = [];
  const request: typeof fetch = (url, init) => new Promise<Response>((resolve, reject) => {
    const signal = init!.signal!;
    calls.push({
      time: new URL(String(url)).searchParams.get('time')!, signal, finish: () => resolve(Response.json(itinerary)),
    });
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  return { request, calls };
}

test('cancels obsolete requests and caps concurrency without canceling other subscribers', async () => {
  const { request, calls } = pendingFetch();
  const route = createTransitRouting({ request });
  const firstConsumer = new AbortController(), lastConsumer = new AbortController(), obsolete = new AbortController();
  const a = route(home, work, '08:00', firstConsumer.signal);
  const aShared = route(home, work, '08:00', lastConsumer.signal);
  const b = route(home, work, '09:00');
  const c = route(home, work, '10:00', obsolete.signal);
  const d = route(home, work, '11:00');
  assert.equal(calls.length, 2);
  obsolete.abort();
  firstConsumer.abort();
  assert.deepEqual(await c, { status: 'error', reason: 'aborted' });
  assert.deepEqual(await a, { status: 'error', reason: 'aborted' });
  assert.equal(calls[0].signal.aborted, false);
  lastConsumer.abort();
  assert.deepEqual(await aShared, { status: 'error', reason: 'aborted' });
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(calls[0].signal.aborted, true);
  assert.deepEqual(calls.map(call => call.time), ['08:00', '09:00', '11:00']);
  calls[1].finish();
  calls[2].finish();
  assert.equal((await b).status, 'ready');
  assert.equal((await d).status, 'ready');
  const again = route(home, work, '08:00');
  calls[3].finish();
  assert.equal((await again).status, 'ready');
});

test('timeouts release the request slot and can be retried immediately', async () => {
  const { request, calls } = pendingFetch();
  const route = createTransitRouting({ request, timeoutMs: 10 });
  assert.deepEqual(await route(home, work, '08:00'), { status: 'error', reason: 'timeout' });
  assert.equal(calls[0].signal.aborted, true);
  const retry = route(home, work, '08:00');
  calls[1].finish();
  assert.equal((await retry).status, 'ready');
});

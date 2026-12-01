export interface TransitPoint { lat: number; lon: number }
export interface TransitLeg { mode: string; route: string; from: string; to: string; minutes: number | null }
interface Journey {
  minutes: number;
  transfers: number;
  departure: string;
  arrival: string;
  lines: string[];
  legs: TransitLeg[];
}
type RouteError = 'network' | 'timeout' | 'rate-limit' | 'busy' | 'invalid' | 'aborted' | 'unconfigured';
export type RouteState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; reason: RouteError; retryAfterSeconds?: number }
  | ({ status: 'ready' | 'walking' } & Journey);

const configuredEndpoint = typeof __TRANSIT_ROUTING_URL__ === 'string' ? __TRANSIT_ROUTING_URL__ : '';
const travelModes = new Set(['BUS', 'SUBWAY', 'RAIL', 'FERRY', 'AIR', 'WALK']);
const timePattern = /^\d{2}:[0-5]\d$/;
const failure = (reason: RouteError): RouteState => ({ status: 'error', reason });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const label = (value: unknown) => typeof value === 'string' ? value.trim() : '';

function journey(value: unknown): (Journey & {status: 'ready' | 'walking'}) | null {
  if (!isRecord(value) || !integer(value.durationMin) || !integer(value.transfers)
    || !Array.isArray(value.legs) || !value.legs.length) return null;
  const departure = label(value.departure), arrival = label(value.arrival);
  if (!timePattern.test(departure) || !timePattern.test(arrival)) return null;
  const legs: TransitLeg[] = [];
  for (const raw of value.legs) {
    if (!isRecord(raw) || !travelModes.has(label(raw.mode))) return null;
    const mode = label(raw.mode), route = label(raw.route), from = label(raw.from), to = label(raw.to);
    if (!from || !to) return null;
    legs.push({ mode, route, from, to, minutes: integer(raw.min) ? raw.min : null });
  }
  const rides = legs.filter(leg => leg.mode !== 'WALK');
  return {
    status: rides.length ? 'ready' : 'walking', minutes: value.durationMin, transfers: value.transfers,
    departure, arrival, lines: [...new Set(rides.map(leg => leg.route).filter(Boolean))], legs,
  };
}

// Sometimes the provider recommends walking even though a transit alternative exists.
function parseResult(body: unknown): RouteState {
  if (!isRecord(body) || typeof body.found !== 'boolean') return failure('invalid');
  if (!body.found) return { status: 'unavailable' };
  let walk: ReturnType<typeof journey> = null;
  for (const option of [body, ...(Array.isArray(body.options) ? body.options : [])]) {
    const result = journey(option);
    if (result?.status === 'ready') return result;
    if (result && !walk) walk = result;
  }
  return walk ?? failure('invalid');
}

interface Job {
  url: URL;
  controller: AbortController;
  started: boolean;
  listeners: Set<(result: RouteState) => void>;
}
interface ClientOptions {
  endpoint?: string;
  request?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  cacheSize?: number;
}

/** Shares requests between detail and compare, including when only one consumer leaves the screen. */
export function createTransitRouting({
  endpoint = configuredEndpoint, request = (url, init) => fetch(url, init),
  now = Date.now, timeoutMs = 10000, cacheSize = 96,
}: ClientOptions = {}) {
  let routeEndpoint: URL | undefined;
  try {
    const url = new URL(endpoint);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) routeEndpoint = url;
  } catch { /* Routing is optional when an endpoint has not been configured. */ }
  const cache = new Map<string, { result: RouteState; expires: number }>();
  const jobs = new Map<string, Job>();
  const queue: Job[] = [];
  let running = 0;
  let limitedUntil = 0;

  const limited = (): RouteState => ({
    status: 'error', reason: 'rate-limit', retryAfterSeconds: Math.max(1, Math.ceil((limitedUntil - now()) / 1000)),
  });
  async function query(job: Job): Promise<RouteState> {
    if (limitedUntil > now()) return limited();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; job.controller.abort(); }, timeoutMs);
    try {
      const response = await request(job.url, {
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: job.controller.signal,
      });
      if (response.status === 429) {
        const retry = response.headers.get('Retry-After')?.trim() ?? '';
        const until = /^\d+$/.test(retry) ? now() + Number(retry) * 1000 : Date.parse(retry);
        limitedUntil = Math.max(limitedUntil, Number.isFinite(until) && until > now() ? until : now() + 30000);
        return limited();
      }
      if (response.status === 503) return failure('busy');
      if (!response.ok) return failure('network');
      const body: unknown = await response.json();
      return parseResult(body);
    } catch (error) {
      if (timedOut) return failure('timeout');
      if (job.controller.signal.aborted) return failure('aborted');
      return failure(error instanceof SyntaxError ? 'invalid' : 'network');
    } finally { clearTimeout(timeout); }
  }
  function pump() {
    while (running < 2 && queue.length > 0) {
      const job = queue.shift()!;
      running++;
      job.started = true;
      void query(job).then(result => {
        if (jobs.get(job.url.href) !== job) return;
        jobs.delete(job.url.href);
        if (result.status === 'ready' || result.status === 'walking' || result.status === 'unavailable') {
          cache.set(job.url.href, { result, expires: now() + 15 * 60 * 1000 });
          if (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
        }
        for (const done of job.listeners) done(result);
      }).finally(() => { running--; pump(); });
    }
  }
  function routeUrl(from: TransitPoint, to: TransitPoint, time: string) {
    if (!routeEndpoint) return undefined;
    const url = new URL(routeEndpoint);
    url.search = new URLSearchParams({
      fromLat: String(from.lat), fromLon: String(from.lon), toLat: String(to.lat), toLon: String(to.lon), time, alternatives: '2',
    }).toString();
    return url;
  }
  function cachedResult(url: URL) {
    const entry = cache.get(url.href);
    return entry && entry.expires > now() ? entry.result : undefined;
  }
  function getTransitRoute(from: TransitPoint, to: TransitPoint, time: string, signal?: AbortSignal): Promise<RouteState> {
    if (signal?.aborted) return Promise.resolve(failure('aborted'));
    if (![from, to].every(p => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180)
      || !timePattern.test(time) || Number(time.slice(0, 2)) > 23) return Promise.resolve(failure('invalid'));
    const url = routeUrl(from, to, time);
    if (!url) return Promise.resolve(failure('unconfigured'));
    const cached = cachedResult(url);
    if (cached) return Promise.resolve(cached);
    cache.delete(url.href);
    if (limitedUntil > now()) return Promise.resolve(limited());
    let job = jobs.get(url.href);
    if (!job) {
      job = { url, controller: new AbortController(), started: false, listeners: new Set() };
      jobs.set(url.href, job);
      queue.push(job);
    }
    const active = job;
    return new Promise(resolve => {
      const done = (result: RouteState) => {
        signal?.removeEventListener('abort', abort);
        active.listeners.delete(done);
        resolve(result);
      };
      const abort = () => {
        done(failure('aborted'));
        if (!active.listeners.size) {
          jobs.delete(url.href);
          if (active.started) active.controller.abort();
          else queue.splice(queue.indexOf(active), 1);
        }
      };
      active.listeners.add(done);
      signal?.addEventListener('abort', abort, { once: true });
      pump();
    });
  }
  return Object.assign(getTransitRoute, {
    cached: (from: TransitPoint, to: TransitPoint, time: string) => {
      const url = routeUrl(from, to, time);
      return url ? cachedResult(url) : undefined;
    },
  });
}

export const getTransitRoute = createTransitRouting();

export function scheduleCommuteRequest(
  load: (signal: AbortSignal) => Promise<RouteState>,
  publish: (result: RouteState) => void,
  delayMs = 200,
) {
  const controller = new AbortController();
  let failed = false;
  async function run() {
    const result = await load(controller.signal).catch(() => failure('network'));
    if (controller.signal.aborted) return;
    failed = result.status === 'error' && result.reason !== 'unconfigured';
    publish(result);
  }
  const timer = setTimeout(run, delayMs);
  return {
    cancel() { clearTimeout(timer); controller.abort(); },
    retry() {
      if (!failed || controller.signal.aborted) return;
      failed = false;
      publish({ status: 'loading' });
      void run();
    },
  };
}

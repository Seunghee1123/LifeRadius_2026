import { dongByCode, environmentCriteria, environmentPreferenceFit, filtersWithRequiredPreferences, workplaceDistanceKm, type Filters, type Listing } from './listings.ts';
import { getTransitRoute, type RouteState, type TransitPoint } from './transit-routing.ts';
import type { Importance } from './preference-settings.ts';

export type DiscoveryRoutes = Partial<Record<string, RouteState>>;
export interface CandidateArea {
  code: string;
  name: string;
  district: string;
  homes: Listing[];
  parkScore: number;
  hottestShare: number;
  bestFit: number;
  fastestMinutes: number | null;
}

export type VerifiedRoute = Extract<RouteState, { minutes: number }>;
export type SelectedArea = Pick<CandidateArea, 'code' | 'name'>;

export function verifiedRoute(route?: RouteState): VerifiedRoute | undefined {
  return route?.status === 'ready' || route?.status === 'walking' ? route : undefined;
}

export function remainingCommuteMinutes(route: RouteState | undefined, maximum: number | null) {
  const journey = verifiedRoute(route);
  return journey && maximum !== null && Number.isFinite(maximum) && maximum >= 0 ? maximum - journey.minutes : null;
}

interface RankedHome { home: Listing; fit: number; score: number; distance: number; minutes: number | null }

function compareHomes(a: RankedHome, b: RankedHome) {
  return b.score - a.score
    || (a.minutes ?? Number.MAX_SAFE_INTEGER) - (b.minutes ?? Number.MAX_SAFE_INTEGER)
    || a.distance - b.distance;
}

export function candidateAreas(homes: Listing[], filters: Filters, destination: TransitPoint, timeFilter?: {
  maximum: number; routes: DiscoveryRoutes; preferenceWeight?: Importance;
}): CandidateArea[] {
  if (timeFilter && (!Number.isFinite(timeFilter.maximum) || timeFilter.maximum < 0)) return [];
  const groups = new Map<string, RankedHome[]>();
  const applied = filtersWithRequiredPreferences(filters);
  const preferred = environmentCriteria.filter(({ key }) => applied[key] === 'prefer').map(({ key }) => key);
  const commuteWeight = timeFilter?.preferenceWeight ?? 0;
  for (const home of homes) {
    const code = home.adminDongCode;
    if (!code || !dongByCode.has(code)) continue;
    const distance = workplaceDistanceKm(home, destination);
    if (distance === null) continue;
    const minutes = verifiedRoute(timeFilter?.routes[home.id])?.minutes ?? null;
    const withinTime = timeFilter !== undefined && minutes !== null && minutes <= timeFilter.maximum;
    if (timeFilter && !commuteWeight && !withinTime) continue;
    const environmentFit = environmentPreferenceFit(home, preferred, filters);
    const commuteFit = withinTime && commuteWeight > 0;
    const group = groups.get(code) ?? [];
    group.push({
      home, distance, minutes,
      fit: environmentFit.count + Number(commuteFit),
      score: environmentFit.score + (commuteFit ? commuteWeight : 0),
    });
    groups.set(code, group);
  }

  const ranked = [...groups.entries()].map(([code, rows]) => {
    rows.sort(compareHomes);
    const dong = dongByCode.get(code)!;
    const shortest = rows.reduce((best, row) => Math.min(best, row.minutes ?? Infinity), Infinity);
    const area: CandidateArea = {
      code, name: dong.dong, district: dong.district, homes: rows.map(row => row.home), bestFit: rows[0].fit,
      parkScore: dong.metrics.park.value, hottestShare: dong.metrics.heat.value,
      fastestMinutes: Number.isFinite(shortest) ? shortest : null,
    };
    return { area, best: rows[0] };
  });
  return ranked.sort((a, b) => compareHomes(a.best, b.best) || a.area.name.localeCompare(b.area.name, 'ko')).map(row => row.area);
}

// Check one promising home per neighbourhood before returning to the same area.
export function routeCheckOrder(areas: CandidateArea[], selectedAreaCode?: string): Listing[] {
  if (selectedAreaCode) return areas.find(area => area.code === selectedAreaCode)?.homes ?? [];
  const order: Listing[] = [];
  const max = Math.max(0, ...areas.map(area => area.homes.length));
  for (let index = 0; index < max; index++) {
    for (const area of areas) if (area.homes[index]) order.push(area.homes[index]);
  }
  return order;
}

export const discoveryBatchSize = 12;

export function areaRouteRecheckBatch(area: CandidateArea, comparedIds: readonly string[], priorityIds: readonly string[]) {
  const homesById = new Map(area.homes.map(home => [home.id, home]));
  // Give compared homes a place even when earlier results filled the whole batch.
  const orderedIds = new Set([...comparedIds, ...priorityIds, ...homesById.keys()]);
  return [...orderedIds].flatMap(id => {
    const home = homesById.get(id);
    return home ? [home] : [];
  }).slice(0, discoveryBatchSize);
}

export function nextDiscoveryBatch(queue: Listing[], routes: DiscoveryRoutes, retry = false) {
  return queue.filter(home => retry ? routes[home.id]?.status === 'error' : !routes[home.id]).slice(0, discoveryBatchSize);
}

export async function checkDiscoveryBatch(
  batch: Listing[], destination: TransitPoint, departure: string, signal: AbortSignal,
  onResult: (id: string, route: RouteState) => void,
  lookup: (from: TransitPoint, to: TransitPoint, time: string, signal: AbortSignal) => Promise<RouteState> = getTransitRoute,
) {
  for (const home of batch.slice(0, discoveryBatchSize)) {
    if (signal.aborted) break;
    const route = await lookup(home, destination, departure, signal).catch((): RouteState => ({ status: 'error', reason: 'network' }));
    if (signal.aborted) break;
    onResult(home.id, route);
    // Leave the remaining homes unqueried when connectivity or provider capacity is the problem.
    if (route.status === 'error' && route.reason !== 'invalid') break;
  }
}

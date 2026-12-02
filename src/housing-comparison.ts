import energySnapshot from './snapshot/comparison-reference.json' with { type: 'json' };
import { dongs, type Percentile } from './dong-data.ts';
import { dongByCode, environmentDisplayValue, listings, monthlyTotal, type EnvironmentKey, type Listing } from './listings.ts';
import type { ZoningType } from './preference-settings.ts';
import { walkingMinutes } from './walking.ts';

export interface ComparisonSettings {
  energyPct: number;
  commuteDays: number;
  parkVisits: number;
  libraryVisits: number;
}

export const defaultComparisonSettings: ComparisonSettings = {
  energyPct: 100, commuteDays: 20, parkVisits: 8, libraryVisits: 4,
};

export interface ComparisonRank { topPct: number; referenceN: number; position?: number; tied?: boolean }

export function comparisonSpread(values: readonly (number | null)[]) {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (known.length < 2 || known.length !== values.length) return null;
  return Math.max(...known) - Math.min(...known);
}

export function comparisonDifferenceLabel(values: (number | null)[], format: (value: number) => string, equal = '같음') {
  const spread = comparisonSpread(values);
  if (spread === null) return null;
  return spread === 0 ? equal : `${values.length > 2 ? '최대 ' : ''}${format(spread)} 차이`;
}

export function environmentDifferenceLabel(homes: Listing[], key: EnvironmentKey, zone?: ZoningType) {
  if (homes.length < 2) return null;
  const values = homes.map(home => environmentDisplayValue(home, key, zone));
  if (values.every(value => typeof value === 'string')) {
    return new Set(values).size === 1 ? '기록 유형 같음' : '기록 유형 다름';
  }
  if (!values.every(value => typeof value === 'number')) return null;
  const unit = key === 'mildHeat' || key === 'neighborhoodZoning' ? '%p' : key === 'lowEnergy' ? '원' : 'm';
  return comparisonDifferenceLabel(values, difference => difference.toLocaleString('ko-KR') + unit, '표시값 같음');
}

const energyUse: Record<string, {electricKwh:number; gasMj:number}> = energySnapshot.dongs;

/** Give identical observations the midpoint of their positions, keeping the reference size. */
function rankings(values: (number | null)[], higherIsBetter = false) {
  const frequencies = new Map<number, number>();
  let referenceN = 0;
  for (const value of values) {
    if (value === null) continue;
    frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
    referenceN++;
  }
  const ranked = new Map<number, ComparisonRank>();
  let better = 0;
  const ordered = [...frequencies].sort(([a], [b]) => higherIsBetter ? b - a : a - b);
  for (const [value, tied] of ordered) {
    ranked.set(value, { topPct: 100 * (better + tied / 2) / referenceN, referenceN });
    better += tied;
  }
  return ranked;
}

const parkRanks = rankings(listings.map(l => l.parkDistanceM));
const libraryRanks = rankings(listings.map(l => l.libraryDistanceM));
const energyRanks = rankings(dongs.map(d => d.metrics.energy.value));
const coolingRanks = rankings(dongs.map(d => d.metrics.heat.regional_cooling.won_per_land100m2_month_average), true);

function existingRank(rank: Percentile | undefined): ComparisonRank | null {
  return rank ? { topPct: rank.top_pct, referenceN: rank.reference_n, position: rank.better_count + 1, tied: rank.tie_count > 1 } : null;
}

function lookup(ranks: Map<number, ComparisonRank>, value: number | null) {
  return value === null ? null : ranks.get(value) ?? null;
}

function monthlyMinutes(minutes: number | null, trips: number, directions: 1 | 2) {
  if (!Number.isInteger(trips) || trips < 0) return null;
  if (!trips) return 0;
  return minutes === null ? null : minutes * trips * directions;
}

export function housingComparison(listing: Listing, settings = defaultComparisonSettings, outboundMinutes: number | null = null, inboundMinutes: number | null = null) {
  const dong = listing.dongMatchStatus === 'matched' && listing.adminDongCode ? dongByCode.get(listing.adminDongCode) : undefined;
  const energy = dong && energyUse[dong.climate_emd_code];
  const energyBaseWon = dong?.metrics.energy.value ?? null;
  const coolingMonthlyWon = dong?.metrics.heat.regional_cooling.won_per_land100m2_month_average ?? null;
  const energyWon = energyBaseWon === null || !Number.isFinite(settings.energyPct) || settings.energyPct < 0
    ? null : Math.round(energyBaseWon * settings.energyPct / 100);
  const rentEnergyWon = energyWon === null || listing.monthlyRentKrw === null ? null : listing.monthlyRentKrw + energyWon;

  const parkWalkMinutes = walkingMinutes(listing.parkDistanceM);
  const libraryWalkMinutes = walkingMinutes(listing.libraryDistanceM);
  const validMinutes = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 0 && n <= 1440;
  const commuteMinutes = validMinutes(outboundMinutes) && validMinutes(inboundMinutes) ? outboundMinutes + inboundMinutes : null;

  return {
    dong,
    electricKwh: energy?.electricKwh ?? null, gasMj: energy?.gasMj ?? null,
    energySampleN: dong?.metrics.energy.matched_building_n ?? 0,
    energyBaseWon, energyWon, rentEnergyWon, rentFeeWon: monthlyTotal(listing),
    heatSharePct: dong?.metrics.heat.value ?? null, coolingMonthlyWon,
    parkWalkMinutes, libraryWalkMinutes,
    monthlyCommuteMinutes: monthlyMinutes(commuteMinutes, settings.commuteDays, 1),
    monthlyParkMinutes: monthlyMinutes(parkWalkMinutes, settings.parkVisits, 2),
    monthlyLibraryMinutes: monthlyMinutes(libraryWalkMinutes, settings.libraryVisits, 2),
    parkRank: lookup(parkRanks, listing.parkDistanceM), libraryRank: lookup(libraryRanks, listing.libraryDistanceM),
    energyRank: lookup(energyRanks, energyBaseWon), coolingRank: lookup(coolingRanks, coolingMonthlyWon),
    heatRank: existingRank(dong?.metrics.heat.percentile), parkEnvironmentRank: existingRank(dong?.metrics.park.percentile),
  };
}

import snapshot from './snapshot/listings.json' with { type: 'json' };
import photoSnapshot from './snapshot/listing-photos.json' with { type: 'json' };
import { dongs, zoningShare } from './dong-data.ts';
import { adjustableEnvironment, adjustableEnvironmentKeys, defaultEnvironmentPreference, defaultZoningType, formatEnvironmentLimit, formatZoningShare, isAdjustableEnvironmentKey, zoningTypes,
  type AdjustableEnvironmentKey, type EnvironmentPreference, type EnvironmentRule, type EnvironmentRules, type ZoningType } from './preference-settings.ts';

// Do not infer room count from ambiguous phrases such as “투룸처럼” or descriptions
// mentioning both types. Flag only clear conflicts; the source category remains intact.
export function listingTypeLabel(type: string) {
  return type.replace(/\s*•\s*/gu, ' · ');
}
export function listingTypeConflict({ type, title }: Pick<Listing, 'type' | 'title'>) {
  const source = type.trim().match(/^(원룸|투룸)(?:$|\s|[·•])/u)?.[1];
  if (!source || title.includes(source)) return null;
  const other = source === '원룸' ? '투룸' : '원룸';
  const explicit = new RegExp(`(?:^|[^가-힣])${other}(?=$|[^가-힣]|입니다|이에요|형(?!태))`, 'u');
  return explicit.test(title) && !new RegExp(other + '(?:형|급|처럼|크기|같은|느낌|가능|으로|과|또는)', 'u').test(title) ? other : null;
}

export interface ListingPhoto {
  src: string;
  width: number;
  height: number;
  retrievedAt: string;
  sourcePageUrl: string;
}

export interface Listing {
  id: string;
  category: string;
  type: string;
  deal: string;
  rawPrice: string;
  legalDong: string;
  complex: string | null;
  title: string;
  rawDetails: string;
  floor: string;
  areaM2: number | null;
  areaKind: string;
  maintenanceFeeKrw: number | null;
  maintenanceIncluded: boolean | null;
  lat: number;
  lon: number;
  transactionMethod: string;
  sourceUrl: string;
  photoUrls: string[];
  photos: ListingPhoto[];
  availability: string;
  snapshotDate: string;
  adminDong: string | null;
  adminDongCode: string | null;
  district: string | null;
  sourceDistrict: string;
  coordinateDistrict: string | null;
  coordinateAccuracy: string;
  dongMatchStatus: string;
  parkDistanceM: number | null;
  libraryDistanceM: number | null;
  nearestLibrary: string | null;
  depositKrw: number | null;
  monthlyRentKrw: number | null;
  salePriceKrw: number | null;
}

const photoRecords: Record<string, {
  listingId: string; status: string; retrievedAt: string; sourcePageUrl: string;
  photos: { src: string; width: number; height: number }[];
}> = photoSnapshot.listings;
function isCatalogRental(l: Pick<Listing, 'deal' | 'category' | 'type'>) {
  return l.deal === '월세' && l.category !== '아파트' && !l.type.startsWith('아파트');
}
export const listings: Listing[] = snapshot.listings.filter(isCatalogRental).map(l => {
  const record = photoRecords[l.id];
  const photos = record?.status === 'collected' && record.listingId === l.id
    ? record.photos.map(p => ({ src: p.src, width: p.width, height: p.height,
      retrievedAt: record.retrievedAt, sourcePageUrl: record.sourcePageUrl }))
    : [];
  return { ...l, maintenanceFeeKrw: l.maintenanceFeeKrw || null, photoUrls: photos.map(p => p.src), photos };
});
export const listingMetadata = snapshot.metadata;
export const listingPhotoMetadata = photoSnapshot.metadata;
export const catalogPhotoCount = listings.filter(l => l.photos.length > 0).length;
export const dongByCode = new Map(dongs.map((d) => [d.climate_emd_code, d]));
export const legalDongs = [...new Set(listings.map((l) => l.legalDong))].sort((a, b) => a.localeCompare(b, 'ko'));
export function legalDongsFor(district: string) {
  return [...new Set(listings.filter(l => !district || l.district === district).map(l => l.legalDong))].sort((a, b) => a.localeCompare(b, 'ko'));
}
export const listingIds = new Set(listings.map((l) => l.id));
export const listingDistricts = ['분당구', '수정구', '중원구'] as const;

export function money(value: number | null): string {
  if (value === null) return '미제공';
  const wan = value / 10000;
  if (wan >= 10000) {
    const uk = Math.floor(wan / 10000);
    const rest = Math.round((wan % 10000) * 100) / 100;
    return `${uk}억${rest ? ` ${rest.toLocaleString('ko-KR')}` : ''}`;
  }
  return wan.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
}

export function moneyUnit(amount: number | null): string {
  return amount !== null && amount >= 100000000 && amount % 100000000 === 0 ? '' : '만원';
}

export function monthlyTotal(l: Listing): number | null {
  if (l.deal !== '월세' || l.monthlyRentKrw === null) return null;
  if (l.maintenanceIncluded === true) return l.monthlyRentKrw;
  return l.maintenanceFeeKrw === null || l.maintenanceFeeKrw <= 0 ? null : l.monthlyRentKrw + l.maintenanceFeeKrw;
}

export function budgetLimitKrw(capManwon: string): number | null {
  if (!capManwon) return null;
  const cap = Number(capManwon);
  const nearestWon = Math.round(cap * 10000);
  if (!Number.isFinite(nearestWon)) return null;
  // A price in whole won can meet a fractional-won cap only up to its floor.
  return nearestWon / 10000 > cap ? nearestWon - 1 : nearestWon;
}

export function remainingBudget(amountKrw: number | null, capManwon: string): number | null {
  const limit = budgetLimitKrw(capManwon);
  return limit === null || amountKrw === null || amountKrw < 0 ? null : limit - amountKrw;
}

export function maintenanceLabel(l: Listing) {
  if (l.maintenanceIncluded === true) return '월세 포함';
  return l.maintenanceFeeKrw && l.maintenanceFeeKrw > 0 ? `${money(l.maintenanceFeeKrw)}만원` : '미정';
}

export function distanceLabel(value: number | null): string {
  return value === null ? '미계산' : value >= 1000 ? `${(value / 1000).toFixed(1)}km` : `${value.toLocaleString('ko-KR')}m`;
}

export function advertisedParking(listing: Listing): string {
  return listing.title.includes('주차') ? `“${listing.title}”` : '광고에 표기 없음';
}

export const listingCategories = ['전체', '원룸·투룸', '오피스텔', '주택·빌라'] as const;
export type Category = typeof listingCategories[number];
export const listingSorts = ['default', 'price', 'monthly', 'area', 'park'] as const;
export type Sort = typeof listingSorts[number];
export const environmentCriteria = [
  { key: 'parkNearby', title: adjustableEnvironment.parkNearby.title, choice: formatEnvironmentLimit('parkNearby'), basis: adjustableEnvironment.parkNearby.basis },
  { key: 'mildHeat', title: adjustableEnvironment.mildHeat.title, choice: formatEnvironmentLimit('mildHeat'), basis: adjustableEnvironment.mildHeat.basis },
  { key: 'libraryNearby', title: adjustableEnvironment.libraryNearby.title, choice: formatEnvironmentLimit('libraryNearby'), basis: adjustableEnvironment.libraryNearby.basis },
  { key: 'lowEnergy', title: adjustableEnvironment.lowEnergy.title, choice: formatEnvironmentLimit('lowEnergy'), basis: adjustableEnvironment.lowEnergy.basis },
  { key: 'neighborhoodZoning', title: adjustableEnvironment.neighborhoodZoning.title, choice: formatEnvironmentLimit('neighborhoodZoning'), basis: adjustableEnvironment.neighborhoodZoning.basis },
  { key: 'avoidNightlifeRecord', title: '동네 유흥주점 기록', choice: '유흥주점 카드 자료 행 없음', basis: '동네 업종 자료 기준. 실제 업소 유무는 미확인이에요.' },
] as const;
export type EnvironmentKey = typeof environmentCriteria[number]['key'];
export type EnvironmentPriority = false | 'prefer' | true;
export interface DetailFilters extends Record<EnvironmentKey, EnvironmentPriority> {
  maxPrice: string;
  maxRent: string;
  maxMonthlyTotal: string;
  minArea: string;
  maxArea: string;
  workplaceRadiusKm: string;
  requireAllPreferences: boolean;
  environmentPreferences?: Partial<Record<AdjustableEnvironmentKey, EnvironmentPreference>>;
}
export const emptyDetailFilters: DetailFilters = {
  maxPrice: '', maxRent: '', maxMonthlyTotal: '', minArea: '', maxArea: '', workplaceRadiusKm: '',
  parkNearby: false, libraryNearby: false, lowEnergy: false, mildHeat: false, neighborhoodZoning: false, avoidNightlifeRecord: false,
  requireAllPreferences: false,
  environmentPreferences: undefined,
};
export interface Filters extends DetailFilters {
  query: string;
  district: string;
  legalDong: string;
  category: Category;
  savedOnly: boolean;
}

export const emptyFilters: Filters = {
  query: '', district: '', legalDong: '', category: '전체',
  ...emptyDetailFilters, savedOnly: false,
};

export function filtersWithRequiredPreferences<T extends DetailFilters>(filters: T): T {
  if (!filters.requireAllPreferences || !adjustableEnvironmentKeys.some(key => filters[key] === 'prefer')) return filters;
  const applied = { ...filters };
  for (const key of adjustableEnvironmentKeys) if (applied[key] === 'prefer') applied[key] = true;
  return applied;
}

export function selectedEnvironmentRules(filters: DetailFilters): EnvironmentRules {
  const rules: EnvironmentRules = {};
  for (const key of adjustableEnvironmentKeys) {
    if (filters[key]) {
      rules[key] = {
        ...environmentPreferenceFor(filters, key),
        required: filters[key] === true,
      };
    }
  }
  return rules;
}

export function applyEnvironmentRule(filters: DetailFilters, key: AdjustableEnvironmentKey, rule: EnvironmentRule | undefined): Partial<DetailFilters> {
  const preferences = { ...filters.environmentPreferences };
  if (rule) {
    const { required, ...preference } = rule;
    preferences[key] = preference;
  } else delete preferences[key];
  return {
    [key]: rule ? rule.required || 'prefer' : false,
    environmentPreferences: Object.keys(preferences).length ? preferences : undefined,
  };
}

export function environmentConditionLabel(filters: DetailFilters, key: EnvironmentKey, defaultLabel: string) {
  if (!isAdjustableEnvironmentKey(key)) return defaultLabel;
  const preference = filters.environmentPreferences?.[key];
  return preference ? formatEnvironmentLimit(key, preference) : defaultLabel;
}

/** A saved comparison can include homes selected before the current caps were applied. */
export function comparisonBudgetAlert(home: Listing, filters: DetailFilters) {
  const balances = [];
  if (filters.maxPrice) balances.push(remainingBudget(home.depositKrw, filters.maxPrice));
  if (filters.maxMonthlyTotal) balances.push(remainingBudget(monthlyTotal(home), filters.maxMonthlyTotal));
  if (balances.some(balance => balance !== null && balance < 0)) return '예산 초과';
  if (balances.includes(null)) return '예산 확인 필요';
  return null;
}

export function inCategory(l: Listing, category: Category): boolean {
  if (category === '전체') return true;
  if (category === '오피스텔') return l.type.startsWith('오피스텔');
  if (category === '주택·빌라') return l.category === '주택/빌라';
  return l.category === '원룸/투룸' && !l.type.startsWith('오피스텔');
}

type Coordinates = { lat: number; lon: number };
function validCoordinates({lat, lon}: Coordinates) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;
}

export function workplaceDistanceKm(listing: Listing, workplace: Coordinates): number | null {
  if (listing.dongMatchStatus !== 'matched' || !validCoordinates(listing) || !validCoordinates(workplace)) return null;
  const radians = Math.PI / 180;
  const halfLat = (workplace.lat - listing.lat) * radians / 2;
  const halfLon = (workplace.lon - listing.lon) * radians / 2;
  const chord = Math.sin(halfLat) ** 2 + Math.cos(listing.lat * radians) * Math.cos(workplace.lat * radians) * Math.sin(halfLon) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, chord)));
}

function atMost(value: number | null | undefined, ceiling: number) {
  return value != null && value >= 0 && value <= ceiling;
}

const nightlifeRecords: Record<string, string> = {
  NO_SOURCE_ROW: '원자료 행 없음',
  ZERO_MER_RECORD: '집계값 0',
  POSITIVE_MER_RECORD: '카드 기록 있음',
};

function environmentMetrics(listing: Listing) {
  return listing.dongMatchStatus === 'matched' && listing.adminDongCode
    ? dongByCode.get(listing.adminDongCode)?.metrics : undefined;
}

function environmentValue(listing: Listing, key: EnvironmentKey, zone: ZoningType = defaultZoningType): number | null {
  if (listing.dongMatchStatus !== 'matched') return null;
  if (key === 'parkNearby') return listing.parkDistanceM;
  if (key === 'libraryNearby') return listing.libraryDistanceM;
  const metrics = environmentMetrics(listing);
  if (key === 'lowEnergy') return metrics?.energy.value ?? null;
  if (key === 'mildHeat') return metrics?.heat.value ?? null;
  if (key === 'neighborhoodZoning') return zoningShare(metrics?.neighborhood, zone);
  const record = metrics?.neighborhood.entertainment_record_status;
  if (!record || !nightlifeRecords[record]) return null;
  return record === 'NO_SOURCE_ROW' ? 0 : 1;
}

function heatPercentile(listing: Listing) {
  const heat = environmentMetrics(listing)?.heat;
  const rank = heat?.percentile;
  if (!heat || !Number.isFinite(heat.value) || heat.value < 0 || heat.value > 100 || !rank) return null;
  return Number.isFinite(rank.top_pct) && rank.top_pct >= 0 && rank.top_pct <= 100 ? rank : null;
}

function environmentConditionValue(listing: Listing, key: EnvironmentKey, zone?: ZoningType) {
  return key === 'mildHeat' ? heatPercentile(listing)?.top_pct ?? null : environmentValue(listing, key, zone);
}

export function heatRangeLabel(listing: Listing) {
  const rank = heatPercentile(listing);
  return rank ? `성남 ${rank.reference_n}개 동 중 ${rank.tie_count > 1 ? '공동 ' : ''}${rank.better_count + 1}위` : null;
}

export function environmentPreferenceFor(filters: DetailFilters, key: AdjustableEnvironmentKey) {
  return filters.environmentPreferences?.[key] ?? defaultEnvironmentPreference(key);
}

export function matchesEnvironment(listing: Listing, key: EnvironmentKey, filters: DetailFilters = emptyDetailFilters) {
  return isAdjustableEnvironmentKey(key)
    ? preferenceConditionStatus(listing, key, environmentPreferenceFor(filters, key)) === '조건 충족'
    : environmentConditionValue(listing, key) === 0;
}

export function environmentPreferenceFit(listing: Listing, keys: readonly EnvironmentKey[], filters: DetailFilters) {
  let count = 0;
  let score = 0;
  for (const key of keys) {
    if (!matchesEnvironment(listing, key, filters)) continue;
    count += 1;
    score += (isAdjustableEnvironmentKey(key) ? filters.environmentPreferences?.[key]?.importance : undefined) ?? 1;
  }
  return { count, score };
}

export function environmentDisplayValue(listing: Listing, key: EnvironmentKey, zone?: ZoningType): string | number | null {
  if (key === 'avoidNightlifeRecord') {
    const record = environmentMetrics(listing)?.neighborhood.entertainment_record_status;
    return (record && nightlifeRecords[record]) || null;
  }
  const value = environmentValue(listing, key, zone);
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  if (key === 'mildHeat') return Math.round(value * 10) / 10;
  if (key === 'neighborhoodZoning') return Math.round(value * 100) / 100;
  if (key === 'lowEnergy') return Math.round(value);
  return value;
}

export function environmentValueLabel(listing: Listing, key: EnvironmentKey, zone: ZoningType = defaultZoningType) {
  if (key === 'neighborhoodZoning') return `${zoningTypes[zone].label} ${formatZoningShare(environmentValue(listing, key, zone))}`;
  const value = environmentDisplayValue(listing, key);
  if (value === null) return '자료 미확인';
  if (typeof value === 'string') return value;
  if (key === 'parkNearby' || key === 'libraryNearby') return `직선 ${value.toLocaleString('ko-KR')}m`;
  if (key === 'mildHeat') return `10등급 면적 ${value.toLocaleString('ko-KR')}%`;
  return `월 ${value.toLocaleString('ko-KR')}원 참고`;
}

export function preferenceConditionStatus(listing: Listing, key: AdjustableEnvironmentKey, { threshold, zone }: Pick<EnvironmentPreference, 'threshold' | 'zone'>) {
  const value = environmentConditionValue(listing, key, zone);
  if (value === null || !Number.isFinite(value) || value < 0) return '정보 없음';
  if (key === 'neighborhoodZoning') return value >= threshold ? '조건 충족' : '기준 미달';
  return value <= threshold ? '조건 충족' : '기준 초과';
}

export function hasEnvironmentPreferences(filters: DetailFilters) {
  const applied = filtersWithRequiredPreferences(filters);
  return environmentCriteria.some(({ key }) => applied[key] === 'prefer');
}

const serviceArea = ['경기도', '성남시'];
const placeNames = new Set([...serviceArea, ...legalDongs, ...dongs.map(dong => dong.district), ...dongs.map(dong => dong.dong)]);
const baseHomeType = (type: string) => type.split('•')[0].trim();
const homeTypes = new Set(listings.map(home => baseHomeType(home.type)));
const catalogTerms = [...placeNames, ...homeTypes, '월세'].sort((a, b) => b.length - a.length);

function splitCatalogNames(compact: string): string[] | null {
  const terms: string[] = [];
  for (let offset = 0; offset < compact.length;) {
    const term = catalogTerms.find(name => compact.startsWith(name, offset));
    if (!term) return null;
    terms.push(term);
    offset += term.length;
  }
  return terms;
}

function listingSearchTerms(query: string): string[] {
  const words = query.normalize('NFC').toLocaleLowerCase('ko').trim().split(/\s+/);
  // A pasted address can span several words or share a query with a complex name.
  return splitCatalogNames(words.join('')) ?? words.flatMap(word => splitCatalogNames(word) ?? [word]);
}

function matchesListingQuery(home: Listing, terms: string[]): boolean {
  const district = home.district ?? home.sourceDistrict;
  const adminDong = home.dongMatchStatus === 'matched' ? home.adminDong : null;
  const places = [...serviceArea, district, home.legalDong, adminDong];
  let textFields: string[] | undefined;
  return terms.every(term => {
    if (placeNames.has(term)) return places.includes(term);
    if (homeTypes.has(term)) return baseHomeType(home.type) === term;
    textFields ??= [...places, home.complex, home.title, home.type, home.category, home.deal]
      .map(field => (field ?? '').normalize('NFC').toLocaleLowerCase('ko').replace(/\s/g, ''));
    return textFields.some(field => field.includes(term));
  });
}

export function searchTargetsDifferentArea(query: string, areaCode: string): boolean {
  const places = listingSearchTerms(query).filter(term => placeNames.has(term));
  return places.length > 0 && !listings.some(home => home.adminDongCode === areaCode && matchesListingQuery(home, places));
}

export function filterListings(items: Listing[], filters: Filters, saved: readonly string[] = [], workplace?: Coordinates): Listing[] {
  const terms = listingSearchTerms(filters.query);
  const applied = filtersWithRequiredPreferences(filters);
  const required = environmentCriteria.filter(({ key }) => applied[key] === true);
  return items.filter((l) => {
    if (!isCatalogRental(l)) return false;
    if (filters.district && l.district !== filters.district) return false;
    if (filters.legalDong && l.legalDong !== filters.legalDong) return false;
    if (!inCategory(l, filters.category)) return false;
    if (filters.savedOnly && !saved.includes(l.id)) return false;
    if (terms.length && !matchesListingQuery(l, terms)) return false;
    if (filters.maxPrice && (remainingBudget(l.depositKrw, filters.maxPrice) ?? -1) < 0) return false;
    if (filters.maxRent && (l.monthlyRentKrw === null || l.monthlyRentKrw > Number(filters.maxRent) * 10000)) return false;
    if (filters.maxMonthlyTotal && (remainingBudget(monthlyTotal(l), filters.maxMonthlyTotal) ?? -1) < 0) return false;
    if (filters.minArea && (l.areaM2 === null || l.areaM2 < Number(filters.minArea))) return false;
    if (filters.maxArea && (l.areaM2 === null || l.areaM2 > Number(filters.maxArea))) return false;
    if (filters.workplaceRadiusKm && (!workplace || !atMost(workplaceDistanceKm(l, workplace), Number(filters.workplaceRadiusKm)))) return false;
    return required.every(({ key }) => matchesEnvironment(l, key, filters));
  });
}

export function sortListings(items: Listing[], sort: Sort, filters: DetailFilters = emptyDetailFilters): Listing[] {
  if (sort === 'default') {
    const applied = filtersWithRequiredPreferences(filters);
    const preferred = environmentCriteria.filter(({ key }) => applied[key] === 'prefer').map(({ key }) => key);
    if (preferred.length === 0) return items;
    if (preferred.length === 1) {
      const key = preferred[0];
      const zone = isAdjustableEnvironmentKey(key) ? environmentPreferenceFor(filters, key).zone : undefined;
      const direction = key === 'neighborhoodZoning' ? -1 : 1;
      const order = (home: Listing) => {
        const value = environmentConditionValue(home, key, zone);
        return value === null ? Infinity : direction * value;
      };
      return [...items].sort((a, b) => order(a) - order(b));
    }
    return items.map(listing => ({
      listing, score: environmentPreferenceFit(listing, preferred, filters).score,
    })).sort((a, b) => b.score - a.score).map(row => row.listing);
  }
  const value = (l: Listing) => {
    if (sort === 'area') return -(l.areaM2 ?? -Infinity);
    if (sort === 'park') return l.parkDistanceM ?? Infinity;
    if (sort === 'monthly') return monthlyTotal(l) ?? Infinity;
    return l.depositKrw ?? Infinity;
  };
  return [...items].sort((a, b) => value(a) - value(b));
}

export function readSaved(key: string, limit = listings.length): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value)
      ? [...new Set(value.filter((id): id is string => typeof id === 'string' && listingIds.has(id)))].slice(0, limit)
      : [];
  } catch { return []; }
}

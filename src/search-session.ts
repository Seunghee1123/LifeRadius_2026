import { dongByCode, emptyFilters, environmentCriteria, legalDongsFor, listingCategories, listingDistricts, listingSorts, listings, type Filters, type Sort } from './listings.ts';
import { discoveryBatchSize, type SelectedArea } from './discovery.ts';
import { adjustableEnvironmentKeys, environmentThresholdOptions, preferenceImportance, zoningKeys, type Importance } from './preference-settings.ts';

export type SearchPath = 'region' | 'destination';
export interface CommutePreference {
  importance: Importance;
  required: boolean;
}

export function commutePreferenceWithRequirement(preference: CommutePreference | undefined, requireAll: boolean) {
  return requireAll && preference && !preference.required ? { ...preference, required: true } : preference;
}
export interface SearchSession {
  filters: Filters;
  sort: Sort;
  path: SearchPath;
  minutes: string;
  commutePreference?: CommutePreference;
  regionArea?: SelectedArea;
  discovery?: {
    submitted: true;
    area?: SelectedArea;
    confirmedHomeIds: string[];
  };
}

export const commuteLimits = ['15', '20', '30', '40', '45', '60', '90'] as const;
export const quickCommuteLimits: readonly string[] = ['20', '30', '45', '60'];
const sessionKey = 'wonhomes:search-session:v1';
const numberFields = ['maxPrice', 'maxRent', 'maxMonthlyTotal', 'minArea', 'maxArea', 'workplaceRadiusKm'] as const;
const decimalInput = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readSelectedArea(value: unknown): SelectedArea | undefined {
  const code = record(value).code;
  const dong = typeof code === 'string' ? dongByCode.get(code) : undefined;
  return dong && { code: dong.climate_emd_code, name: dong.dong };
}

export function readSearchSession(): SearchSession {
  const filters = { ...emptyFilters };
  const defaults: SearchSession = { filters, sort: 'default', path: 'region', minutes: '' };
  try {
    const saved = record(JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null'));
    const fields = record(saved.filters);
    const path = saved.path === 'destination' ? 'destination' : 'region';
    if (typeof fields.query === 'string') filters.query = fields.query;
    filters.district = listingDistricts.find(district => district === fields.district) ?? '';
    filters.legalDong = legalDongsFor(filters.district).find(dong => dong === fields.legalDong) ?? '';
    filters.category = listingCategories.find(category => category === fields.category) ?? '전체';
    filters.savedOnly = fields.savedOnly === true;
    filters.requireAllPreferences = fields.requireAllPreferences === true;
    for (const key of numberFields) {
      const value = fields[key];
      if (typeof value === 'string' && decimalInput.test(value) && Number.isFinite(Number(value)) && Number(value) >= 0) {
        filters[key] = value;
      }
    }
    for (const { key } of environmentCriteria) {
      const value = fields[key];
      if (value === 'prefer' || value === true) filters[key] = value;
    }
    const preferences = record(fields.environmentPreferences);
    const previousDistances = record(fields.distancePreferences);
    for (const key of adjustableEnvironmentKeys) {
      if (!filters[key]) continue;
      const rule = record(preferences[key] ?? previousDistances[key]);
      const zone = zoningKeys.find(type => type === rule.zone);
      if (key === 'neighborhoodZoning' && !zone) continue;
      const threshold = environmentThresholdOptions(key, zone).find(limit => limit === (rule.threshold ?? rule.maximum ?? rule.maximumM));
      const importance = preferenceImportance.find(option => option.value === rule.importance)?.value;
      if (threshold !== undefined && importance) {
        filters.environmentPreferences ??= {};
        filters.environmentPreferences[key] = key === 'neighborhoodZoning' ? { threshold, importance, zone } : { threshold, importance };
      }
    }
    const sort = listingSorts.find(option => option === saved.sort) ?? 'default';
    const minutes = commuteLimits.find(limit => limit === saved.minutes) ?? '';
    const search: SearchSession = { filters, sort, path, minutes };
    const preference = record(saved.commutePreference);
    const importance = preferenceImportance.find(option => option.value === preference.importance)?.value;
    if (minutes && importance && typeof preference.required === 'boolean') {
      search.commutePreference = { importance, required: preference.required };
    }
    const discovery = record(saved.discovery);
    if (path === 'region') {
      const area = readSelectedArea(saved.regionArea);
      if (area) search.regionArea = area;
    } else if (discovery.submitted === true) {
      const area = readSelectedArea(discovery.area);
      const confirmedHomeIds: string[] = [];
      if (area && minutes && Array.isArray(discovery.confirmedHomeIds)) {
        const homesInArea = new Set(listings.filter(home => home.adminDongCode === area.code && home.dongMatchStatus === 'matched').map(home => home.id));
        for (const id of discovery.confirmedHomeIds) {
          if (typeof id === 'string' && homesInArea.delete(id)) confirmedHomeIds.push(id);
          if (confirmedHomeIds.length === discoveryBatchSize) break;
        }
      }
      search.discovery = { submitted: true, area, confirmedHomeIds };
    }
    return search;
  } catch {
    return defaults;
  }
}

export function clearSearchSession() {
  try { sessionStorage.removeItem(sessionKey); } catch {
    // The in-memory controls still reset when storage is unavailable.
  }
}

export function saveSearchSession(search: SearchSession) {
  try {
    const environmentPreferences = Object.fromEntries(adjustableEnvironmentKeys.flatMap(key => {
      const preference = search.filters.environmentPreferences?.[key];
      if (!preference) return [];
      // Keep the earlier shape for the four upper-limit criteria when an older release opens this tab.
      const stored = key === 'neighborhoodZoning' ? preference : { maximum: preference.threshold, importance: preference.importance };
      return [[key, stored]];
    }));
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...search, filters: { ...search.filters, environmentPreferences } }));
  } catch {
    // Search controls remain usable when the browser denies session storage.
  }
}

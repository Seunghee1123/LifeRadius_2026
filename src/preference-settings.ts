export const preferenceImportance = [
  { value: 1, label: '참고할게요' },
  { value: 2, label: '중요해요' },
  { value: 3, label: '가장 중요해요' },
] as const;

export type Importance = typeof preferenceImportance[number]['value'];

import { walkingMetersPerMinute, walkingLabel } from './walking.ts';

export const quickWalkingLimits = [5, 10, 15].map(minutes => minutes * walkingMetersPerMinute);
const distanceLimits = [...new Set([50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 225, 525, 1875, 2250, ...quickWalkingLimits])].sort((a,b)=>a-b);

export const quickEnergyLimits: readonly number[] = [30000, 35000, 40000];
export const quickHeatLimits: readonly number[] = [25, 50, 75];
export const energyBasis = '단독주택의 전기·가스 사용량을 33㎡로 환산한 행정동별 월 비용 중앙값이에요.';
export const heatTitle = '동네 더위';
export const heatBasis = '열환경 등급을 매긴 면적 중 가장 더운 10등급의 비율이 낮은 순으로 성남시 50개 행정동을 비교해요.';
export const heatScope = '더위를 평가한 연도는 자료에서 확인되지 않아요. 집 안의 온도와 통풍은 방문해서 확인해 주세요.';
export const zoningTitle = '주변 상권';
export const zoningBasis = '행정동 전체 면적에서 선택한 용도지역이 차지하는 비율이에요.';
export const zoningScope = '용도지역은 법적으로 정한 토지의 쓰임이에요. 업종과 가맹점 기록은 동네 상세에서 따로 볼 수 있어요.';

export const zoningTypes = {
  residential: { label: '주거지역', options: [10, 25, 40, 50, 60, 70, 80, 90], defaultThreshold: 50 },
  commercial: { label: '상업지역', options: [1, 3, 5, 10, 15, 20, 25, 30, 50, 60, 70], defaultThreshold: 5 },
};
export type ZoningType = keyof typeof zoningTypes;
export const zoningKeys = ['residential', 'commercial'] as const;
export const defaultZoningType = 'residential';

export const adjustableEnvironment = {
  parkNearby: {
    title: '공원', cardLabel: '공원', limitName: '공원 직선', rangeUnit: 'm 이내',
    label: '공원까지 원하는 거리', requiredLabel: '공원 거리를 필수로 적용',
    options: distanceLimits, defaultThreshold: 500, basis: '가장 가까운 공원 경계까지의 직선거리예요.',
  },
  libraryNearby: {
    title: '문화·여가', cardLabel: '문화·여가', limitName: '작은도서관 직선', rangeUnit: 'm 이내',
    label: '작은도서관까지 원하는 거리', requiredLabel: '작은도서관 거리를 필수로 적용',
    options: distanceLimits, defaultThreshold: 750, basis: '가장 가까운 공립 작은도서관까지의 직선거리예요.',
  },
  lowEnergy: {
    title: '에너지', cardLabel: '에너지', limitName: '월 에너지 비용 참고값', rangeUnit: '원 이하',
    label: '월 에너지 비용 참고값 상한', requiredLabel: '에너지 비용 상한을 필수로 적용',
    options: [25000, 30000, 35000, 40000, 45000, 50000, 55000, 60000, 65000],
    defaultThreshold: 35000, basis: energyBasis,
  },
  mildHeat: {
    title: heatTitle, cardLabel: heatTitle, limitName: '덜 더운 편 상위', rangeUnit: '% 이내',
    label: '동네 더위 비교 범위', requiredLabel: '동네 더위 범위를 필수로 적용',
    // The former area limit of 10% includes 30 of the 50 neighborhoods in this dataset.
    options: [10, 25, 50, 60, 75, 90, 100], defaultThreshold: 60, basis: heatBasis,
  },
  neighborhoodZoning: {
    title: zoningTitle, cardLabel: zoningTitle, limitName: '용도지역 지정 면적', rangeUnit: '% 이상',
    label: '용도지역 면적 비율 하한', requiredLabel: '용도지역 비율을 필수로 적용',
    options: zoningTypes.residential.options, defaultThreshold: zoningTypes.residential.defaultThreshold, basis: zoningBasis,
  },
};

export type AdjustableEnvironmentKey = keyof typeof adjustableEnvironment;
export const adjustableEnvironmentKeys = ['parkNearby', 'libraryNearby', 'lowEnergy', 'mildHeat', 'neighborhoodZoning'] as const;

export function isAdjustableEnvironmentKey(key: string): key is AdjustableEnvironmentKey {
  return adjustableEnvironmentKeys.some(option => option === key);
}

export function defaultEnvironmentPreference(key: AdjustableEnvironmentKey, importance: Importance = 1): EnvironmentPreference {
  const threshold = adjustableEnvironment[key].defaultThreshold;
  return key === 'neighborhoodZoning' ? { threshold, importance, zone: defaultZoningType } : { threshold, importance };
}

export function environmentThresholdOptions(key: AdjustableEnvironmentKey, zone: ZoningType = defaultZoningType) {
  return key === 'neighborhoodZoning' ? zoningTypes[zone].options : adjustableEnvironment[key].options;
}

export function formatEnvironmentLimit(key: AdjustableEnvironmentKey, preference = defaultEnvironmentPreference(key)) {
  if (key === 'parkNearby' || key === 'libraryNearby') {
    const target = key === 'parkNearby' ? '공원' : '문화·여가';
    return `${target} 도보 ${walkingLabel(preference.threshold)} 이내${preference.threshold % walkingMetersPerMinute ? ` (직선 ${preference.threshold.toLocaleString('ko-KR')}m)` : ''}`;
  }
  if (key === 'mildHeat') return `동네 더위 · 덜 더운 편 상위 ${preference.threshold}%`;
  const { limitName, rangeUnit } = adjustableEnvironment[key];
  const name = key === 'neighborhoodZoning' ? `${zoningTypes[preference.zone ?? defaultZoningType].label} 지정 면적` : limitName;
  return `${name} ${preference.threshold.toLocaleString('ko-KR')}${rangeUnit}`;
}

export function formatZoningShare(value: number | null) {
  if (value === null) return '정보 없음';
  if (value > 0 && value < 0.05) return '0.1% 미만';
  return `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}%`;
}

export interface EnvironmentPreference {
  threshold: number;
  importance: Importance;
  zone?: ZoningType;
}

export interface EnvironmentRule extends EnvironmentPreference {
  required: boolean;
}

export type EnvironmentRules = Partial<Record<AdjustableEnvironmentKey, EnvironmentRule>>;

import { BookOpen, Building2, ThermometerSun, TrainFront, Trees, Zap } from 'lucide-react';
import { zoningShare, type Dong } from './dong-data';
import { listings, workplaceDistanceKm, type Listing } from './listings';
import { formatZoningShare, heatTitle, zoningTitle } from './preference-settings';
import type { Workplace } from './workplace';

export const mapMetrics = {
  commute: { name: '출퇴근', icon: TrainFront },
  park: { name: '공원', icon: Trees },
  culture: { name: '문화·여가', icon: BookOpen },
  energy: { name: '에너지', icon: Zap },
  heat: { name: heatTitle, icon: ThermometerSun },
  neighborhood: { name: zoningTitle, icon: Building2 },
} as const;
export type MapMetric = keyof typeof mapMetrics;
export type CharacterLayer = 'residential' | 'commercial' | 'entertainment';
export type DongLayer = Exclude<MapMetric, 'neighborhood'> | CharacterLayer;
export type DongCommute = { homes: Listing[]; medianKm: number };
export function summarizeCommutes(workplace: Workplace) {
  const groups = new Map<string, { home: Listing; km: number }[]>();
  for (const home of listings) {
    if (!home.adminDongCode) continue;
    const km = workplaceDistanceKm(home, workplace);
    if (km === null) continue;
    const group = groups.get(home.adminDongCode) ?? [];
    group.push({ home, km });
    groups.set(home.adminDongCode, group);
  }
  const result = new Map<string, DongCommute>();
  for (const [id, group] of groups) {
    group.sort((a,b) => a.km - b.km);
    const mid = Math.floor(group.length / 2);
    const medianKm = (group[Math.floor((group.length - 1) / 2)].km + group[mid].km) / 2;
    result.set(id, { homes: group.map(row => row.home), medianKm });
  }
  return result;
}

interface Scale {
  label: string;
  unit: string;
  date: string;
  limits: number[];
  colors: string[];
  bins: string[];
  missing?: string;
}
export const missingColor = '#D7DCD7';
export const scales: Record<DongLayer, Scale> = {
  commute: {
    label: '직장까지 매물별 직선거리 중앙값', unit: 'km', date: '매물별 직선거리',
    limits: [2,5,10], colors: ['#bad7cb','#89b5ae','#638b98','#465f81'],
    bins: ['2 미만','2–5','5–10','10 이상'], missing: '해당 매물 없음',
  },
  park: {
    label: '공원환경 종합점수', unit: '점', date: '행정동 비교',
    limits: [15,30,45,60], colors: ['#E6EBCA','#C5DBAA','#9BC79D','#61A386','#287665'],
    bins: ['15 미만','15–30','30–45','45–60','60 이상'],
  },
  culture: {
    label: '동 안의 확인된 공립 작은도서관', unit: '곳', date: '확인 목록 기준',
    limits: [1,2], colors: ['#f0e8df','#cea57e','#966545'], bins: ['0곳','1곳','2곳 이상'],
  },
  energy: {
    label: '33㎡ 전기·가스 추정 비용 중앙값', unit: '원/월', date: '행정동 비교',
    limits: [28000,32000,36000,40000], colors: ['#DFEAF3','#C0D8E8','#94BBCF','#679AAF','#3C7189'],
    bins: ['2.8만 미만','2.8–3.2만','3.2–3.6만','3.6–4만','4만 이상'], missing: '자료 없음',
  },
  heat: {
    label: '분류면적 중 열환경 10등급 비중', unit: '%', date: '평가연도 미확인',
    limits: [5,15,30,50], colors: ['#FBEACC','#F8D498','#EEAE70','#D98257','#AC5541'],
    bins: ['5 미만','5–15','15–30','30–50','50 이상'],
  },
  residential: {
    label: '주거지역 지정 면적 비율', unit: '%', date: '행정동 전체 면적 기준',
    limits: [10,30,60,85], colors: ['#efebd5','#d2d7b5','#a5bd97','#7e9e74','#526f50'],
    bins: ['10 미만','10–30','30–60','60–85','85 이상'], missing: '정보 없음',
  },
  commercial: {
    label: '상업지역 지정 면적 비율', unit: '%', date: '행정동 전체 면적 기준',
    limits: [1,5,15,30], colors: ['#f2e2de','#e6c0ad','#cf9c8a','#af776a','#86594f'],
    bins: ['1 미만','1–5','5–15','15–30','30 이상'], missing: '정보 없음',
  },
  entertainment: {
    label: '카드 중분류 유흥주점(Q08) 기록', unit: '', date: '행정동 업종 자료',
    limits: [1], colors: ['#c8d2d0','#967b72'], bins: ['집계값 0','기록 있음'], missing: '원자료 행 없음',
  },
};

export function layerValue(dong: Dong, layer: DongLayer, commute?: DongCommute): number | null {
  const m = dong.metrics;
  switch (layer) {
    case 'commute': return commute?.medianKm ?? null;
    case 'culture': return m.culture.verified_small_library_n;
    case 'residential':
    case 'commercial': return zoningShare(m.neighborhood, layer);
    case 'entertainment': {
      const status = m.neighborhood.entertainment_record_status;
      if (status === 'POSITIVE_MER_RECORD') return 1;
      if (status === 'ZERO_MER_RECORD') return 0;
      return null;
    }
    default: return m[layer].value;
  }
}

export function layerDistribution(values: readonly (number | null)[], layer: DongLayer) {
  const { limits, bins, colors, missing } = scales[layer];
  const shown = bins.map((label, i) => ({ label, color: colors[i], count: 0 }));
  let unknown = 0;
  for (const value of values) {
    if (value === null) { unknown++; continue; }
    const index = limits.findIndex(limit => value < limit);
    shown[index === -1 ? shown.length - 1 : index].count++;
  }
  if (unknown) shown.push({ label: missing ?? '자료 없음', color: missingColor, count: unknown });
  return shown;
}

export function layerColor(value: number | null, layer: DongLayer) {
  if (value === null) return missingColor;
  const { limits, colors } = scales[layer];
  const index = limits.findIndex(limit => value < limit);
  return colors[index < 0 ? colors.length - 1 : index];
}

export function layerLabel(value: number | null, layer: DongLayer) {
  const scale = scales[layer];
  if (layer === 'residential' || layer === 'commercial') return formatZoningShare(value);
  if (value === null) return scale.missing ?? '자료 없음';
  if (layer === 'entertainment') return scale.bins[value];
  if (scale.unit === '%') return percent(value);
  return value.toLocaleString('ko-KR', { maximumFractionDigits: layer === 'energy' ? 0 : 1 }) + scale.unit;
}

export function percent(value: number) {
  if (value > 0 && value < 0.05) return '0.1% 미만';
  if (value < 100 && value >= 99.95) return '99.9% 초과';
  return value.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '%';
}

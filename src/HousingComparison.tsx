import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { defaultComparisonSettings, housingComparison, type ComparisonSettings } from './housing-comparison';
import type { Listing } from './listings';
import { entertainmentLabel, percent } from './DongDetails';
import { zoningShare } from './dong-data';
import { formatZoningShare, zoningTitle } from './preference-settings';
import { fitnessFor } from './surroundings';
import { routeLabel, routeMinutes, type CommutePair, type CommuteTimes } from './CommuteSection';
import type { CommuteRoutes } from './useCommutes';
import type { Workplace } from './workplace';
import { walkingLabel } from './walking';
import './comparison-view.css';

export interface HousingComparisonProps {
  entries: Listing[];
  preferences: ComparisonSettings;
  onPreferencesChange: (next: ComparisonSettings) => void;
  routes: CommuteRoutes;
  times: CommuteTimes;
  workplace: Workplace;
  onSettings: () => void;
  retry: () => void;
  retryBlocked: boolean;
}

const tabs = [
  { id: 'raw', label: '생활 지표' },
  { id: 'monthly', label: '월 생활' },
  { id: 'region', label: '지역 비교' },
] as const;
type Tab = typeof tabs[number]['id'];
type Summary = ReturnType<typeof housingComparison>;
type Home = { listing: Listing; metrics: Summary; route?: CommutePair; times: CommuteTimes };
type Cell = { value: string | null; note?: string };
type Group = { title: string; rows: Row[] };
type Row = { label: string; read: (home: Home) => Cell; emphasis?: boolean };

const quantity = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const measure = (n: number | null | undefined, unit: string, note?: string): Cell =>
  ({ value: n == null ? null : `${quantity.format(n)}${unit}`, note });
const won = (n: number | null, note?: string): Cell =>
  ({ value: n === null ? null : `${whole.format(n)}원`, note });
const dongName = (l: Listing) => l.adminDong ?? l.legalDong;
const houseName = (l: Listing) => l.complex || l.title || `${l.legalDong} ${l.type}`;

function energyNote(h: Home) {
  const dong = h.metrics.dong;
  if (dong?.metrics.energy.status.startsWith('NO_ELIGIBLE_BUILDINGS')) return '비교 대상 건물 자료 없음';
  return h.metrics.energySampleN ? `${dongName(h.listing)} ${whole.format(h.metrics.energySampleN)}채 · 33㎡ 중앙값` : '해당 동의 건물 사용량 미확인';
}

function walkCell(meters: number | null, place?: string | null): Cell {
  const distance = meters === null ? null : `직선 ${whole.format(meters)}m`;
  return { value: meters === null ? null : `도보 ${walkingLabel(meters)}`, note: [place, distance].filter(Boolean).join(' · ') };
}

function timeCell(minutes: number | null, note: string): Cell {
  if (minutes === null) return { value: null, note };
  const hours = Math.floor(minutes / 60);
  const parts = [hours && `${hours}시간`, minutes % 60 && `${minutes % 60}분`].filter(Boolean);
  return { value: parts.join(' ') || '0분', note };
}

function monthlyCommuteCell(home: Home, days: number): Cell {
  if (home.metrics.monthlyCommuteMinutes !== null)
    return timeCell(home.metrics.monthlyCommuteMinutes, `출근 + 퇴근 · 월 ${days}일`);
  if (home.listing.dongMatchStatus !== 'matched') return { value: '매물 위치 미제공' };
  const missing = [home.route?.outbound, home.route?.inbound].find(r => r?.status === 'error' || r?.status === 'unavailable');
  return { value: routeLabel(missing), note: '출근·퇴근 양방향 경로 기준' };
}

function rankCell(rank: Summary['parkRank'], unit: string, basis: string): Cell {
  if (!rank) return { value: null, note: '비교할 원자료 없음' };
  if (rank.position !== undefined) return { value: `${rank.tied ? '공동 ' : ''}${rank.position}위`, note: `성남 ${rank.referenceN}${unit} 중 · ${basis}` };
  let value = '중간';
  if (rank.topPct < 50) value = `상위 ${quantity.format(rank.topPct)}%`;
  if (rank.topPct > 50) value = `하위 ${quantity.format(100 - rank.topPct)}%`;
  return { value, note: `${whole.format(rank.referenceN)}${unit} 중 · ${basis}` };
}

const commuteRows: Row[] = (['outbound','inbound'] as const).map(direction => ({
  label: direction === 'outbound' ? '집에서 목적지까지' : '목적지에서 집까지',
  read: h => {
    if (h.listing.dongMatchStatus !== 'matched') return { value: '위치 미제공' };
    const route = h.route?.[direction];
    const transfer = route?.status === 'ready' ? (route.transfers ? ` · 환승 ${route.transfers}회` : ' · 환승 없음') : '';
    return { value: routeLabel(route), note: `${h.times[direction]} 출발${transfer}` };
  },
}));

const parkWalk: Row = { label: '가까운 공원', read: h => walkCell(h.listing.parkDistanceM, '공원 경계까지') };
const libraryWalk: Row = { label: '가까운 도서관', read: h => walkCell(h.listing.libraryDistanceM, h.listing.nearestLibrary) };
const energyBase: Row = { label: '33㎡ 에너지 비용', read: h => won(h.metrics.energyBaseWon, energyNote(h)) };
const heatShare: Row = { label: '동네 더위 · 10등급 면적 비율', read: h => ({
  value: h.metrics.heatSharePct === null ? null : percent(h.metrics.heatSharePct),
  note: `${dongName(h.listing)} 실외 열환경 · 등급이 매겨진 면적 중 비율`,
}) };
const neighborhoodRows: Row[] = [
  { label: '용도지역 지정', read: h => {
    const n = h.metrics.dong?.metrics.neighborhood;
    return { value: n ? `주거지역 ${formatZoningShare(zoningShare(n, 'residential'))} · 상업지역 ${formatZoningShare(zoningShare(n, 'commercial'))}` : null,
      note: `${dongName(h.listing)} 전체 면적 기준` };
  } },
  { label: '유흥업종 기록', read: h => ({
    value: h.metrics.dong ? entertainmentLabel(h.metrics.dong) : null,
    note: '행정동 업종 집계 · 유흥주점',
  }) },
];

function comparisonGroups(tab: Tab, settings: ComparisonSettings): Group[] {
  const monthly = tab === 'monthly';
  const regional = tab === 'region';
  const commute: Row[] = monthly ? [
    { label: '월 출퇴근 시간', read: h => monthlyCommuteCell(h, settings.commuteDays) },
  ] : commuteRows;
  const parks: Row[] = regional ? [
    { label: '공원 접근', read: h => rankCell(h.metrics.parkRank, '개 비아파트 월세 매물', '공원 경계가 가까운 순') },
    { label: '공원환경 점수', read: h => rankCell(h.metrics.parkEnvironmentRank, '개 행정동', '공원환경 점수가 높은 순') },
  ] : monthly ? [
    { label: '월 공원 이동 시간', read: h => timeCell(h.metrics.monthlyParkMinutes, `도보 왕복 · 월 ${settings.parkVisits}회`) },
  ] : [
    parkWalk,
    { label: '공원환경 점수', read: h => measure(h.metrics.dong?.metrics.park.value, '점', `${dongName(h.listing)} · 100점 만점`) },
    { label: '공원·조성녹지 면적', read: h => ({ value: h.metrics.dong ? percent(h.metrics.dong.metrics.park.mapped_created_green_pct) : null, note: '행정동 전체 면적 중 비율' }) },
  ];
  const culture: Row[] = regional ? [
    { label: '작은도서관 접근', read: h => rankCell(h.metrics.libraryRank, '개 비아파트 월세 매물', '공립 작은도서관이 가까운 순') },
  ] : monthly ? [
    { label: '월 도서관 이동 시간', read: h => timeCell(h.metrics.monthlyLibraryMinutes, `도보 왕복 · 월 ${settings.libraryVisits}회`) },
  ] : [
    libraryWalk,
    { label: '동 안의 공립 작은도서관', read: h => measure(h.metrics.dong?.metrics.culture.verified_small_library_n, '곳', `${dongName(h.listing)} · 성남시 위치 확인 목록 기준`) },
    { label: '등록 체력단련장', read: h => measure(fitnessFor(h.listing).length, '곳', `${h.listing.legalDong} 법정동 등록 자료`) },
  ];
  const energy: Row[] = regional ? [
    { label: '에너지 비용', read: h => rankCell(h.metrics.energyRank, '개 행정동', '33㎡ 기준 비용이 낮은 순') },
  ] : monthly ? [
    { label: '월세 + 관리비', read: h => h.metrics.rentFeeWon === null
      ? { value: h.listing.maintenanceFeeKrw === null && h.listing.maintenanceIncluded !== true ? '관리비 미정' : null }
      : won(h.metrics.rentFeeWon, h.listing.maintenanceIncluded === true ? '원문에 월세 포함으로 표기' : '매물 원문 기준') },
    { label: '에너지 추정액', read: h => won(h.metrics.energyWon, h.metrics.energyBaseWon === null ? energyNote(h) : `33㎡ 기준 ${whole.format(h.metrics.energyBaseWon)}원 × ${settings.energyPct}%`) },
    { label: '월세 + 에너지 추정액', emphasis: true, read: h => won(h.metrics.rentEnergyWon, '별도 관리비 제외') },
  ] : [
    energyBase,
  ];
  const heat: Row[] = regional ? [
    { label: '동네 더위 · 10등급 면적 비율', read: h => rankCell(h.metrics.heatRank, '개 행정동', '10등급 면적 비율이 낮은 순') },
    { label: '열완화 환경 편익', read: h => rankCell(h.metrics.coolingRank, '개 행정동', '토지 100㎡당 환경 편익이 높은 순') },
  ] : [heatShare];
  return [
    { title: '출퇴근', rows: commute }, { title: '공원', rows: parks },
    { title: '문화·여가', rows: culture }, { title: '에너지', rows: energy },
    { title: '동네 더위', rows: heat }, { title: zoningTitle, rows: neighborhoodRows },
  ];
}

const sliders: { key: keyof ComparisonSettings; label: string; unit: string; min: number; max: number; step: number }[] = [
  { key: 'energyPct', label: '에너지 사용 비중', unit: '%', min: 50, max: 150, step: 5 },
  { key: 'commuteDays', label: '한 달 출근', unit: '일', min: 0, max: 25, step: 1 },
  { key: 'parkVisits', label: '한 달 공원 방문', unit: '회', min: 0, max: 20, step: 1 },
  { key: 'libraryVisits', label: '한 달 도서관 방문', unit: '회', min: 0, max: 15, step: 1 },
];

function MetricValue({ cell }: { cell: Cell }) {
  return <><strong className={cell.value === null ? 'hc-missing' : undefined}>{cell.value ?? '산출 자료 없음'}</strong>{cell.note && <small>{cell.note}</small>}</>;
}

function MetricRows({ groups, homes, label }: { groups: Group[]; homes: Home[]; label: string }) {
  if (homes.length === 1) return <div className="hc-groups">{groups.map(group =>
    <section key={group.title} aria-label={group.title}><h4 className="hc-group-title">{group.title}</h4>
      <dl className="hc-facts">{group.rows.map(row =>
        <div key={row.label} className={row.emphasis ? 'hc-emphasis' : undefined}>
          <dt>{row.label}</dt><dd><MetricValue cell={row.read(homes[0])}/></dd>
        </div>)}</dl>
    </section>)}</div>;
  return <div className="hc-table-scroll" role="region" aria-label={`${label} 매물 비교표`} tabIndex={0}>
    <table className="hc-table"><caption className="hc-sr">{label} · 선택한 매물별 수치</caption><thead><tr>
      <th scope="col">비교 항목</th>
      {homes.map(({ listing }) => <th key={listing.id} scope="col"><small>{listing.legalDong} · {listing.type}</small><span>{houseName(listing)}</span></th>)}
    </tr></thead>{groups.map(group =>
      <tbody key={group.title}>
        <tr className="hc-group-band"><th colSpan={homes.length + 1} scope="rowgroup"><span>{group.title}</span></th></tr>
        {group.rows.map(row => <tr key={row.label} className={row.emphasis ? 'hc-emphasis' : undefined}>
          <th scope="row">{row.label}</th>{homes.map(h => <td key={h.listing.id}><MetricValue cell={row.read(h)}/></td>)}
        </tr>)}
      </tbody>)}</table>
  </div>;
}

function Assumptions({ preferences, onPreferencesChange }: HousingComparisonProps) {
  return <details className="hc-settings">
    <summary>생활패턴 설정<ChevronDown size={15} aria-hidden="true"/></summary>
    <div className="hc-settings-body">
      {sliders.map(({ key, label, unit, min, max, step }) => <label className="hc-slider" key={key}>
        <span>{label}<b>{preferences[key]}{unit}</b></span>
        <input type="range" min={min} max={max} step={step} value={preferences[key]} aria-label={label} aria-valuetext={`${preferences[key]}${unit}`}
          onChange={event => onPreferencesChange({ ...preferences, [key]: Number(event.currentTarget.value) })}/>
      </label>)}
      <button type="button" className="hc-reset" onClick={() => onPreferencesChange({ ...defaultComparisonSettings })}>생활패턴 기본값 복원</button>
    </div>
  </details>;
}

function EnergyUsage({ homes }: { homes: Home[] }) {
  return <details className="hc-sources"><summary>에너지 원자료 자세히<ChevronDown size={14} aria-hidden="true"/></summary>
    <ul>{homes.map(({listing,metrics}) => <li key={listing.id}><strong className="hc-energy-house">{houseName(listing)}</strong><span>전기 {metrics.electricKwh === null ? '미확인' : quantity.format(metrics.electricKwh)+'kWh'} · 도시가스 {metrics.gasMj === null ? '미확인' : quantity.format(metrics.gasMj)+'MJ'}</span></li>)}</ul>
    <p>출처: 33㎡ 기준 배분량</p>
  </details>;
}

function Sources({ tab }: { tab: Tab }) {
  return <details className="hc-sources"><summary>자료와 계산 기준<ChevronDown size={14} aria-hidden="true"/></summary>
    <div>
      <p>출발 시각별 경로를 표시합니다. 공원과 작은도서관 도보 시간은 가장 가까운 곳까지의 직선거리를 분속 75m로 환산합니다.</p>
      {tab === 'monthly' && <p>월 출퇴근 시간은 출근·퇴근 시간의 합에 출근 일수를 곱합니다. 공원과 도서관은 표시된 편도 도보 시간에 왕복 2회와 월 방문 횟수를 곱합니다.</p>}
      <p>전기·가스는 단독주택 사용량을 33㎡로 배분한 행정동 중앙값입니다. 월 에너지 추정액에는 생활패턴에서 설정한 사용 비중을 적용합니다.</p>
      <p>열환경은 1~10등급으로 분류된 면적 중 10등급의 비율입니다. 주거·상업지역은 행정동 전체 면적 중 지정 면적의 비율입니다. 업종 기록의 범위와 현재 영업 여부는 자료마다 달라요.</p>
      {tab === 'region' && <p>에너지·열환경·공원환경은 지표별 자료가 있는 행정동을 대상으로 비교합니다. 시설 접근은 표시 대상인 비아파트 월세 중 직선거리가 확인된 매물을 기준으로 하고 동률에는 같은 순위를 적용합니다.</p>}
    </div>
  </details>;
}

export default function HousingComparison(props: HousingComparisonProps) {
  const [tab, setTab] = useState<Tab>('raw');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  if (!props.entries.length) return null;
  const homes = props.entries.map(listing => {
    const route = props.routes[listing.id];
    return { listing, route, times: props.times,
      metrics: housingComparison(listing, props.preferences, routeMinutes(route?.outbound), routeMinutes(route?.inbound)),
    };
  });
  const groups = comparisonGroups(tab, props.preferences);
  function tabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keys: Record<string, number> = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = keys[event.key];
    setTab(tabs[next].id);
    tabRefs.current[next]?.focus();
  }
  return <div className="hc-view">
    <div className="hc-office"><span>학교·직장 · <b>{props.workplace.name}</b></span><button className="commute-edit" onClick={props.onSettings}>목적지·시간 변경</button>
      {homes.some(({route})=>route?.outbound.status==='error'||route?.inbound.status==='error') && <button className="commute-edit" onClick={props.retry} disabled={props.retryBlocked}>경로 다시 조회</button>}
    </div>
    <div className="hc-tabs" role="tablist" aria-label="생활·환경 비교 방식">
      {tabs.map((t,i) => <button key={t.id} type="button" role="tab" id={`${id}-${t.id}`} aria-selected={tab === t.id}
        aria-controls={`${id}-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} ref={el => { tabRefs.current[i] = el; }}
        onClick={() => setTab(t.id)} onKeyDown={event => tabKey(event,i)}>{t.label}</button>)}
    </div>
    {tabs.map(t => <div key={t.id} role="tabpanel" hidden={tab !== t.id} id={`${id}-panel-${t.id}`} aria-labelledby={`${id}-${t.id}`} tabIndex={0}>
      {tab === t.id && <>
        {tab === 'monthly' && <Assumptions {...props}/>}
        <MetricRows groups={groups} homes={homes} label={t.label}/>
        <EnergyUsage homes={homes}/><Sources tab={tab}/>
      </>}
    </div>)}
  </div>;
}

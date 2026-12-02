import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Building2, Clock3, MapPin, ThermometerSun, Trees, Zap } from 'lucide-react';
import { checkDiscoveryBatch, nextDiscoveryBatch, routeCheckOrder, verifiedRoute, type CandidateArea, type DiscoveryRoutes, type SelectedArea } from './discovery';
import { environmentCriteria, environmentPreferenceFor, environmentValueLabel, heatRangeLabel, preferenceConditionStatus, type Filters, type Listing } from './listings';
import { formatEnvironmentLimit, heatTitle, zoningTitle } from './preference-settings';
import type { CommutePreference } from './search-session';
import type { Workplace } from './workplace';

const decimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

interface Props {
  areas: CandidateArea[];
  matching: CandidateArea[];
  routes: DiscoveryRoutes;
  setRoutes: Dispatch<SetStateAction<DiscoveryRoutes>>;
  filters: Filters;
  workplace: Workplace;
  minutes: string;
  selectedArea: SelectedArea | null;
  commutePreference?: CommutePreference;
  departure: string;
  onChoose: (area: SelectedArea) => void;
  onClearTime?: () => void;
  onRelaxEnvironment?: () => void;
  onRestoreIndividualPreferences?: () => void;
  recheckBatch?: Listing[];
  onRecheckFinished: () => void;
}

export default function DiscoveryResults({ areas, matching, routes, setRoutes, filters, workplace, minutes, selectedArea, commutePreference, departure, onChoose, onClearTime, onRelaxEnvironment, onRestoreIndividualPreferences, recheckBatch, onRecheckFinished }: Props) {
  const areaCode = selectedArea?.code;
  const queue = useMemo(() => routeCheckOrder(areas, areaCode), [areas, areaCode]);
  const timeLimited = minutes !== '';
  const [batch, setBatch] = useState<{ homes: Listing[]; areaCode?: string; rechecking: boolean } | null>(null);
  const initialCheckStarted = useRef(false);
  const loading = timeLimited && batch !== null && batch.areaCode === areaCode;
  const [retryAt, setRetryAt] = useState(0);
  const [visible, setVisible] = useState(4);

  useEffect(() => {
    if (batch && (!timeLimited || batch.areaCode !== areaCode)) {
      setBatch(null);
      return;
    }
    if (!timeLimited || batch || retryAt || !queue.length) return;

    if (recheckBatch?.length) {
      initialCheckStarted.current = true;
      const homes = nextDiscoveryBatch(recheckBatch, routes);
      if (homes.length) setBatch({ homes, areaCode, rechecking: true });
      else onRecheckFinished();
    } else if (!initialCheckStarted.current) {
      initialCheckStarted.current = true;
      if (!Object.keys(routes).length) setBatch({ homes: nextDiscoveryBatch(queue, routes), areaCode, rechecking: false });
    }
  }, [batch, retryAt, timeLimited, areaCode, queue, routes, recheckBatch, onRecheckFinished]);

  useEffect(() => {
    if (!batch || !loading) return;
    const controller = new AbortController();
    // Deferring the first fetch lets StrictMode cancel its initial mount without sending it.
    void Promise.resolve().then(() => checkDiscoveryBatch(batch.homes, workplace, departure, controller.signal, (id, route) => {
      setRoutes(previous => ({ ...previous, [id]: route }));
      if (route.status === 'error' && route.reason === 'rate-limit' && route.retryAfterSeconds) {
        setRetryAt(Date.now() + route.retryAfterSeconds * 1000);
      }
    })).then(() => {
      if (controller.signal.aborted) return;
      setBatch(null);
      if (batch.rechecking) onRecheckFinished();
    });
    return () => controller.abort();
  }, [batch, workplace, departure, loading, setRoutes, onRecheckFinished]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  const preferTime = timeLimited && commutePreference?.required === false;
  const energyPreference = filters.lowEnergy ? environmentPreferenceFor(filters, 'lowEnergy') : undefined;
  const heatPreference = filters.mildHeat ? environmentPreferenceFor(filters, 'mildHeat') : undefined;
  const zoningPreference = filters.neighborhoodZoning ? environmentPreferenceFor(filters, 'neighborhoodZoning') : undefined;
  const preferredCount = environmentCriteria.filter(({ key }) => filters[key] === 'prefer').length + Number(preferTime);
  const checked = queue.map(home => routes[home.id]).filter(route => route !== undefined);
  const confirmed = checked.flatMap(route => {
    const journey = verifiedRoute(route);
    return journey ? [journey] : [];
  });
  const withinTime = confirmed.filter(route => route.minutes <= Number(minutes)).length;
  const noRoute = checked.filter(route => route.status === 'unavailable').length;
  const failed = checked.filter(route => route.status === 'error').length;
  const next = nextDiscoveryBatch(queue, routes);
  const retry = nextDiscoveryBatch(queue, routes, true);
  function check(batchToRun: Listing[]) {
    if (loading || retryAt || !batchToRun.length) return;
    setBatch({ homes: batchToRun, areaCode, rechecking: false });
  }

  if (selectedArea && !timeLimited) return null;

  return <section className="discovery-results" id="discovery-results" tabIndex={-1} aria-labelledby="discovery-title">
    <header><div><h2 id="discovery-title">{selectedArea
      ? `${selectedArea.name} 이동 시간 확인`
      : <>{loading ? '확인 중인 동네' : '내 조건에 맞는 동네'} <span>{matching.length}곳</span></>}</h2>
      <p>{minutes ? `${workplace.name}까지 편도 ${minutes}분 이내${preferTime ? ' 선호' : ''} · ${departure} 출발`
        : preferredCount ? '예산·필수 조건 적용 · 선호 기준순' : '예산·필수 조건 적용 · 목적지 가까운 순'}</p>
      {!selectedArea && <div className="discovery-criteria-summary">
        {energyPreference && <span>{formatEnvironmentLimit('lowEnergy', energyPreference)}</span>}
        {heatPreference && <span>{formatEnvironmentLimit('mildHeat', heatPreference)}</span>}
        {zoningPreference && <span>{formatEnvironmentLimit('neighborhoodZoning', zoningPreference)}</span>}
      </div>}</div>
    </header>
    {minutes && !!queue.length && <div className="route-progress">
      <div role="status">{queue.length}개 중 {checked.length}개 조회 · 기준 이내 {withinTime}개{loading ? ' · 조회 중…' : ''}
        {noRoute > 0 && ` · 경로 없음 ${noRoute}개`}{failed > 0 && ` · 실패 ${failed}개`}</div>
      <progress value={checked.length} max={queue.length} aria-label="매물 경로 조회 진행률"/>
    </div>}
    {!selectedArea && <div className="discovery-grid">{matching.slice(0, visible).map(area => {
      const energy = energyPreference && preferenceConditionStatus(area.homes[0], 'lowEnergy', energyPreference);
      const heat = heatPreference && preferenceConditionStatus(area.homes[0], 'mildHeat', heatPreference);
      const zoning = zoningPreference && preferenceConditionStatus(area.homes[0], 'neighborhoodZoning', zoningPreference);
      return <article key={area.code}>
        <small><MapPin size={14} aria-hidden="true"/>{area.district} · 행정동</small><h3>{area.name}</h3>
        {area.fastestMinutes !== null && <p><Clock3 size={16} aria-hidden="true"/>확인한 최단 편도 <b>{area.fastestMinutes}분</b></p>}
        <p><Trees size={16} aria-hidden="true"/>공원 <b>{decimal.format(area.parkScore)}/100</b></p>
        <p className="discovery-heat"><ThermometerSun size={16} aria-hidden="true"/><span>{heatTitle} <b>10등급 {decimal.format(area.hottestShare)}%</b>{heat && <small>{heat === '정보 없음' ? '순위 없음' : (heatRangeLabel(area.homes[0]) ?? '') + (heat === '조건 충족' ? ' ✓' : ' · ' + heat)}</small>}</span></p>
        {energy && <p><Zap size={16} aria-hidden="true"/>에너지 <b>{energy === '정보 없음' ? energy : `${environmentValueLabel(area.homes[0], 'lowEnergy')} · ${energy}`}</b></p>}
        {zoning && <p><Building2 size={16} aria-hidden="true"/>{zoningTitle} <b>{zoning === '정보 없음' ? zoning : `${environmentValueLabel(area.homes[0], 'neighborhoodZoning', zoningPreference?.zone)} · ${zoning}`}</b></p>}
        {preferredCount > 0 && <small>가장 잘 맞는 집 · 선호 {area.bestFit}/{preferredCount}개 충족</small>}
        <button type="button" onClick={() => onChoose({ code: area.code, name: area.name })}>{minutes && !preferTime ? '시간 확인한 매물' : '이 동네 매물'} {area.homes.length}개 보기</button>
      </article>;
    })}</div>}
    {!selectedArea && !matching.length && !loading && <p>{!queue.length
      ? '예산·필수 조건에 맞는 동네 없음'
      : !checked.length ? '매물 경로 확인 전'
      : failed ? '조회 실패 · 다시 조회하거나 시간 제한 조정'
      : '조회한 경로 중 기준 시간 이내 없음'}</p>}
    {timeLimited && !!retryAt && <p role="status">경로 서비스의 요청 한도에 도달했어요. 잠시 후 다시 조회할 수 있어요.</p>}
    <div className="discovery-actions">
      {!selectedArea && !matching.length && !loading && onRestoreIndividualPreferences && <button type="button" onClick={onRestoreIndividualPreferences}>항목별 설정으로 돌아가기</button>}
      {!selectedArea && !queue.length && onRelaxEnvironment && <button type="button" onClick={onRelaxEnvironment}>생활환경 조건을 선호로 바꾸기</button>}
      {!selectedArea && matching.length > visible && <button type="button" onClick={() => setVisible(n => n + 4)}>동네 더 보기</button>}
      {minutes && next.length > 0 && <button type="button" className={selectedArea ? 'discovery-check-area' : undefined}
        disabled={loading || !!retryAt} onClick={() => check(next)}>
        {selectedArea ? '이 동네 매물' : checked.length ? '다음 매물' : '매물'} {next.length}개 경로 확인
      </button>}
      {minutes && retry.length > 0 && <button type="button" disabled={loading || !!retryAt} onClick={() => check(retry)}>
        {selectedArea ? '이 동네 실패 경로' : '실패한 경로'} {retry.length}개 다시 조회
      </button>}
      {minutes && queue.length > 0 && !loading && onClearTime && <button type="button" onClick={onClearTime}>{preferTime ? '선호 이동 시간 해제' : '이동 시간 제한 해제'}</button>}
    </div>
    {!selectedArea && !!matching.length && <small>출처: 동네 열환경 자료</small>}
  </section>;
}

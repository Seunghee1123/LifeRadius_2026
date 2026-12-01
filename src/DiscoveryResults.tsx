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
      : <>내 조건에 맞는 동네 <span>{matching.length}곳</span></>}</h2>
      <p>{minutes
        ? preferTime
          ? `${departure} 출발 · ${workplace.name}까지 편도 ${minutes}분 이내를 선호 순위에 반영해요.`
          : `${departure} 출발 · ${workplace.name}까지 도보·대중교통 편도 ${minutes}분 이내 경로가 확인된 집이에요.`
        : `예산과 필수 조건을 충족한 집을 동네별로 모았어요. ${preferredCount ? '선호 기준과 중요도를 반영해 동네를 보여드려요.' : '목적지에 가까운 집이 있는 동네부터 보여드려요.'}`}</p>
      {!selectedArea && energyPreference && <p>{filters.lowEnergy === true ? '필수' : '선호'} · {formatEnvironmentLimit('lowEnergy', energyPreference)}</p>}
      {!selectedArea && heatPreference && <p>{filters.mildHeat === true ? '필수' : '선호'} · {formatEnvironmentLimit('mildHeat', heatPreference)}</p>}
      {!selectedArea && zoningPreference && <p>{filters.neighborhoodZoning === true ? '필수' : '선호'} · {formatEnvironmentLimit('neighborhoodZoning', zoningPreference)}</p>}</div>
    </header>
    {minutes && !!queue.length && <p className="route-progress" role="status">
      후보 매물 {queue.length}개 중 {checked.length}개 조회{loading ? ' · 조회 중…' : ''}
      {selectedArea && ` · ${minutes}분 이내 ${withinTime}개`}
      {noRoute > 0 && ` · 제공 경로 없음 ${noRoute}개`}{failed > 0 && ` · 조회 실패 ${failed}개`}
    </p>}
    {!selectedArea && commutePreference && timeLimited && queue.length > 0 && <p className="route-progress">
      편도 {minutes}분 이내 {withinTime}개 / 후보 {queue.length}개 · 이동 시간 확인 필요 {queue.length - confirmed.length}개
    </p>}
    {!selectedArea && <div className="discovery-grid">{matching.slice(0, visible).map(area => {
      const energy = energyPreference && preferenceConditionStatus(area.homes[0], 'lowEnergy', energyPreference);
      const heat = heatPreference && preferenceConditionStatus(area.homes[0], 'mildHeat', heatPreference);
      const zoning = zoningPreference && preferenceConditionStatus(area.homes[0], 'neighborhoodZoning', zoningPreference);
      return <article key={area.code}>
        <small><MapPin size={14} aria-hidden="true"/>{area.district} · 행정동</small><h3>{area.name}</h3>
        {area.fastestMinutes !== null && <p><Clock3 size={16} aria-hidden="true"/>확인한 최단 편도 <b>{area.fastestMinutes}분</b></p>}
        <p><Trees size={16} aria-hidden="true"/>공원환경 점수 <b>{decimal.format(area.parkScore)}점</b></p>
        <p><ThermometerSun size={16} aria-hidden="true"/>{heatTitle} <b>10등급 면적 {decimal.format(area.hottestShare)}%</b></p>
        {heat && <small>{heat === '정보 없음' ? heat : `${heatRangeLabel(area.homes[0])} · ${heat}`}</small>}
        {energy && <p><Zap size={16} aria-hidden="true"/>에너지 <b>{energy === '정보 없음' ? energy : `${environmentValueLabel(area.homes[0], 'lowEnergy')} · ${energy}`}</b></p>}
        {zoning && <p><Building2 size={16} aria-hidden="true"/>{zoningTitle} <b>{zoning === '정보 없음' ? zoning : `${environmentValueLabel(area.homes[0], 'neighborhoodZoning', zoningPreference?.zone)} · ${zoning}`}</b></p>}
        {preferredCount > 0 && <small>가장 잘 맞는 집 · 선호 {area.bestFit}/{preferredCount}개 충족</small>}
        <button type="button" onClick={() => onChoose({ code: area.code, name: area.name })}>{minutes && !preferTime ? '시간 확인한 매물' : '이 동네 매물'} {area.homes.length}개 보기</button>
      </article>;
    })}</div>}
    {!selectedArea && !matching.length && !loading && <p>{!queue.length
      ? '예산과 필수 조건을 충족하는 동네가 없어요. 검색 조건을 조정해 보세요.'
      : !checked.length ? '후보 매물의 경로를 확인하면 이동 시간에 맞는 동네가 보여요.'
      : failed ? '경로를 조회하지 못한 집이 있어요. 다시 조회하거나 시간 제한을 조정해 보세요.'
      : '지금까지 조회한 집에서 시간 상한 이내의 경로를 찾지 못했어요.'}</p>}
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
    {!selectedArea && !!matching.length && <small>더위는 행정동에서 열환경 등급이 매겨진 면적 중 10등급의 비율이에요.</small>}
  </section>;
}

import { ArrowUpRight, BusFront, ChevronDown, Footprints, House, MapPin, RefreshCw, Settings2 } from 'lucide-react';
import type { Listing } from './listings';
import type { RouteState } from './transit-routing';
import { commuteRouteUrl, type Workplace } from './workplace';
import './commute.css';

export type CommutePair = { outbound: RouteState; inbound: RouteState };
export type CommuteTimes = { outbound: string; inbound: string };
export const validTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const timeKey = 'wonhomes:commute:times:v1';
export function readCommuteTimes(): CommuteTimes {
  try {
    const saved = JSON.parse(localStorage.getItem(timeKey) ?? 'null');
    if (validTime(saved?.outbound) && validTime(saved?.inbound)) return saved;
  } catch { /* Use the initial times if browser storage is unavailable. */ }
  return { outbound: '08:00', inbound: '18:00' };
}

export function routeMinutes(route?: RouteState) {
  return route?.status === 'ready' || route?.status === 'walking' ? route.minutes : null;
}
export function routeLabel(route?: RouteState) {
  if (!route || route.status === 'loading') return '경로 조회 중…';
  if (route.status === 'unavailable') return '경로 없음';
  if (route.status === 'error') {
    if (route.reason === 'unconfigured') return '경로 서비스 설정 필요';
    if (route.reason === 'rate-limit' || route.reason === 'busy') return '요청 혼잡 · 잠시 후 다시 조회';
    if (route.reason === 'timeout') return '조회 시간 초과';
    return '경로 조회 실패';
  }
  return route.status === 'walking' ? `도보 ${route.minutes}분` : `약 ${route.minutes}분`;
}

const modes: Record<string,string> = { WALK: '도보', BUS: '버스', SUBWAY: '지하철', RAIL: '기차', FERRY: '여객선', AIR: '항공' };
function Direction({ outbound = false, time, route, url }: { outbound?: boolean; time: string; route?: RouteState; url: string }) {
  const label = outbound ? '집에서 목적지까지' : '목적지에서 집까지';
  const result = route?.status === 'ready' || route?.status === 'walking' ? route : null;
  return <article className="commute-direction" aria-label={label + ' 경로'}>
    <header><span>{outbound ? <MapPin size={16}/> : <House size={16}/>} {label}</span><small>{time} 출발 기준</small></header>
    <div aria-live="polite"><strong>{routeLabel(route)}</strong>
      {result && <p>{result.departure} 출발 → {result.arrival} 도착 · {result.status === 'walking' ? '도보 단독 경로' : result.transfers ? `환승 ${result.transfers}회` : '환승 없음'}</p>}
    </div>
    {result && <details><summary>{result.status === 'walking' ? <Footprints size={14}/> : <BusFront size={14}/>}<span>{result.lines.length ? result.lines.join(' → ') : '이동 구간'}</span><ChevronDown size={13}/></summary>
      <ol>{result.legs.map((leg,i) => <li key={i}><b>{leg.route || modes[leg.mode]}{leg.minutes !== null && ` · ${leg.minutes}분`}</b><span>{leg.from} → {leg.to}</span></li>)}</ol>
    </details>}
    <a href={url} target="_blank" rel="noreferrer" aria-label={`카카오맵에서 ${label} 경로 열기`}>카카오맵에서 보기<ArrowUpRight size={13}/></a>
  </article>;
}

export interface CommuteSectionProps {
  listing: Listing; workplace: Workplace; times: CommuteTimes; pair?: CommutePair; onSettings: () => void; retry: () => void; retryBlocked: boolean;
}

export default function CommuteSection({ listing, workplace, times, pair, onSettings, retry, retryBlocked }: CommuteSectionProps) {
  const home = { name: listing.legalDong + ' 매물', lat: listing.lat, lon: listing.lon };
  return <section id="home-commute" className="lp-home-section">
    <div className="lp-home-section-heading"><h2>대중교통 통학·통근</h2><button className="commute-edit" onClick={onSettings}><Settings2 size={14}/>설정</button></div>
    <p className="commute-office"><MapPin size={15}/><b>{workplace.name}</b></p>
    {listing.dongMatchStatus === 'matched' ? <>
      <div className="commute-directions">
        <Direction outbound time={times.outbound} route={pair?.outbound} url={commuteRouteUrl(home, workplace)}/>
        <Direction time={times.inbound} route={pair?.inbound} url={commuteRouteUrl(workplace, home)}/>
      </div>
      {(pair?.outbound.status === 'error' || pair?.inbound.status === 'error') && <button className="commute-edit" onClick={retry} disabled={retryBlocked}><RefreshCw size={14}/>경로 다시 조회</button>}
      <p className="lp-home-note">출발 시각별 시간표로 계산한 예상 시간이에요. 실제 이동 시간은 운행 상황에 따라 달라요.</p>
    </> : <p className="lp-home-note">광고 주소와 제공 좌표가 달라 이동 시간을 확인할 수 없어요.</p>}
  </section>;
}

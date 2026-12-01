import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, Columns3, X } from 'lucide-react';
import { routeLabel, routeMinutes, type CommuteTimes } from './CommuteSection';
import EnvironmentInformation from './EnvironmentInformation';
import { remainingCommuteMinutes } from './discovery';
import { comparisonDifferenceLabel, environmentDifferenceLabel } from './housing-comparison';
import {
  advertisedParking, budgetLimitKrw, environmentConditionLabel, environmentCriteria, environmentPreferenceFor, environmentValueLabel, heatRangeLabel, maintenanceLabel,
  matchesEnvironment, money, moneyUnit, monthlyTotal, preferenceConditionStatus, remainingBudget, type DetailFilters, type Listing,
} from './listings';
import type { CommuteRoutes } from './useCommutes';
import { energyBasis, heatBasis, heatScope, isAdjustableEnvironmentKey, preferenceImportance, zoningBasis, zoningScope } from './preference-settings';
import type { CommutePreference } from './search-session';
import type { Workplace } from './workplace';
import './comparison-view.css';

interface Props {
  entries: Listing[];
  filters: DetailFilters;
  commuteLimit: number | null;
  commutePreference?: CommutePreference;
  routes: CommuteRoutes;
  retryOutbound: (home: Listing) => void;
  retryBlocked: boolean;
  times: CommuteTimes;
  workplace: Workplace;
  remove: (id: string) => void;
  open: (id: string) => void;
  renderPhoto: (listing: Listing) => ReactNode;
  scrollLeft: number;
  children: ReactNode;
}

function amount(value: number | null) {
  if (value === null) return '금액 미확인';
  return value < 10000 || value % 100 ? value.toLocaleString('ko-KR')+'원' : `${money(value)}${moneyUnit(value) || '원'}`;
}

function LimitMargin({ balance, format, unknown, label = '상한' }: {
  balance: number | null; format: (n: number) => string; unknown: string; label?: '상한' | '목표';
}) {
  if (balance === null) return <small className="decision-limit-alert">{unknown}</small>;
  if (balance < 0) return <small className="decision-limit-alert">{label}보다 {format(-balance)} 초과</small>;
  if (balance === 0) return <small className="decision-met">{label === '목표' ? '목표와 같음' : '상한과 같음'}</small>;
  return <small className="decision-met">{label}까지 {format(balance)} 여유</small>;
}

function BudgetMargin({ value, cap }: { value: number | null; cap: string }) {
  return cap ? <LimitMargin balance={remainingBudget(value, cap)} format={amount} unknown="예산 확인 필요"/> : null;
}

function Difference({ label }: { label: string | null }) {
  return label && <small className="decision-difference">{label}</small>;
}

export default function ListingComparison({ entries, filters, commuteLimit, commutePreference, routes, retryOutbound, retryBlocked, times, workplace, remove, open, renderPhoto, scrollLeft, children }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollLeft = scrollLeft;
  }, [scrollLeft]);

  if (!entries.length) return <div className="lp-empty">
    <Columns3 size={32} aria-hidden="true"/><h3>비교할 집을 담아보세요</h3>
    <p>매물 카드에서 최대 3곳을 선택할 수 있어요.</p>
  </div>;

  const selectedCriteria = environmentCriteria.filter(({ key }) => filters[key]);
  const criteria = selectedCriteria.length ? selectedCriteria : environmentCriteria.filter(({ key }) => key === 'parkNearby' || key === 'mildHeat');
  const commuteLabel = commutePreference?.required === false ? '목표' : '상한';
  const importance = preferenceImportance.find(option => option.value === commutePreference?.importance)?.label;

  return <>
    <section className="decision-compare" aria-labelledby="decision-heading">
      <h3 id="decision-heading">비용과 이동 시간</h3>
      <p className="decision-context">{workplace.name}까지 · {times.outbound} 집에서 출발</p>
      {entries.length === 1 && <p className="decision-hint">목록에서 집을 한 곳 더 담으면 금액과 시간 차이가 표시돼요.</p>}
      <div className="decision-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label="관심 매물 비교표">
        <table className="decision-table" data-count={entries.length}>
          <caption className="hc-sr">선택한 집의 비용, 통학·통근 시간과 생활환경 비교</caption>
          <thead><tr><th scope="col">비교 항목</th>{entries.map(listing =>
            <th key={listing.id} scope="col">
              <button type="button" className="decision-house" onClick={() => open(listing.id)} aria-label={`${listing.legalDong} ${listing.title} 상세 보기`}>
                <span className="lp-compare-photo">{renderPhoto(listing)}</span>
                <small>{listing.legalDong} · {listing.type}</small>
                <strong>{listing.complex || listing.title}</strong>
              </button>
              <button type="button" className="decision-remove" onClick={() => remove(listing.id)} aria-label={`${listing.title} 비교에서 제외`}>
                <X size={13} aria-hidden="true"/>빼기
              </button>
            </th>)}</tr></thead>
          <tbody>
            <tr className="decision-total"><th scope="row">월세 + 관리비
              {filters.maxMonthlyTotal && <small>월 상한 {amount(budgetLimitKrw(filters.maxMonthlyTotal))}</small>}
              <Difference label={comparisonDifferenceLabel(entries.map(monthlyTotal), amount)}/></th>
              {entries.map(listing => {
                const total = monthlyTotal(listing);
                return <td key={listing.id}><strong>{total === null ? '합계 미확인' : amount(total)}</strong>
                  <BudgetMargin value={total} cap={filters.maxMonthlyTotal}/>
                  <small>월세 {amount(listing.monthlyRentKrw)} · 관리비 {maintenanceLabel(listing)}</small></td>;
              })}</tr>
            <tr><th scope="row">보증금
              {filters.maxPrice && <small>보증금 상한 {amount(budgetLimitKrw(filters.maxPrice))}</small>}
              <Difference label={comparisonDifferenceLabel(entries.map(listing => listing.depositKrw), amount)}/></th>
              {entries.map(listing => <td key={listing.id}><strong>{amount(listing.depositKrw)}</strong>
                <BudgetMargin value={listing.depositKrw} cap={filters.maxPrice}/></td>)}</tr>
            <tr><th scope="row">편도 통학·통근
              {commuteLimit !== null && <small>{commutePreference && (commutePreference.required ? '필수 · ' : '선호 · ')}편도 {commuteLabel} {commuteLimit}분</small>}
              {importance && <small>{importance}</small>}
              <Difference label={comparisonDifferenceLabel(entries.map(listing => routeMinutes(routes[listing.id]?.outbound)), minutes => `${minutes}분`)}/></th>
              {entries.map(listing => {
                const route = routes[listing.id]?.outbound;
                return <td key={listing.id} tabIndex={-1}>
                  <div role="status" aria-atomic="true"><strong>{listing.dongMatchStatus === 'matched' ? routeLabel(route) : '매물 위치 확인 필요'}</strong>
                    {commuteLimit !== null && route?.status !== 'loading' && <LimitMargin
                      balance={remainingCommuteMinutes(route, commuteLimit)} format={minutes => `${minutes}분`} unknown="이동 시간 확인 필요" label={commuteLabel}/>}
                    {route?.status === 'ready' && <small>{route.transfers ? `환승 ${route.transfers}회` : '환승 없음'}</small>}
                  </div>
                  {route?.status === 'error' && <button type="button" className="commute-edit decision-retry" disabled={retryBlocked}
                    aria-label={`${listing.title} 편도 경로 다시 조회`} onClick={event => {
                      event.currentTarget.closest('td')?.focus({preventScroll:true});
                      retryOutbound(listing);
                    }}>편도 경로 다시 조회</button>}
                </td>;
              })}</tr>
          </tbody>
          <tbody>
            <tr className="decision-section"><th scope="rowgroup" colSpan={entries.length + 1}>{selectedCriteria.length ? '내가 고른 생활환경' : '동네 생활환경'}</th></tr>
            {criteria.map(({ key, title, choice }) => {
              const personalized = isAdjustableEnvironmentKey(key) ? filters.environmentPreferences?.[key] : undefined;
              const preference = isAdjustableEnvironmentKey(key) ? environmentPreferenceFor(filters, key) : undefined;
              const priority = preferenceImportance.find(option => option.value === personalized?.importance)?.label;
              return <tr key={key}>
                <th scope="row">{title}{filters[key] && <small>{filters[key] === true ? '필수' : '선호'} · {environmentConditionLabel(filters, key, choice)}</small>}
                  {priority && <small>{priority}</small>}
                  <Difference label={environmentDifferenceLabel(entries, key, preference?.zone)}/></th>
                {entries.map(listing => {
                  const status = filters[key] && (isAdjustableEnvironmentKey(key) && preference
                    ? preferenceConditionStatus(listing, key, preference)
                    : matchesEnvironment(listing, key, filters) ? '조건 충족' : undefined);
                  const rank = key === 'mildHeat' ? heatRangeLabel(listing) : null;
                  return <td key={listing.id}>
                    <strong>{status === '정보 없음' ? status : environmentValueLabel(listing, key, preference?.zone)}</strong>
                    {rank && <small>{rank}</small>}
                    {status && status !== '정보 없음' && <small className={status === '조건 충족' ? 'decision-met' : 'decision-limit-alert'}>{status}</small>}
                    {key === 'mildHeat' || key === 'lowEnergy' || key === 'neighborhoodZoning' ? <small>{listing.adminDong ?? '행정동 미확인'} 기준</small> : null}
                  </td>;
                })}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      {filters.lowEnergy && <p className="decision-note">에너지 비용 참고값은 월세와 관리비 합계와 별도로 표시해요. {energyBasis} 실제 청구액은 집과 사용량에 따라 달라요.</p>}
      {filters.neighborhoodZoning && <p className="decision-note">{zoningBasis} {zoningScope}</p>}
      {criteria.some(({ key }) => key === 'mildHeat') && <p className="decision-note">{heatBasis} {entries.length > 1 && '두 면적 비율의 차이는 퍼센트포인트(%p)로 표시해요. '}{heatScope}</p>}
      <EnvironmentInformation/>
      <details className="decision-extra"><summary>면적·층·매물 정보<ChevronDown size={16} aria-hidden="true"/></summary>
        <div className="decision-scroll" tabIndex={0} role="region" aria-label="매물 상세 조건 비교표">
          <table className="decision-table" data-count={entries.length}>
            <caption className="hc-sr">매물별 상세 조건</caption>
            <thead><tr><th scope="col">매물 정보</th>{entries.map(listing => <th key={listing.id} scope="col">
              {listing.complex || listing.title}<small>{listing.legalDong} · {listing.type}</small>
            </th>)}</tr></thead>
            <tbody>{[
              { label: '면적', read: (listing: Listing) => listing.areaM2 === null ? '미제공' : `${listing.areaM2.toLocaleString('ko-KR')}㎡ · 전용/공급 미확인` },
              { label: '해당 층', read: (listing: Listing) => listing.floor },
              { label: '법정동', read: (listing: Listing) => `성남시 ${listing.sourceDistrict} ${listing.legalDong}` },
              { label: '행정동', read: (listing: Listing) => listing.adminDong ?? '미연결' },
              { label: '주차', read: advertisedParking },
              { label: '사용승인 연도', read: () => '수집 자료 미제공' },
            ].map(({label,read}) => <tr key={label}><th scope="row">{label}</th>{entries.map(listing =>
              <td key={listing.id}>{read(listing)}</td>)}</tr>)}</tbody>
          </table>
        </div><p className="decision-note">계약 가능 여부와 상세 주소는 매물 원문에서 확인하세요.</p>
      </details>
      <details className="decision-extra"><summary>생활·환경 상세 지표<ChevronDown size={16} aria-hidden="true"/></summary>
        {children}
      </details>
    </section>
  </>;
}

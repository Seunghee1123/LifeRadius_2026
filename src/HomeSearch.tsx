import { BriefcaseBusiness, ChevronDown, Compass, Layers3, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import CommutePreferenceFields from './CommutePreferenceFields';
import { EnvironmentFilters } from './EnvironmentFilters';
import { legalDongsFor, listingDistricts, type Filters } from './listings';
import { commuteLimits, type CommutePreference, type SearchPath } from './search-session';
import type { Workplace } from './workplace';

interface Props {
  path: SearchPath;
  changePath: (path: SearchPath) => void;
  filters: Filters;
  update: (patch: Partial<Filters>) => void;
  workplace: Workplace;
  openDestination: () => void;
  selectedArea?: string;
  clearArea: () => void;
  minutes: string;
  changeMinutes: (value: string) => void;
  commutePreference?: CommutePreference;
  changeCommutePreference: (value: CommutePreference) => void;
  departure: string;
  search: () => void;
  submitLabel: string;
  openMore: () => void;
  openClimateMap: () => void;
  openIntro: () => void;
}

export default function HomeSearch({ path, changePath, filters, update, workplace, openDestination, selectedArea, clearArea, minutes, changeMinutes, commutePreference, changeCommutePreference, departure, search, submitLabel, openMore, openClimateMap, openIntro }: Props) {
  const discovery = path === 'destination';
  return <div className="home-search" id="home-search" tabIndex={-1}>
    <section className="home-intro" aria-labelledby="home-slogan">
      <div><h1 id="home-slogan">내가 바라는 일상에<br/><em>집을 맞추다</em></h1>
      <p>지도로 동네 환경까지 비교해 보세요.</p>
      <button type="button" className="home-intro-more" onClick={openIntro}>서비스 소개</button></div>
      <button type="button" className="climate-preview" onClick={openClimateMap} aria-label="성남시 공원환경 점수 지도 살펴보기">
        <img src="/seongnam-parks-preview.png" alt="" width="140" height="124"/>
        <span><small><Layers3 size={14}/>동네 환경 지도</small><b>성남시 공원환경</b><span className="park-scale">낮음<i/>높음</span></span>
      </button>
    </section>
    <form className="house-search-form" onSubmit={event => {event.preventDefault();search();}}>
      <div className="path-picker" role="group" aria-label="집 찾기 시작점">
        <button type="button" aria-pressed={!discovery} onClick={() => changePath('region')}><MapPin size={17}/>살고 싶은 동네가 있어요</button>
        <button type="button" aria-pressed={discovery} onClick={() => changePath('destination')}><Compass size={17}/>학교·직장 근처로 찾을래요</button>
      </div>
      <div className="house-search-fields">
        {discovery ? <>
          <button type="button" className="place-field" onClick={openDestination}><span>학교·직장 위치</span><b><BriefcaseBusiness size={16}/>{workplace.name}<ChevronDown size={14}/></b></button>
          <label className="time-field"><span>{commutePreference?.required === false && !filters.requireAllPreferences ? '선호 이동 시간' : '이동 가능 시간'}</span><select id="commute-limit" value={minutes} onChange={e=>changeMinutes(e.target.value)} aria-label="편도 이동 가능 시간">
            <option value="">제한 없음</option>{commuteLimits.map(n => <option key={n} value={n}>편도 {n}분 이내</option>)}
          </select></label>
        </> : <>
          <label className="location-field"><span>어디에서 살고 싶나요?</span><input type="search" value={filters.query} onChange={e=>update({query:e.target.value})} placeholder="예) 야탑동 원룸" aria-label="동네·단지·매물 검색"/></label>
          <div className="region-fields"><span>검색 지역</span><div><select aria-label="검색 지역" value={filters.district} onChange={e=>update({district:e.target.value,legalDong:''})}>
            <option value="">성남시 전체</option>{listingDistricts.map(d=><option key={d}>{d}</option>)}
          </select><select aria-label="법정동 선택" value={filters.legalDong} onChange={e=>update({legalDong:e.target.value})}><option value="">전체 동네</option>{legalDongsFor(filters.district).map(d=><option key={d}>{d}</option>)}</select></div></div>
        </>}
        <label><span>보증금 상한</span><div className="money-field"><input type="number" min="0" step="any" inputMode="decimal" placeholder="제한 없음" aria-label="보증금 상한 (만원)" value={filters.maxPrice} onChange={e=>update({maxPrice:e.target.value})}/><small>만원</small></div></label>
        <label><span>월세 + 관리비 상한</span><div className="money-field"><input type="number" min="0" step="any" inputMode="decimal" placeholder="제한 없음" aria-label="월세와 관리비 합계 상한 (만원)" value={filters.maxMonthlyTotal} onChange={e=>update({maxMonthlyTotal:e.target.value})}/><small>만원</small></div></label>
        <button className="search-cta" type="submit"><Search size={18}/>{submitLabel}</button>
      </div>
      {filters.maxMonthlyTotal && <p className="path-note">월세와 관리비 합계를 확인할 수 있는 매물만 월 예산에 포함해요.</p>}
      {selectedArea && <button type="button" className="chosen-area" onClick={clearArea} aria-label={selectedArea+' 동네 선택 해제'}><MapPin size={14}/>{selectedArea}에서 찾는 중<X size={14}/></button>}
      {discovery && <p className="path-note">{departure} 집에서 출발 · 편도 경로 조회 시 집과 목적지 좌표를 경로 서비스로 보내요.</p>}
    </form>
    <section className="home-criteria" id="home-criteria" tabIndex={-1} aria-labelledby="criteria-title">
      <div className="criteria-heading"><h2 id="criteria-title">나의 집 찾기 기준</h2><button type="button" onClick={openMore}><SlidersHorizontal size={16}/>상세 조건</button></div>
      {discovery && minutes && commutePreference && <CommutePreferenceFields preference={commutePreference} requiredByAll={filters.requireAllPreferences} onChange={changeCommutePreference}/>}
      <EnvironmentFilters compact value={filters} change={update} includesCommute={discovery && !!minutes && !!commutePreference}/>
    </section>
  </div>;
}

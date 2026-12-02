import { useState } from 'react';
import { Compass, Map, MapPin, Search, X } from 'lucide-react';
import HomeCriteria, { type QuickCriterion } from './HomeCriteria';
import type { EnvironmentRules } from './preference-settings';
import { legalDongsFor, listingDistricts, selectedEnvironmentRules, type Filters } from './listings';
import type { SearchPath } from './search-session';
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
  departure: string;
  search: () => void;
  submitLabel: string;
  openMore: () => void;
  openPreferences: () => void;
  openCriterion: (key: QuickCriterion) => void;
  applyQuick: (rules: EnvironmentRules, minutes: string) => void;
  openMap?: () => void;
}

export default function HomeSearch({ path, changePath, filters, update, workplace, openDestination, selectedArea, clearArea, minutes, departure, search, submitLabel, openMore, openPreferences, openCriterion, applyQuick, openMap }: Props) {
  const discovery = path === 'destination';
  const configured = selectedEnvironmentRules(filters);
  const signature = JSON.stringify([configured, minutes]);
  const [draft, setDraft] = useState({ signature, rules: configured, minutes });
  if (draft.signature !== signature) setDraft({ signature, rules: configured, minutes });
  const changed = JSON.stringify([draft.rules, draft.minutes]) !== signature;
  return <div className="home-search" id="home-search" tabIndex={-1}>
    <section className="home-intro" aria-labelledby="home-slogan">
      <h1 id="home-slogan">내가 바라는 일상에<br/><em>집을 맞추다</em></h1>
      <p>지도로 동네 환경까지 비교해 보세요.</p>
    </section>
    <form className="house-search-form" onSubmit={event => {
      event.preventDefault();
      if (changed) applyQuick(draft.rules, draft.minutes);
      else search();
    }}>
      <div className="path-picker" role="group" aria-label="집 찾기 시작점">
        <button type="button" aria-pressed={!discovery} onClick={() => changePath('region')}><MapPin size={17}/>살고 싶은 동네가 있어요</button>
        <button type="button" aria-pressed={discovery} onClick={() => changePath('destination')}><Compass size={17}/>학교·직장 근처로 찾을래요</button>
      </div>
      <div className="house-search-fields">
          <label className="location-field"><span>어디에서 살고 싶나요?</span><input type="search" value={filters.query} onChange={e=>update({query:e.target.value})} placeholder="예) 야탑동 원룸" aria-label="동네·단지·매물 검색"/></label>
          <div className="region-fields"><span>검색 지역</span><div><select aria-label="검색 지역" value={filters.district} onChange={e=>update({district:e.target.value,legalDong:''})}>
            <option value="">성남시 전체</option>{listingDistricts.map(d=><option key={d}>{d}</option>)}
          </select><select aria-label="법정동 선택" value={filters.legalDong} onChange={e=>update({legalDong:e.target.value})}><option value="">전체 동네</option>{legalDongsFor(filters.district).map(d=><option key={d}>{d}</option>)}</select></div></div>
        <label><span>보증금 상한</span><div className="money-field"><input type="number" min="0" step="any" inputMode="decimal" placeholder="제한 없음" aria-label="보증금 상한 (만원)" value={filters.maxPrice} onChange={e=>update({maxPrice:e.target.value})}/><small>만원</small></div></label>
        <label><span>월세 + 관리비 상한</span><div className="money-field"><input type="number" min="0" step="any" inputMode="decimal" placeholder="제한 없음" aria-label="월세와 관리비 합계 상한 (만원)" value={filters.maxMonthlyTotal} onChange={e=>update({maxMonthlyTotal:e.target.value})}/><small>만원</small></div></label>
        <button className="search-cta" type="submit"><Search size={18}/>{submitLabel}</button>
      </div>
      {filters.maxMonthlyTotal && <p className="path-note">월세와 관리비 합계를 확인할 수 있는 매물만 월 예산에 포함해요.</p>}
      {selectedArea && <button type="button" className="chosen-area" onClick={clearArea} aria-label={selectedArea+' 동네 선택 해제'}><MapPin size={14}/>{selectedArea}에서 찾는 중<X size={14}/></button>}
      <HomeCriteria rules={draft.rules} setRules={rules=>setDraft(previous=>({...previous,rules}))}
        minutes={draft.minutes} setMinutes={value=>setDraft(previous=>({...previous,minutes:value}))}
        workplace={workplace.name} openDestination={openDestination} openInfo={openCriterion}
        openAdvanced={openPreferences} departure={departure} changed={changed} searchLabel={submitLabel}
        reset={()=>setDraft({signature,rules:{},minutes:''})}/>
    </form>
    <div className="home-search-actions" role="group" aria-label="집 찾기 도구">
      <button type="button" className="home-more-button" onClick={openMore}>상세 조건</button>
      {openMap && <button type="button" className="home-map-button" onClick={openMap}><Map size={16}/>지도 보기</button>}
    </div>
  </div>;
}

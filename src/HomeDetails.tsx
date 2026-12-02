import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Dumbbell, Heart, MapPin, Share2, Wallet } from 'lucide-react';
import CommuteSection, { routeLabel, type CommuteSectionProps } from './CommuteSection';
import EnvironmentInformation from './EnvironmentInformation';
import { PlaceIcon } from './PlaceIcon';
import { SourceGuide, energyReason, metricValue, overview } from './DongDetails';
import { advertisedParking, distanceLabel, listingTypeLabel, maintenanceLabel, dongByCode, money, moneyUnit, monthlyTotal, type Listing } from './listings';
import { fitnessFor, placeCategories, placeCategoryInfo, type NearbyPlace, type PlaceCategory } from './surroundings';
import { liveCategories, type PlaceSearchResults } from './nearby-places';
import { walkingLabel } from './walking';
import './home-overview.css';

interface Props {
  listing: Listing;
  photo: ReactNode;
  comparison: ReactNode;
  commute: Omit<CommuteSectionProps, 'listing'>;
  places: NearbyPlace[];
  liveResults: PlaceSearchResults;
  category: PlaceCategory;
  focusedPlace: NearbyPlace | null;
  onCategory: (category: PlaceCategory) => void;
  onPlace: (place: NearbyPlace) => void;
  onClose: () => void;
  onMap: () => void;
  resultPosition?: number;
  resultCount?: number;
  onPrevious?: () => void;
  onNext?: () => void;
  saved: boolean;
  compared: boolean;
  full: boolean;
  onSave: () => void;
  onCompare: () => void;
  onManageCompare: () => void;
  onNeighborhoodGuide: () => void;
  notify: (text: string) => void;
}

const nearbyPageSize = 8;
const overviewCategories = ['subway', 'convenience', 'park'] as const;

function placeOverviewStatus(matched: boolean, status?: string) {
  if (!matched) return '위치 미제공';
  if (status === 'empty') return '1km 내 검색 결과 없음';
  if (status === 'unavailable') return '자료 없음';
  return '조회 중';
}

export default function HomeDetails({ listing: l, photo, comparison, commute, places, liveResults, category, focusedPlace, onCategory, onPlace, onClose, onMap, resultPosition, resultCount, onPrevious, onNext, saved, compared, full, onSave, onCompare, onManageCompare, onNeighborhoodGuide, notify }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const dong = l.adminDongCode ? dongByCode.get(l.adminDongCode) : null;
  const fitness = fitnessFor(l);
  const total = monthlyTotal(l);
  const commuteSummary = l.dongMatchStatus === 'matched'
    ? `갈 때 ${routeLabel(commute.pair?.outbound)} · 올 때 ${routeLabel(commute.pair?.inbound)}`
    : '출퇴근 자료 미제공';
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const matching = category === 'all' ? places : places.filter(p => p.category === category);
  const visible = category === 'all' && !showAllPlaces ? matching.slice(0, nearbyPageSize) : matching;
  useEffect(() => { setShowAllPlaces(false); }, [category, l.id]);
  const relevant = liveCategories.filter(c => category === 'all' || category === c.id);
  const loading = relevant.some(c => liveResults[c.id]?.status === 'loading');
  const livePlacesPresent = matching.some(p => p.sourceId === 'KAKAO_PLACES');
  const staticParksPresent = matching.some(p => p.category === 'park');
  const staticLibrariesPresent = matching.some(p => p.category === 'library');
  const sources = [livePlacesPresent && '카카오 장소 검색', staticParksPresent && '경기기후지도 공원 경계', staticLibrariesPresent && '성남시 공립 작은도서관'].filter(Boolean);
  const empty = relevant.filter(c => liveResults[c.id]?.status === 'empty');
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [l.id]);
  const jump = (section: string) => {
    const target = document.getElementById(`home-${section}`);
    const panel = heading.current?.closest('.lp-home-panel');
    if (!target || !panel) return;
    const backHeight = panel.querySelector('.lp-home-back')?.clientHeight ?? 0;
    const jumpHeight = window.matchMedia('(min-width:1100px)').matches ? panel.querySelector('.lp-home-jump')?.clientHeight ?? 0 : 0;
    panel.scrollTo({ top: panel.scrollTop + target.getBoundingClientRect().top - panel.getBoundingClientRect().top - backHeight - jumpHeight, behavior: 'smooth' });
  };
  return <aside className="lp-home-panel" aria-labelledby="home-heading" data-listing-id={l.id}>
    <div className="lp-home-back"><button onClick={onClose}><ArrowLeft size={16}/>상세 닫기</button>{resultPosition&&resultCount?<div className="lp-home-sequence" aria-label="검색 결과 매물 이동"><button onClick={onPrevious} disabled={!onPrevious} aria-label="이전 매물"><ChevronLeft size={16}/></button><span>{resultPosition.toLocaleString()} / {resultCount.toLocaleString()}</span><button onClick={onNext} disabled={!onNext} aria-label="다음 매물"><ChevronRight size={16}/></button></div>:null}<button onClick={onMap} aria-label="선택한 집 주변 지도 보기"><MapPin size={16}/>지도에서 보기</button></div>
    <nav className="lp-home-jump" aria-label="선택한 집 정보 바로가기">{[{id:'living',label:'생활환경'},{id:'commute',label:'출퇴근'},{id:'environment',label:'동네'},{id:'facts',label:'매물'}].map(s => <button key={s.id} onClick={() => jump(s.id)}>{s.label}</button>)}</nav>
    <div className="lp-home-content">
      <header className="lp-home-heading">
        <div className="lp-home-title lp-overview-titlebar">
          <span><MapPin size={14}/>{l.district} {l.legalDong}{l.complex && ` · ${listingTypeLabel(l.type)}`}</span>
          <button className={`lp-save ${saved ? 'is-saved' : ''}`} aria-label={saved ? '관심 매물 해제' : '관심 매물 저장'} aria-pressed={saved} onClick={onSave}>
            <Heart size={19} fill={saved ? 'currentColor' : 'none'}/>
          </button>
        </div>
        <h1 className="lp-overview-name" id="home-heading" ref={heading} tabIndex={-1}>{l.complex || `${l.legalDong} ${listingTypeLabel(l.type)}`}</h1>
        <dl className="lp-overview-price">
          <div><dt>보증금</dt><dd>{money(l.depositKrw)}{l.depositKrw !== null && <small>{moneyUnit(l.depositKrw)}</small>}</dd></div>
          <div><dt>월세 + 관리비</dt><dd>{total === null ? '합계 미확인' : money(total)}{total !== null && <small>{moneyUnit(total)}</small>}</dd></div>
        </dl>
        <p className="lp-overview-spec">{l.areaM2 === null ? '면적 미제공' : `${l.areaM2}㎡`}<i/>{l.floor}<i/>월세 {money(l.monthlyRentKrw)}만원<i/>관리비 {maintenanceLabel(l)}</p>
        <button className="commute-glance" onClick={() => jump('commute')}>
          <BriefcaseBusiness size={17}/><span><small>{commute.workplace.name}</small>
          <b>{commuteSummary}</b></span><ChevronRight size={15}/>
        </button>
        <div className="lp-overview-places" aria-label="가까운 생활시설">
          <div className="lp-overview-places-title"><strong>가까운 생활시설</strong><span>도보 추정 · 75m/분</span></div>
          {overviewCategories.map(id => {
            const { label } = placeCategoryInfo(id);
            const place = places.find(item => item.category === id);
            const status = id === 'park' ? 'unavailable' : liveResults[id]?.status;
            if (!place && status !== 'loading') return null;
            const disabledText = placeOverviewStatus(l.dongMatchStatus === 'matched', status);
            return <button
              key={id}
              className="lp-overview-place"
              disabled={!place}
              aria-pressed={Boolean(place && focusedPlace?.id === place.id)}
              aria-label={place ? `${label}, ${place.name}, 도보 ${walkingLabel(place.distanceM)}, 지도에서 보기` : `${label}, ${disabledText}`}
              onClick={() => {
                if (!place) return;
                onCategory(id);
                onPlace(place);
              }}
            >
              <PlaceIcon category={id}/><span>{label}</span>
              <b>{place ? (id === 'park' ? place.description : place.name) : disabledText}</b>
              {place && <><strong>{walkingLabel(place.distanceM)}</strong><ChevronRight size={14}/></>}
            </button>;
          })}
        </div>
        {photo}
        <p className="lp-home-description">{l.title}</p>
        <div className="lp-home-actions"><a href={l.sourceUrl} target="_blank" rel="noreferrer">매물 원문<ArrowUpRight size={14}/></a><button onClick={full && !compared ? onManageCompare : onCompare} aria-pressed={compared}>{compared ? <Check size={15}/> : <Columns3 size={15}/>} {compared ? '비교에 담김' : full ? '비교 목록 관리 (3/3)' : '비교 담기'}</button><button aria-label="매물 링크 복사" onClick={async () => { try { await navigator.clipboard.writeText(`${location.origin}${location.pathname}#listing/${l.id}`); notify('매물 링크를 복사했어요.'); } catch { notify('주소 표시줄의 링크를 복사해 주세요.'); } }}><Share2 size={15}/></button></div>
      </header>

      <section id="home-living" className="lp-home-section">
        <div className="lp-home-section-heading"><h2>이 집의 생활·환경 비교</h2></div>
        <EnvironmentInformation/>
        {comparison}
      </section>

      <section id="home-nearby" className="lp-home-section">
        <div className="lp-home-section-heading"><h2>주변 장소</h2></div>
        <div className="lp-nearby-tabs" aria-label="주변 장소 종류">{placeCategories.map(c => <button key={c.id} aria-pressed={category === c.id} onClick={() => onCategory(c.id)}><PlaceIcon category={c.id} size={14}/>{c.label}</button>)}</div>
        {sources.length > 0 && <p className="lp-nearby-source">출처: {sources.join(' · ')}</p>}
        <div className="lp-nearby-list" id="home-nearby-places">{visible.map(p => <button key={p.id} data-place-id={p.id} className="lp-nearby-row" aria-label={`${placeCategoryInfo(p.category).label} · ${p.name}, ${p.description}, 도보 ${walkingLabel(p.distanceM)}`} aria-pressed={focusedPlace?.id === p.id} onClick={() => onPlace(p)}>
          <span className={`lp-place-icon is-${p.category}`}><PlaceIcon category={p.category} size={18}/></span>
          <span className="lp-place-copy"><b>{p.name}</b><small>{p.description}</small></span><span className="lp-place-distance">{walkingLabel(p.distanceM)}<small>직선 {distanceLabel(p.distanceM)}</small></span>
        </button>)}</div>
        {category === 'all' && matching.length > nearbyPageSize && <button type="button" className="lp-nearby-more"
          aria-controls="home-nearby-places" aria-expanded={showAllPlaces} onClick={() => setShowAllPlaces(value => !value)}>
          {showAllPlaces ? '접기' : `주변 장소 ${matching.length - nearbyPageSize}곳 더보기`}<ChevronDown size={15}/>
        </button>}
        <div className="lp-nearby-status" aria-live="polite">
          {l.dongMatchStatus !== 'matched' ? <p>매물 위치 미확인</p> : <>
            {loading && <p className="is-loading">주변 생활시설을 불러오는 중…</p>}
            {empty.length > 0 && <p>{empty.map(c => c.label).join('·')}: 반경 1km 내 결과 없음</p>}
            {!visible.length && !loading && !empty.length && <p>표시할 주변 장소 자료 없음</p>}
          </>}
        </div>
        <details className="lp-home-method"><summary>거리와 장소의 기준<ChevronDown size={13}/></summary><p>생활시설은 매물 선택 시 제공 위치를 카카오로 보내 조회하며, 반경 1km 안에서 종류별 최대 5곳을 거리순으로 표시합니다. 전체 시설 목록이나 현재 영업 여부를 뜻하지 않아요. 조회 결과는 이 화면에서 15분간 재사용합니다.</p><p>공원은 가까운 도형 3곳, 도서관은 확인한 공립 작은도서관 21곳 중 가까운 3곳입니다. 1km 밖의 장소도 포함해요. 공원 이름·출입구는 미확인으로 구역을 표시합니다. 도보 시간은 직선거리를 분속 75m로 나눠 분 단위로 올림했어요. 횡단보도, 경사, 실제 출입구에 따라 시간이 달라질 수 있어요.</p></details>
      </section>

      <CommuteSection listing={l} {...commute}/>

      <section id="home-environment" className="lp-home-section">
        <div className="lp-home-section-heading lp-home-neighborhood-heading"><h2>동네 지표</h2><button type="button" onClick={onNeighborhoodGuide}>지표와 순위 읽는 법</button></div>
        {dong ? <><p className="lp-home-intro"><MapPin size={13}/>{dong.dong} · 행정동 기준</p>
          <div className="lp-home-metrics lp-home-six-metrics">{overview(dong, commute.workplace).map(({key, title, icon: Icon, value, detail}) => <div key={key}>
            <span><Icon size={16}/>{title}</span><strong>{key === 'commute' ? commuteSummary : value}</strong><details className="lp-metric-basis"><summary aria-label={title+' 기준'}>ⓘ</summary><small>{detail}</small></details>
          </div>)}</div>
          <p className="lp-home-note">공원 점수와 동네 더위는 {dong.dong} 전체의 통계예요. 집에서 가까운 공원까지의 거리는 ‘주변 장소’에서 확인하세요.</p>
          <details className="lp-home-method"><summary><Wallet size={15}/>에너지<ChevronDown size={13}/></summary><strong>{metricValue(dong, 'energy')}</strong><p>{dong.metrics.energy.value === null ? energyReason(dong) : `단독주택 ${dong.metrics.energy.matched_building_n.toLocaleString()}채의 전기·가스 사용량을 33㎡에 배분한 비용 중앙값입니다.`} 실제 청구액은 집과 사용량에 따라 달라요.</p></details>
        </> : <p className="lp-home-note">행정동을 확인할 수 없어 동네 지표를 연결할 수 없어요.</p>}
        <div className="lp-home-fitness"><h3><Dumbbell size={17}/>{l.legalDong}의 운동시설</h3><p>보유한 체력단련장 목록 {fitness.length}곳</p>{fitness.length > 0 ? <><ul>{fitness.slice(0, 3).map(f => <li key={f.source_row}><b>{f.name}</b><small>{f.address || '주소 미제공'}</small></li>)}</ul>{fitness.length > 3 && <details><summary>등록 목록 {fitness.length - 3}곳 더 보기<ChevronDown size={13}/></summary><ul>{fitness.slice(3).map(f => <li key={f.source_row}><b>{f.name}</b><small>{f.address || '주소 미제공'}</small></li>)}</ul></details>}</> : <p className="lp-home-note">보유 목록에 해당 동의 시설이 없어요. 실제 시설 유무와 다를 수 있습니다.</p>}<small className="lp-home-note">법정동 내 등록 자료입니다. 위치 좌표와 집에서의 거리는 미확인입니다.</small></div>
      </section>

      <section id="home-facts" className="lp-home-section">
        <div className="lp-home-section-heading"><h2>매물 정보와 비용</h2></div>
        <dl className="lp-home-data"><div><dt>보증금</dt><dd>{money(l.depositKrw)}{moneyUnit(l.depositKrw)}</dd></div><div><dt>월세</dt><dd>{money(l.monthlyRentKrw)}만원</dd></div><div><dt>관리비</dt><dd>{maintenanceLabel(l)}</dd></div><div className="lp-home-total"><dt>월세 + 관리비</dt><dd>{total === null ? '합계 미제공' : `${money(total)}만원 / 월`}</dd></div><div><dt>면적 · 종류 미확인</dt><dd>{l.areaM2 === null ? '미제공' : `${l.areaM2}㎡`}</dd></div><div><dt>해당 층</dt><dd>{l.floor}</dd></div></dl>
        <p className="lp-home-note">보증금·전기·가스·수도 등 별도 비용은 월 합계에 포함하지 않았어요.</p>
        <dl className="lp-home-data">
          <div><dt>소재지</dt><dd>성남시 {l.sourceDistrict} {l.legalDong}</dd></div>
          <div><dt>주차 · 광고 문구</dt><dd>{advertisedParking(l)}</dd></div>
          <div><dt>사용승인 연도</dt><dd>수집 자료 미제공</dd></div>
        </dl>
        <p className="lp-home-note">상세 주소와 건물 전체 층수는 매물 원문에서 확인하세요.</p>
        <div className="lp-home-ad"><h3>광고에 담긴 설명</h3><p>{l.title}</p><p>{l.rawDetails}</p></div>
        <p className="lp-home-availability">현재 계약 가능 여부는 매물 원문에서 확인해 주세요.</p>
        <details className="lp-home-method lp-home-sources"><summary>매물과 주변 정보 안내<ChevronDown size={14}/></summary><p>사진과 상세 설명은 해당 매물에 연결된 내용을 표시해요. 생활환경은 매물 좌표나 행정동을 기준으로 비교해요.</p><SourceGuide/></details>
      </section>
    </div>
  </aside>;
}

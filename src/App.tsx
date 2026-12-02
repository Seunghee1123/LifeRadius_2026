import { lazy, Suspense, useCallback, useId, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, CircleHelp, Clock3, Columns3, Compass, BookOpen, Heart, House, Info, List, Map, MapPin, Search, Trees, X, MapPinned } from 'lucide-react';
import { SourceGuide } from './DongDetails';
import { neighborhoodLabel } from './NeighborhoodGuide';
import { appliedConditions, clearCondition, EnvironmentFilters } from './EnvironmentFilters';
import { applyEnvironmentRule, comparisonBudgetAlert, environmentCriteria, environmentPreferenceFor, environmentValueLabel, hasEnvironmentPreferences, listingTypeConflict, matchesEnvironment, catalogPhotoCount, maintenanceLabel, emptyDetailFilters, emptyFilters, filterListings, filtersWithRequiredPreferences, listingCategories, listingIds, listingMetadata, listings, money, moneyUnit, monthlyTotal, preferenceConditionStatus, readSaved, searchTargetsDifferentArea, selectedEnvironmentRules, sortListings, type Category, type Filters, type Listing, type Sort } from './listings';
import { adjustableEnvironment, adjustableEnvironmentKeys, defaultZoningType, formatEnvironmentLimit, isAdjustableEnvironmentKey, type EnvironmentRules } from './preference-settings';
import { walkingLabel } from './walking';
import thumbnails from './snapshot/dong-thumbnails.json' with { type: 'json' };
import PropertyMap, { type MapFocusRequest } from './PropertyMap';
import { withinMapSearch, type Bounds, type MapSelection } from './map-search';
import HomeDetails from './HomeDetails';
import WorkplacePicker from './WorkplacePicker';
import { readWorkplace, saveWorkplace, type Workplace } from './workplace';
import { useCommutes } from './useCommutes';
import { getTransitRoute } from './transit-routing';
import { readCommuteTimes, routeLabel, timeKey, validTime, type CommuteTimes } from './CommuteSection';
import HousingComparison from './HousingComparison';
import { defaultComparisonSettings } from './housing-comparison';
import { surroundingsFor, type NearbyPlace, type PlaceCategory } from './surroundings';
import { useNearbyPlaces } from './useNearbyPlaces';
import './listings.css';
import './surroundings.css';
import './property-workspace.css';
import './kakao-theme.css';
import './browse.css';
import './home-search.css';
import HomeSearch from './HomeSearch';
import type { QuickCriterion } from './HomeCriteria';
import { clearSearchSession, commutePreferenceWithRequirement, readSearchSession, saveSearchSession, type CommutePreference, type SearchPath } from './search-session';
import DiscoveryResults from './DiscoveryResults';
import { areaRouteRecheckBatch, candidateAreas, discoveryBatchSize, remainingCommuteMinutes, verifiedRoute, type DiscoveryRoutes, type SelectedArea, type VerifiedRoute } from './discovery';
import ListingComparison from './ListingComparison';

const NeighborhoodExplorer = lazy(() => import('./NeighborhoodExplorer'));
const ServiceIntro = lazy(() => import('./ServiceIntro'));
const ListingChat = lazy(() => import('./ListingChat'));
const favoriteKey = 'wonhomes:listings:favorites:v1';
const compareKey = 'wonhomes:listings:comparison:v1';
const listingById = new globalThis.Map(listings.map((l) => [l.id, l]));
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const outlines = thumbnails as Record<string, { path: string; bounds: number[] }>;

function LocationPreview({ listing, large = false }: { listing: Listing; large?: boolean }) {
  const shape = listing.adminDongCode ? outlines[listing.adminDongCode] : null;
  const point = shape ? [(listing.lon-shape.bounds[0])/(shape.bounds[2]-shape.bounds[0])*200+20,140-(listing.lat-shape.bounds[1])/(shape.bounds[3]-shape.bounds[1])*120] : [120,80];
  const Container = large ? 'div' : 'span';
  return <Container className={`lp-location-preview ${large ? 'is-large' : ''}`} data-tone={Number(listing.adminDongCode?.slice(-2) ?? 0)%3} aria-label={`${listing.adminDong ?? listing.legalDong} 내 제공 좌표 위치`}>
    <svg viewBox="0 0 240 160" aria-hidden="true"><defs><pattern id={`grid-${large ? 'l-' : ''}${listing.id}`} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" strokeWidth=".6"/></pattern></defs><rect width="240" height="160" fill={`url(#grid-${large ? 'l-' : ''}${listing.id})`}/>{shape && <path d={shape.path} className="lp-outline"/>}<circle cx={point[0]} cy={point[1]} r="18" className="lp-location-halo"/><circle cx={point[0]} cy={point[1]} r="7" className="lp-location-dot"/></svg>
    <span className="lp-location-caption"><MapPin size={15}/>{listing.dongMatchStatus==='region_mismatch'?'위치 확인 필요':listing.adminDong ?? listing.legalDong}</span>
    <span className="lp-no-photo">위치 미리보기 · 사진은 매물 원문에서</span>
  </Container>;
}

function ListingPhoto({ listing, large = false }: { listing: Listing; large?: boolean }) {
  const photo = listing.photos[0];
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!photo || failedSrc === photo.src) return <LocationPreview listing={listing} large={large}/>;
  const Container = large ? 'div' : 'span';
  return <Container className={`lp-listing-photo ${large ? 'is-large' : ''}`}>
    <img src={photo.src} width={photo.width} height={photo.height} alt={`${listing.legalDong} ${listing.type} · 매물 대표 사진`} loading={large ? 'eager' : 'lazy'} decoding="async" onError={() => setFailedSrc(photo.src)}/>
    {large ? <div className="lp-photo-caption"><span>대표 사진</span><a href={photo.sourcePageUrl} target="_blank" rel="noreferrer">원문에서 더 보기<ArrowUpRight size={14}/></a></div> : <span className="lp-photo-credit">매물 사진</span>}
  </Container>;
}

function Modal({ title, children, close, wide = false, subtitle }: { title: string; children: ReactNode; close: () => void; wide?: boolean; subtitle?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const dismiss = () => { ref.current?.close(); close(); };
  return <dialog ref={ref} className={`lp-dialog ${wide ? 'is-wide' : ''}`} aria-labelledby={titleId} onCancel={event=>{event.preventDefault();dismiss();}} onClick={(event) => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
  }}><header className="lp-dialog-header"><div>{subtitle && <span>{subtitle}</span>}<h2 id={titleId}>{title}</h2></div><button className="lp-icon-button" onClick={dismiss} aria-label="닫기"><X size={22}/></button></header>{children}</dialog>;
}

function ListingCard({ listing: l, filters, outbound, preferredCommuteLimit, saved, compared, full, onSave, onCompare, onOpen, onHover }: {
  listing: Listing; filters: Filters; outbound?: VerifiedRoute; preferredCommuteLimit?: number;
  saved: boolean; compared: boolean; full: boolean; onSave: () => void; onCompare: () => void; onOpen: () => void; onHover: (id: string | null) => void;
}) {
  const total=monthlyTotal(l);
  const roomConflict=listingTypeConflict(l);
  const commuteId=outbound || preferredCommuteLimit !== undefined ? 'commute-'+l.id : undefined;
  const commuteFit=outbound && preferredCommuteLimit !== undefined
    ? outbound.minutes <= preferredCommuteLimit ? ' · 선호 시간 이내' : ' · 선호 시간 초과'
    : '';
  const selectedCriteria=adjustableEnvironmentKeys.filter(key=>filters[key]);
  const environmentId=selectedCriteria.length ? 'environment-'+l.id : undefined;
  const descriptionIds=[commuteId,environmentId].filter(Boolean).join(' ');
  const matched=environmentCriteria.filter(({key})=>!isAdjustableEnvironmentKey(key) && filters[key] && matchesEnvironment(l,key,filters));
  const price=total===null?'합계 미확인':`${money(total)}${moneyUnit(total)}`;
  return <article className="browse-card" data-listing-id={l.id}
    onMouseEnter={() => onHover(l.id)} onMouseLeave={() => onHover(null)}
    onFocus={() => onHover(l.id)} onBlur={() => onHover(null)}>
    <button className="browse-open" onClick={onOpen} aria-describedby={descriptionIds || undefined}
      aria-label={`${l.legalDong} ${l.type}, 월세와 관리비 ${price}, 보증금 ${money(l.depositKrw)}${moneyUnit(l.depositKrw)} 상세 보기`}>
      <span className="browse-photo"><ListingPhoto listing={l}/></span>
      <span className="browse-copy">
        <span className="browse-location">{l.legalDong}<i/> {roomConflict ? '구조 확인 필요' : l.type}</span>
        <strong className="browse-price"><small>월 합계</small> {price}</strong>
        <span className="browse-spec">보증금 {money(l.depositKrw)}{moneyUnit(l.depositKrw)} · 월세 {money(l.monthlyRentKrw)}만원</span>
        {commuteId && <span className="card-commute" id={commuteId}>
          <Clock3 size={15} aria-hidden="true"/>
          {outbound ? `편도 ${outbound.status === 'ready' ? '대중교통 ' : ''}${routeLabel(outbound)}${commuteFit}` : '이동 시간 확인 필요'}
        </span>}

        <span className="browse-title">관리비 {maintenanceLabel(l)} · {l.areaM2 === null ? '면적 미제공' : `${number.format(l.areaM2)}㎡`} · {l.floor}</span>
        {matched.length>0 && <span className="card-fit"><Check size={12} aria-label="조건 충족"/>{matched.map(({title})=>title).join(' · ')}</span>}
        {environmentId && <span className="card-environment" id={environmentId}>{selectedCriteria.map(key=>{
          const preference=environmentPreferenceFor(filters,key);
          const status=preferenceConditionStatus(l,key,preference);
          const distance = key === 'parkNearby' ? l.parkDistanceM : key === 'libraryNearby' ? l.libraryDistanceM : null;
          const metric = distance === null ? environmentValueLabel(l,key,preference.zone) : `도보 ${walkingLabel(distance)}`;
          return <span className="listing-criterion-chip" key={key}><b>{adjustableEnvironment[key].cardLabel}</b> {metric}{status === '조건 충족' && <Check size={12} aria-label="조건 충족"/>}</span>;
        })}</span>}
        <span className="browse-title browse-description" id={'title-'+l.id}>{l.complex || l.title}</span>
        {roomConflict && <span className="lp-location-warning">분류 {l.type} · 제목 {roomConflict}</span>}
        {l.dongMatchStatus === 'region_mismatch' && <span className="lp-location-warning">광고 위치 확인 필요</span>}
      </span>
    </button>
    <button className="browse-favorite" aria-label={`${l.legalDong} ${l.type} 관심 매물 ${saved ? '해제' : '저장'}`}
      aria-pressed={saved} onClick={onSave}><Heart size={16} fill={saved ? 'currentColor' : 'none'}/></button>
    <div className="browse-card-foot">
      <span>{!filters.parkNearby && <><Trees size={14}/>{l.parkDistanceM === null ? '공원 거리 미확인' : `공원 도보 ${walkingLabel(l.parkDistanceM)}`}</>}</span>
      <button aria-describedby={['title-'+l.id, descriptionIds].filter(Boolean).join(' ')} aria-pressed={compared} disabled={full && !compared} onClick={onCompare}>
        {compared ? <Check size={14}/> : <Columns3 size={14}/>} {compared ? '비교 선택됨' : '비교 담기'}
      </button>
    </div>
  </article>;
}

function BudgetFields({value,change}:{value:Filters;change:(patch:Partial<Filters>)=>void}) {
  return <div className="lp-budget-fields"><label>보증금 상한 <small>만원</small><input type="number" min="0" step="any" inputMode="numeric" placeholder="제한 없음" value={value.maxPrice} onChange={e=>change({maxPrice:e.target.value})}/></label><label>월세 + 관리비 상한 <small>만원 / 월</small><input type="number" min="0" step="any" inputMode="numeric" placeholder="제한 없음" value={value.maxMonthlyTotal} onChange={e=>change({maxMonthlyTotal:e.target.value})}/></label><label>최소 면적 <small>㎡</small><input type="number" min="0" step="any" inputMode="decimal" placeholder="제한 없음" value={value.minArea} onChange={e=>change({minArea:e.target.value})}/></label><label>최대 면적 <small>㎡</small><input type="number" min={value.minArea||0} step="any" inputMode="decimal" placeholder="제한 없음" value={value.maxArea} onChange={e=>change({maxArea:e.target.value})}/></label></div>;
}

const modeHashes = { listings: '', neighborhood: '#neighborhood', intro: '#intro' } as const;
const introCriteriaHash = '#intro-criteria';
const modeTargets = { listings: 'lp-results', neighborhood: 'lp-neighborhood', intro: 'lp-intro' } as const;
const defaultCommuteRequirement: CommutePreference = { importance: 2, required: true };
type Mode = keyof typeof modeHashes;
type CommuteSettings = { workplace: Workplace; times: CommuteTimes };
type AreaRecheck = { area: SelectedArea; priorityHomeIds: string[]; finished: boolean };

function routeState() {
  const match=location.hash.match(/^#listing\/([a-f0-9]{24})$/);
  const selected=match&&listingIds.has(match[1])?match[1]:null;
  const compare=location.hash==='#compare';
  const introCriteria=location.hash===introCriteriaHash;
  const infoKey=location.hash.match(/^#intro-information\/(commute|parkNearby|libraryNearby|lowEnergy|mildHeat|neighborhoodZoning)$/)?.[1] as QuickCriterion|undefined;
  const mode:Mode=(location.hash===modeHashes.intro || introCriteria || infoKey)?'intro':location.hash===modeHashes.neighborhood?'neighborhood':'listings';
  return {selected,mode,compare,introCriteria,infoKey};
}

export default function App() {
  const initial=useMemo(routeState,[]);
  const [initialSearch]=useState(readSearchSession);
  const [mode,setMode]=useState<Mode>(initial.mode);
  const [focusIntroCriteria,setFocusIntroCriteria]=useState(initial.introCriteria);
  const [introInfoKey,setIntroInfoKey]=useState(initial.infoKey);
  const [configuredFilters,setFilters]=useState<Filters>(initialSearch.filters);
  const filters=useMemo(()=>filtersWithRequiredPreferences(configuredFilters),[configuredFilters]);
  const [draft,setDraft]=useState<Filters>({...emptyFilters});
  const [path,setPath]=useState<SearchPath>(initialSearch.path);
  const [minutes,setMinutes]=useState(initialSearch.minutes);
  const [commutePreference,setCommutePreference]=useState<CommutePreference|undefined>(initialSearch.commutePreference);
  const [discoverySubmitted,setDiscoverySubmitted]=useState(!!initialSearch.discovery);
  const [discoverySelection,setDiscoverySelection]=useState<SelectedArea|null>(initialSearch.discovery?.area ?? initialSearch.regionArea ?? null);
  const [discoveryRoutes,setDiscoveryRoutes]=useState<DiscoveryRoutes>({});
  const [areaRecheck,setAreaRecheck]=useState<AreaRecheck|null>(()=>{
    const saved=initialSearch.discovery;
    return saved?.area ? {area:saved.area,priorityHomeIds:saved.confirmedHomeIds,finished:false} : null;
  });
  const finishAreaRecheck=useCallback(()=>{
    setAreaRecheck(current=>current && current===areaRecheck && !current.finished ? {...current,finished:true} : current);
  },[areaRecheck]);
  const [sort,setSort]=useState<Sort>(initialSearch.sort);
  const [favorites,setFavorites]=useState(()=>readSaved(favoriteKey));
  const [comparison,setComparison]=useState(()=>readSaved(compareKey,3));
  const [preferences,setPreferences]=useState(defaultComparisonSettings);
  const [workplace,setWorkplace]=useState(readWorkplace);
  const [commuteDraft,setCommuteDraft]=useState<CommuteSettings|null>(null);
  const [times,setTimes]=useState(readCommuteTimes);
  useEffect(()=>{try{localStorage.setItem(timeKey,JSON.stringify(times));}catch{/* Current tab keeps its times. */}},[times]);
  const [selected,setSelected]=useState<string|null>(initial.selected);
  const [hovered,setHovered]=useState<string|null>(null);
  const [placeCategory,setPlaceCategory]=useState<PlaceCategory>(()=>initial.selected?(history.state?.placeCategory??'all'):'all');
  const [focusedPlaceId,setFocusedPlaceId]=useState<string|null>(()=>initial.selected?(history.state?.focusedPlaceId??null):null);
  const [focusRequest,setFocusRequest]=useState<MapFocusRequest|null>(null);
  const mapPanelRef=useRef<HTMLElement>(null);
  const previousScroll=useRef(0);
  const browseOrigin=useRef<'list'|'map'|null>(null);
  const detailOrigin=useRef<'list'|'map'|'compare'>('list');
  const comparisonScrollLeft=useRef(0);
  const lastTrigger=useRef<HTMLElement|null>(null);
  const [dialog,setDialog]=useState<'filters'|'compare'|'guide'|'neighborhood-guide'|null>(initial.compare?'compare':null);
  const [mobileMap,setMobileMap]=useState(()=>Boolean(initial.selected && history.state?.mobileMap));
  const [mobileViewport,setMobileViewport]=useState(()=>window.matchMedia('(max-width:1099px)').matches);
  useEffect(()=>{
    const desktop=window.matchMedia('(min-width:1100px)');
    const resetMobileMap=()=>{setMobileViewport(!desktop.matches);if(desktop.matches)setMobileMap(false);};
    resetMobileMap();
    desktop.addEventListener('change',resetMobileMap);
    return ()=>desktop.removeEventListener('change',resetMobileMap);
  },[]);
  const [bounds,setBounds]=useState<Bounds|null>(null);
  const [inMap,setInMap]=useState(false);
  const [chatLauncherHost, setChatLauncherHost]=useState<HTMLSpanElement|null>(null);
  const [cluster,setCluster]=useState<MapSelection|null>(null);
  const [page,setPage]=useState(1);
  const [notice,setNotice]=useState('');
  const resultRef=useRef<HTMLDivElement>(null);
  const baseEligible=useMemo(()=>filterListings(listings,filters,favorites,workplace),[filters,favorites,workplace]);
  const introEnvironmentCandidates=useMemo(()=>{
    if(mode!=='intro')return [];
    const previewFilters={...filters};
    for(const key of adjustableEnvironmentKeys)previewFilters[key]=false;
    return filterListings(listings,previewFilters,favorites,workplace)
      .filter(home=>(!discoverySelection||home.adminDongCode===discoverySelection.code)&&withinMapSearch(home,cluster,inMap ? bounds : null));
  }, [mode,filters,favorites,workplace,discoverySelection,cluster,inMap,bounds]);
  const discovering = path === 'destination' && discoverySubmitted;
  const commuteLimit = path === 'destination' && minutes !== '' ? Number(minutes) : null;
  const configuredCommutePreference = commuteLimit !== null ? commutePreference ?? defaultCommuteRequirement : undefined;
  const activeCommutePreference = commutePreferenceWithRequirement(configuredCommutePreference, configuredFilters.requireAllPreferences);
  const commuteWeight = activeCommutePreference?.required === false ? activeCommutePreference.importance : undefined;
  const preferredCommute = commuteWeight !== undefined;
  const timeLimited = discovering && minutes !== '';
  const areas = useMemo(() => discovering ? candidateAreas(baseEligible,filters,workplace) : [],
    [discovering,baseEligible,filters,workplace]);
  const matchingAreas = useMemo(() => timeLimited
    ? candidateAreas(baseEligible,filters,workplace,{
      maximum:Number(minutes), routes:discoveryRoutes, preferenceWeight:commuteWeight,
    })
    : areas, [timeLimited,baseEligible,filters,workplace,minutes,discoveryRoutes,areas,commuteWeight]);
  const eligible=useMemo(()=>{
    if(!discoverySelection)return discovering && timeLimited ? matchingAreas.flatMap(area=>area.homes) : baseEligible;
    if(timeLimited) return matchingAreas.find(area=>area.code===discoverySelection.code)?.homes ?? [];
    return baseEligible.filter(l=>l.adminDongCode===discoverySelection.code && l.dongMatchStatus==='matched');
  },[baseEligible,discoverySelection,discovering,timeLimited,matchingAreas]);
  const recheckArea = discoverySelection && discoverySelection === areaRecheck?.area
    ? areas.find(area=>area.code===discoverySelection.code) : undefined;
  const recheckBatch = useMemo(()=>timeLimited && recheckArea && areaRecheck && !areaRecheck.finished
    ? areaRouteRecheckBatch(recheckArea, comparison, areaRecheck.priorityHomeIds) : undefined,
    [timeLimited,recheckArea,areaRecheck,comparison]);
  const priorityHomeIds=useMemo(()=>{
    if(!timeLimited || !discoverySelection) return [];
    const ids=eligible.filter(home=>verifiedRoute(discoveryRoutes[home.id])).map(home=>home.id);
    // Remember which homes to check first through a reload or another departure change.
    if (recheckArea && areaRecheck) {
      for (const id of areaRecheck.priorityHomeIds) {
        const route=discoveryRoutes[id];
        if ((!route || route.status==='error') && recheckArea.homes.some(home=>home.id===id)) ids.push(id);
      }
    }
    return ids.slice(0,discoveryBatchSize);
  },[timeLimited,discoverySelection,eligible,discoveryRoutes,recheckArea,areaRecheck]);
  useEffect(()=>{
    saveSearchSession({ filters:configuredFilters, path, minutes, sort, commutePreference,
      regionArea:path==='region' ? discoverySelection ?? undefined : undefined,
      discovery:discovering ? { submitted:true, area:discoverySelection ?? undefined, confirmedHomeIds:priorityHomeIds } : undefined,
    });
  },[configuredFilters,path,minutes,sort,commutePreference,discovering,discoverySelection,priorityHomeIds]);
  const homeCounts=useMemo(()=>{
    const counts=new globalThis.Map<string,number>();
    for(const l of baseEligible) if(l.dongMatchStatus==='matched' && l.adminDongCode) counts.set(l.adminDongCode,(counts.get(l.adminDongCode)??0)+1);
    return counts;
  },[baseEligible]);
  const scopedListings=useMemo(()=>{
    const viewport=inMap ? bounds : null;
    if(!cluster && !viewport) return eligible;
    return eligible.filter(home=>withinMapSearch(home,cluster,viewport));
  },[eligible,cluster,inMap,bounds]);
  const results=useMemo(()=>timeLimited && sort==='default'
    ? scopedListings : sortListings(scopedListings,sort,filters),[scopedListings,sort,filters,timeLimited]);
  const visible=results.slice(0,page*24);
  const active=selected?listingById.get(selected)??null:null;
  const activeResultIndex=selected?results.findIndex(l=>l.id===selected):-1;
  const liveNearby=useNearbyPlaces(active);
  const nearbyPlaces=useMemo(()=>active?[...surroundingsFor(active),...liveNearby.places].sort((a,b)=>a.distanceM-b.distanceM):[],[active,liveNearby.results]);
  const focusedPlace=nearbyPlaces.find(p=>p.id===focusedPlaceId)??null;
  const mapPreview=mobileViewport && !mobileMap && !active;
  const switchMobileView=(map:boolean)=>{
    if(active){
      if(map && !mobileMap)history.pushState({...history.state,mobileMap:true,detailMapLayer:true},'');
      else if(!map && mobileMap && history.state?.detailMapLayer){history.back();return;}
      else history.replaceState({...history.state,mobileMap:map,detailMapLayer:false},'');
    }
    setMobileMap(map);
    if(map){
      window.scrollTo({top:0});
      requestAnimationFrame(()=>mapPanelRef.current?.focus({preventScroll:true}));
    } else if(active) {
      window.scrollTo({top:0});
      requestAnimationFrame(()=>document.getElementById('home-heading')?.focus({preventScroll:true}));
    } else {
      scrollToSection('lp-results');
    }
  };
  const showMap=()=>{
    if (window.innerWidth < 1100) switchMobileView(true);
  };
  const choosePlace=(place:NearbyPlace)=>{const category=placeCategory!=='all'&&placeCategory!==place.category?place.category:placeCategory;setPlaceCategory(category);setFocusedPlaceId(place.id);if(active){history.replaceState({...history.state,placeCategory:category,focusedPlaceId:place.id},'');setFocusRequest({listingId:active.id,target:place});}if(window.matchMedia('(max-width:1099px)').matches)showMap();};
  const chooseCategory=(category:PlaceCategory)=>{setFocusRequest(null);setPlaceCategory(category);setFocusedPlaceId(null);if(active)history.replaceState({...history.state,placeCategory:category,focusedPlaceId:null},'');};
  const compareEntries=comparison.map(id=>listingById.get(id)!).filter(Boolean);
  const currentDiscoveryRoutes = timeLimited ? discoveryRoutes : undefined;
  const {routes,retry,retryOutbound,retryBlocked}=useCommutes(dialog==='compare'?compareEntries:active?[active]:[],workplace,times.outbound,times.inbound,currentDiscoveryRoutes);
  const openWorkplace=()=>setCommuteDraft({workplace,times});
  const validCommuteDraft=commuteDraft && validTime(commuteDraft.times.outbound) && validTime(commuteDraft.times.inbound);
  function applyCommuteSettings() {
    if (!commuteDraft || !validCommuteDraft) return;
    const {workplace: destination,times: nextTimes}=commuteDraft;
    const destinationChanged=destination.lat!==workplace.lat || destination.lon!==workplace.lon;
    if (destination!==workplace) {
      saveWorkplace(destination);
      setWorkplace(destination);
    }
    if (destinationChanged) {
      setDiscoverySelection(null);
      setDiscoverySubmitted(false);
      setDiscoveryRoutes({});
      setAreaRecheck(null);
    } else if (nextTimes.outbound!==times.outbound) {
      setDiscoveryRoutes({});
      if (timeLimited && discoverySelection) {
        setAreaRecheck({area:discoverySelection,priorityHomeIds,finished:false});
        setPage(1);
      }
    }
    setTimes(nextTimes);
    setCommuteDraft(null);
  }
  const livingComparison=(entries:Listing[])=><HousingComparison entries={entries} preferences={preferences} onPreferencesChange={setPreferences}
    routes={routes} workplace={workplace} times={times} onSettings={openWorkplace} retry={retry} retryBlocked={retryBlocked}/>;
  const activeConditions = appliedConditions(filters);
  if (configuredFilters.requireAllPreferences && (configuredCommutePreference || adjustableEnvironmentKeys.some(key=>configuredFilters[key]))) {
    activeConditions.push({key:'requireAllPreferences',label:'선택 조건 모두 필수'});
  }
  const filterCount = activeConditions.length;
  const resetFilters=(savedOnly=false)=>{clearSearchSession();setDiscoveryRoutes({});setAreaRecheck(null);setDiscoverySelection(null);setDiscoverySubmitted(false);setMinutes('');setCommutePreference(undefined);setFilters({...emptyFilters,savedOnly});setCluster(null);setInMap(false);setPage(1);};
  const scrollToSection=(id:string)=>requestAnimationFrame(()=>{
    const target=document.getElementById(id);
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start'});
  });
  const chooseArea=(area:SelectedArea, checkRoutes=false)=>{
    setDiscoverySelection(area);
    setCluster(null);setInMap(false);setPage(1);setMobileMap(false);
    scrollToSection(checkRoutes?'discovery-results':'homes-workspace');
  };
  const chooseCandidateArea=(area:SelectedArea)=>{
    const matchingHomes=matchingAreas.find(candidate=>candidate.code===area.code)?.homes;
    if(timeLimited && !preferredCommute && matchingHomes?.length===1){
      setAreaRecheck({area,priorityHomeIds,finished:false});
    }
    chooseArea(area,timeLimited);
  };
  const changePath=(next:SearchPath)=>{
    if(next===path)return;
    setPath(next);setDiscoverySelection(null);setDiscoverySubmitted(false);setCluster(null);setInMap(false);setPage(1);
    if(next==='destination')setFilters(f=>({...f,query:'',district:'',legalDong:''}));
  };
  const search=()=>{
    setSelected(null);setMobileMap(false);setPage(1);navigate(modeHashes.listings);
    if(path==='destination' && !discoverySelection){
      if(!discoverySubmitted) setDiscoveryRoutes({});
      setCluster(null);setInMap(false);setDiscoverySubmitted(true);scrollToSection('discovery-results');
    }
    else scrollToSection(timeLimited && discoverySelection ? 'discovery-results' : 'homes-workspace');
  };
  const change=(patch:Partial<Filters>)=>{
    const changesArea='district' in patch || 'legalDong' in patch ||
      (discoverySelection && patch.query !== undefined && searchTargetsDifferentArea(patch.query,discoverySelection.code));
    if(changesArea){setDiscoverySelection(null);setCluster(null);setInMap(false);}
    if(Object.values(patch).includes('prefer')) setSort('default');
    if(selected){setSelected(null);navigate(modeHashes.listings);}
    setFilters(f=>({...f,...patch}));
    setPage(1);
  };
  const widenSpatial=()=>{
    if(inMap)setInMap(false);
    else setCluster(null);
    setPage(1);
    scrollToSection('lp-results');
  };
  const navigate=(hash:string)=>{if(location.hash!==hash)history.pushState(null,'',`${location.pathname}${location.search}${hash}`);};
  const open=(id:string, detailMap=mobileMap)=>{
    if(!selected){
      detailOrigin.current=dialog==='compare'?'compare':mobileMap?'map':'list';
      if(detailOrigin.current==='compare')comparisonScrollLeft.current=document.querySelector<HTMLElement>('[aria-label="관심 매물 비교표"]')?.scrollLeft??comparisonScrollLeft.current;
      browseOrigin.current=detailOrigin.current==='map'?'map':'list';
      previousScroll.current=window.innerWidth>=1100?(resultRef.current?.scrollTop??0):window.scrollY;
      lastTrigger.current=document.activeElement as HTMLElement;
    }
    setFocusRequest(null);
    setSelected(id);
    setMobileMap(detailMap);
    setDialog(null);
    setHovered(null);
    setFocusedPlaceId(null);
    setPlaceCategory('all');
    const detailState={mobileMap:detailMap,placeCategory:'all',focusedPlaceId:null};
    if(selected===id)history.replaceState({...history.state,...detailState},'');
    else history.pushState({...detailState,detailEntry:true,detailMapLayer:false},'',`#listing/${id}`);
  };
  const moveDetail=(step:-1|1)=>{
    const next=results[activeResultIndex+step];
    if(!next)return;
    const trigger=document.querySelector<HTMLElement>(`[data-listing-id="${next.id}"] .browse-open`);
    if(trigger)lastTrigger.current=trigger;
    setSelected(next.id);
    setHovered(null);
    setFocusedPlaceId(null);
    setPlaceCategory('all');
    history.replaceState({...history.state,placeCategory:'all',focusedPlaceId:null},'',`#listing/${next.id}`);
  };
  const restoreBrowsePosition=()=>{
    if(window.innerWidth>=1100){
      document.getElementById('homes-workspace')?.scrollIntoView({block:'start'});
      resultRef.current?.scrollTo({top:previousScroll.current});
    }
    else window.scrollTo({top:previousScroll.current});
    if(lastTrigger.current?.isConnected){lastTrigger.current.focus({preventScroll:true});lastTrigger.current.scrollIntoView({block:'nearest'});}
    else resultRef.current?.querySelector<HTMLElement>('.browse-card .browse-open')?.focus({preventScroll:true});
  };
  const close=()=>{
    const returnToCompare=detailOrigin.current==='compare';
    const canReturnToOrigin=history.state?.detailEntry===true;
    const historySteps=history.state?.detailMapLayer?-2:-1;
    setSelected(null);
    setDialog(null);
    setFocusedPlaceId(null);
    setMobileMap(returnToCompare?false:browseOrigin.current==='map');
    if(canReturnToOrigin){
      history.go(historySteps);
      return;
    }
    history.replaceState(null,'',`${location.pathname}${location.search}${modeHashes.listings}`);
    requestAnimationFrame(restoreBrowsePosition);
  };
  const closeDialog=()=>{
    setDialog(null);
    if(dialog==='compare') {
      navigate(modeHashes.listings);
      if (recheckArea || discoverySelection===initialSearch.regionArea) scrollToSection('homes-workspace');
    }
  };
  const toggleSave=(id:string)=>setFavorites(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
  const toggleActiveSave=()=>{
    if(!active)return;
    const removing=favorites.includes(active.id);
    if(!removing||!filters.savedOnly){toggleSave(active.id);return;}
    const remaining=results.filter(l=>l.id!==active.id);
    setFavorites(v=>v.filter(id=>id!==active.id));
    if(!remaining.length){setNotice('이 조건의 마지막 관심 매물을 해제했어요.');close();return;}
    const next=remaining[Math.min(Math.max(activeResultIndex,0),remaining.length-1)];
    const trigger=document.querySelector<HTMLElement>(`[data-listing-id="${next.id}"] .browse-open`);
    if(trigger)lastTrigger.current=trigger;
    setSelected(next.id);
    setHovered(null);
    setFocusedPlaceId(null);
    setPlaceCategory('all');
    history.replaceState({...history.state,placeCategory:'all',focusedPlaceId:null},'',`#listing/${next.id}`);
    setNotice('관심 매물에서 해제하고 남은 집으로 이동했어요.');
  };
  const toggleCompare=(id:string)=>setComparison(v=>v.includes(id)?v.filter(x=>x!==id):v.length<3?[...v,id]:v);
  const manageFullComparison=()=>{setNotice('기존 매물 하나를 빼면 현재 집을 담을 수 있어요.');requestAnimationFrame(()=>{const tray=document.querySelector<HTMLElement>('.lp-compare-tray');tray?.focus({preventScroll:true});tray?.scrollIntoView({block:'nearest'});});};
  const openCompare=()=>{setSelected(null);setDialog('compare');navigate('#compare');};
  const openFilters=()=>{setDraft({...configuredFilters});setDialog('filters');};
  const openNeighborhoodGuide=()=>setDialog('neighborhood-guide');
  const changeMode=(next:Mode, scrollTarget?:string)=>{
    setMode(next);
    setSelected(null);
    setDialog(null);
    setMobileMap(false);
    const jumpToCriteria=next==='intro' && scrollTarget==='intro-criteria';
    setFocusIntroCriteria(jumpToCriteria);
    setIntroInfoKey(undefined);
    navigate(jumpToCriteria ? introCriteriaHash : modeHashes[next]);
    if(jumpToCriteria) return; // The lazy intro focuses the section after it mounts.
    if(scrollTarget) scrollToSection(scrollTarget);
    else {
      window.scrollTo({top:0});
      requestAnimationFrame(()=>document.getElementById(modeTargets[next])?.focus({preventScroll:true}));
    }
  };
  const viewHomesFromClimateMap=(code:string,name:string)=>{
    const area={code,name};
    const checkCommute=commuteLimit!==null;
    if(path==='destination'){
      if(!discoverySubmitted) setDiscoveryRoutes({});
      setDiscoverySubmitted(true);
      if(checkCommute) setAreaRecheck({area,priorityHomeIds,finished:false});
    }
    changeMode('listings');
    chooseArea(area,checkCommute);
  };
  const applyIntroPreferences=(rules:EnvironmentRules, requireAllPreferences:boolean, commute?:{workplace:Workplace;minutes:string;preference:CommutePreference})=>{
    setFilters(previous=>adjustableEnvironmentKeys.reduce((updated,key)=>({...updated,...applyEnvironmentRule(updated,key,rules[key])}),{...previous,requireAllPreferences}));
    setSort('default');
    setPage(1);
    if(!commute){
      if(configuredCommutePreference){setCommutePreference(undefined);setMinutes('');}
      changeMode('listings',path==='region'||discoverySelection?'lp-results':discovering?'discovery-results':'home-search');
      return;
    }
    const {workplace:destination,minutes:limit,preference}=commute;
    const destinationChanged=destination.lat!==workplace.lat || destination.lon!==workplace.lon;
    if(!discovering || destinationChanged){
      setDiscoveryRoutes({});
    }
    if(destination!==workplace){
      saveWorkplace(destination);
      setWorkplace(destination);
    }
    setMinutes(limit);
    setCommutePreference(preference);
    if(discovering && discoverySelection && !destinationChanged){
      changeMode('listings','lp-results');
      return;
    }
    changePath('destination');
    setDiscoverySelection(null);
    setCluster(null);
    setInMap(false);
    setDiscoverySubmitted(true);
    changeMode('listings','discovery-results');
  };
  const resetQuick = () => {
    clearSearchSession();
    setFilters(previous=>adjustableEnvironmentKeys.reduce<Filters>((updated,key)=>({...updated,...applyEnvironmentRule(updated,key,undefined)}),{...previous,requireAllPreferences:false}));
    setMinutes('');setCommutePreference(undefined);setDiscoveryRoutes({});setAreaRecheck(null);
    setPage(1);setSort('default');setCluster(null);setInMap(false);
  };
  const openCriterion=(key: QuickCriterion)=>{
    setMode('intro');setSelected(null);setDialog(null);setMobileMap(false);
    setFocusIntroCriteria(false);setIntroInfoKey(key);
    navigate('#intro-information/'+key);
  };
  const applyQuick=(rules:EnvironmentRules, limit:string)=>{
    setFilters(previous=>adjustableEnvironmentKeys.reduce((updated,key)=>({...updated,...applyEnvironmentRule(updated,key,rules[key])}),{
      ...previous,requireAllPreferences:previous.requireAllPreferences && (Boolean(limit)||adjustableEnvironmentKeys.some(key=>rules[key])),
    }));
    setSort('default');setPage(1);setMobileMap(false);
    if(limit){
      if(path!=='destination'||!discoverySubmitted){
        setPath('destination');setDiscoverySelection(null);setDiscoveryRoutes({});
        setCluster(null);setInMap(false);
      }
      setMinutes(limit);setCommutePreference(commutePreference??defaultCommuteRequirement);
      setDiscoverySubmitted(true);
      scrollToSection('discovery-results');
    } else {
      setMinutes('');setCommutePreference(undefined);setAreaRecheck(null);
      if(path==='destination'&&!discoverySelection) setDiscoverySubmitted(true);
      scrollToSection('homes-workspace');
    }
  };
  const toggleSavedOnly=()=>{
    const needsHistoryEntry=Boolean(selected||dialog||mode!=='listings');
    setMode('listings');
    setSelected(null);
    setDialog(null);
    setFocusedPlaceId(null);
    setMobileMap(false);
    setDiscoverySelection(null);setPath('region');setDiscoverySubmitted(false);
    setFilters(f=>({...f,savedOnly:!f.savedOnly}));
    scrollToSection(mobileViewport?'lp-results':'homes-workspace');
    setPage(1);
    if(needsHistoryEntry)navigate(modeHashes.listings);
  };
  useEffect(()=>{try{localStorage.setItem(favoriteKey,JSON.stringify(favorites));}catch{/* Session selection still works. */}},[favorites]);
  useEffect(()=>{try{localStorage.setItem(compareKey,JSON.stringify(comparison));}catch{/* Session selection still works. */}},[comparison]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(timer);},[notice]);
  useEffect(()=>{setPage(1);resultRef.current?.scrollTo({top:0});},[filters,sort,cluster]);
  useEffect(()=>{
    const update=()=>{
      const r=routeState();
      setCommuteDraft(null);
      setFocusRequest(null);
      setSelected(r.selected);
      setDialog(r.compare?'compare':null);
      setMode(r.mode);
      setFocusIntroCriteria(r.introCriteria);
      setIntroInfoKey(r.infoKey);
      setMobileMap(r.selected?Boolean(history.state?.mobileMap):browseOrigin.current==='map');
      setPlaceCategory(r.selected?(history.state?.placeCategory??'all'):'all');
      setFocusedPlaceId(r.selected?(history.state?.focusedPlaceId??null):null);
      if(r.compare)requestAnimationFrame(()=>document.querySelector<HTMLElement>('[aria-label="관심 매물 비교표"]')?.focus({preventScroll:true}));
      else if(r.selected && !history.state?.mobileMap && history.state?.focusedPlaceId)requestAnimationFrame(()=>Array.from(document.querySelectorAll<HTMLElement>('[data-place-id]')).find(node=>node.dataset.placeId===history.state.focusedPlaceId)?.focus({preventScroll:true}));
      else if(!r.selected && r.mode==='listings')requestAnimationFrame(restoreBrowsePosition);
    };
    window.addEventListener('hashchange',update);
    window.addEventListener('popstate',update);
    return()=>{window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update);};
  },[]);
  useEffect(()=>{if(!selected||dialog||commuteDraft)return;const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close();};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[selected,dialog,commuteDraft]);
  const hasFilters = !!discoverySelection || !!filters.district || filterCount > 0 || !!filters.query || !!filters.legalDong || filters.category !== '전체' || filters.savedOnly || inMap || !!cluster;
  const emptyWithSaved = filters.savedOnly && !favorites.length;
  const emptyWithQuery = !emptyWithSaved && !!filters.query.trim();
  const emptyWithDetails = !emptyWithSaved && !emptyWithQuery && filterCount>0;
  const emptyWithSpatial = !results.length && eligible.length > 0 && !!(cluster || inMap);
  const clearMapScope=()=>{setCluster(null);setInMap(false);setPage(1);};
  const mapScopeLabel = [cluster?.label, inMap ? '현재 지도 범위' : null].filter(Boolean).join(' · ');
  const resultArea = cluster?.label || discoverySelection?.name || filters.legalDong || filters.district || '성남시';
  const mapAreaName = discoverySelection?.name || filters.legalDong;
  const destinationAction = discoverySelection ? discoverySelection.name+' 매물 보기' : '동네 후보 찾기';
  const spatialResultLabel = cluster && inMap ? `${cluster.label} · 현재 지도 안의 매물` : cluster ? `${cluster.label} 매물` : '현재 지도 안의 매물';
  const draftResultCount=dialog==='filters' && path==='region' ? filterListings(listings,draft,favorites,workplace).filter(l=>(!discoverySelection||l.adminDongCode===discoverySelection.code)&&withinMapSearch(l,cluster,inMap ? bounds : null)).length : 0;
  const showHomes = true;
  const changeMinutes=(value:string)=>{
    setMinutes(value);
    if(!value){setCommutePreference(undefined);finishAreaRecheck();}
    setPage(1);
  };
  const checkingAreaRoutes = !!recheckBatch?.length && !preferredCommute && !results.length;
  const emptyWithTimeLimit = timeLimited && !preferredCommute && discoverySelection && !eligible.length &&
    baseEligible.some(home=>home.adminDongCode===discoverySelection.code && home.dongMatchStatus==='matched');
  const canRestoreIndividualPreferences = configuredFilters.requireAllPreferences &&
    (configuredCommutePreference?.required === false || adjustableEnvironmentKeys.some(key=>configuredFilters[key]==='prefer'));
  const restoreIndividualPreferences = ()=>change({requireAllPreferences:false});
  const inCurrentSearch = (home:Listing) => (!discoverySelection || home.adminDongCode===discoverySelection.code) && withinMapSearch(home,cluster,inMap ? bounds : null);
  const hasScopedResults = (patch:Partial<Filters>) =>
    filterListings(listings,{...configuredFilters,...patch},favorites,workplace).some(inCurrentSearch);
  const emptyWithAllPreferences = mode==='listings' && !results.length && !emptyWithSpatial && canRestoreIndividualPreferences &&
    hasScopedResults({requireAllPreferences:false});
  const relaxedPreferences: Partial<Filters> = {};
  if (mode==='listings' && !results.length && !emptyWithSpatial && !emptyWithAllPreferences && !emptyWithTimeLimit) {
    const required = adjustableEnvironmentKeys.filter(key => filters[key] === true);
    const single = required.length > 1 && !configuredFilters.requireAllPreferences
      ? required.sort((a,b) => environmentPreferenceFor(filters,a).importance - environmentPreferenceFor(filters,b).importance)
        .find(key => hasScopedResults({[key]:'prefer'}))
      : undefined;
    for (const key of single ? [single] : required) relaxedPreferences[key]='prefer';
  }
  const relaxedCriteriaTitles = adjustableEnvironmentKeys.filter(key => relaxedPreferences[key]).map(key => adjustableEnvironment[key].title).join(', ');
  const emptyWithPreferences = !!relaxedCriteriaTitles && hasScopedResults({...relaxedPreferences,requireAllPreferences:false});
  const relaxPreferences = ()=>{
    change({...relaxedPreferences,requireAllPreferences:false});
    scrollToSection(showHomes?'lp-results':'discovery-results');
  };
  const relaxingEnvironment = relaxedPreferences.lowEnergy || relaxedPreferences.mildHeat || relaxedPreferences.neighborhoodZoning;
  const relaxedCriteriaLabel = relaxingEnvironment ? '생활환경 조건' : '거리 기준';
  const heatCondition = filters.mildHeat
    ? `${filters.mildHeat === true ? '필수' : '선호'} · ${formatEnvironmentLimit('mildHeat', environmentPreferenceFor(filters,'mildHeat'))}`
    : undefined;
  const zoningPreference = filters.neighborhoodZoning ? environmentPreferenceFor(filters, 'neighborhoodZoning') : undefined;
  const zoning = zoningPreference ? {
    type: zoningPreference.zone ?? defaultZoningType,
    condition: `${filters.neighborhoodZoning === true ? '필수' : '선호'} · ${formatEnvironmentLimit('neighborhoodZoning', zoningPreference)}`,
  } : undefined;
  const usePreferenceSort = hasEnvironmentPreferences(filters) || (timeLimited && !!discoverySelection && preferredCommute);
  return <div className="lp-app">
    <a className="skip-to" href={`#${modeTargets[mode]}`} onClick={event=>{
      event.preventDefault();
      setMobileMap(false);
      requestAnimationFrame(()=>{
        const target=document.getElementById(active?'home-heading':mode==='listings'&&!showHomes?(discoverySubmitted?'discovery-results':'home-search'):modeTargets[mode]);
        target?.focus();
      });
    }}>{mode==='listings'&&!active?'검색 결과 바로가기':'본문 바로가기'}</a>
    <header className="lp-header">
      <button className="lp-brand" onClick={()=>{changeMode('listings');setPath('region');resetFilters();}} aria-label="취향세권 처음으로"><img className="mentor-brand-mark" src="/brand/mentor-house.svg" width={42} height={42} alt="" /><span className="lp-brand-name">취향세권</span></button>
      <nav className="browse-navigation" aria-label="탐색 메뉴">
        <button aria-current={mode==='listings'?'page':undefined} onClick={()=>changeMode('listings')}><MapPinned size={17}/>집 찾기</button>
        <button aria-current={mode==='neighborhood'?'page':undefined} onClick={()=>changeMode('neighborhood')}><Compass size={17}/>{neighborhoodLabel}</button>
        <button className="browse-intro-tab" aria-current={mode==='intro'?'page':undefined} onClick={()=>changeMode('intro')}><BookOpen size={17}/>서비스 소개</button>
      </nav>
      <nav className="lp-header-actions" aria-label="주 메뉴">
        <button className="commute-open" onClick={openWorkplace} aria-label="학교·직장 설정" title={`학교·직장 설정 · ${workplace.name}`}><BriefcaseBusiness size={17}/><span>학교·직장</span></button>
        <button className="lp-header-saved" aria-label={`관심 매물 ${favorites.length}개`} aria-pressed={mode==='listings'&&filters.savedOnly} onClick={toggleSavedOnly}><Heart size={17}/><span>관심 매물</span>{favorites.length>0&&<b>{favorites.length}</b>}</button>
        {mobileViewport && mode !== 'intro' && <span ref={setChatLauncherHost} className="mobile-chat-slot"/>}
        <button className="lp-help" onClick={()=>setDialog('guide')} aria-label="자료 안내"><CircleHelp size={20}/></button>
      </nav>
    </header>
    {mode==='intro' ? <main id="lp-intro" tabIndex={-1} aria-label="서비스 소개">
      <Suspense fallback={<div className="lp-empty">서비스 소개를 불러오는 중이에요.</div>}>
        <ServiceIntro focusCriteria={focusIntroCriteria} focusCriterion={introInfoKey} onBrowse={()=>changeMode('listings','home-search')} onApply={applyIntroPreferences}
          workplace={workplace} initialMinutes={minutes} initialPreference={configuredCommutePreference} departure={times.outbound}
          initialRules={selectedEnvironmentRules(configuredFilters)} initialRequireAll={configuredFilters.requireAllPreferences} environmentCandidates={introEnvironmentCandidates}/>
      </Suspense>
    </main> : mode==='neighborhood'?<div className="lp-neighborhood" id="lp-neighborhood" tabIndex={-1}><Suspense fallback={<div className="lp-empty">동네 지도를 불러오는 중이에요.</div>}>
      <NeighborhoodExplorer workplace={workplace} initialDistrict={filters.district||'전체'} homeCounts={homeCounts}
        checkCommute={commuteLimit!==null} onViewHomes={viewHomesFromClimateMap}/>
    </Suspense></div>:<>
      {!active && !mobileMap && <HomeSearch path={path} changePath={changePath} filters={configuredFilters} update={change}
        selectedArea={mapScopeLabel || discoverySelection?.name} clearArea={mapScopeLabel ? clearMapScope : ()=>setDiscoverySelection(null)} minutes={configuredCommutePreference ? minutes : ''} departure={times.outbound} search={search}
        applyQuick={applyQuick} resetQuick={resetQuick} openCriterion={openCriterion}
        submitLabel={path==='destination'?destinationAction:'매물 검색'} openMore={openFilters} openPreferences={()=>changeMode('intro','intro-criteria')}/>}
      {discovering && <div hidden={!!active || mobileMap}>
        <DiscoveryResults key={times.outbound} areas={areas} matching={matchingAreas} routes={discoveryRoutes} setRoutes={setDiscoveryRoutes} filters={filters} workplace={workplace}
          recheckBatch={recheckBatch} onRecheckFinished={finishAreaRecheck}
          minutes={minutes} selectedArea={discoverySelection} commutePreference={activeCommutePreference} departure={times.outbound}
          onChoose={chooseCandidateArea} onClearTime={()=>{changeMinutes('');if(discoverySelection)scrollToSection('homes-workspace');}}
          onRelaxEnvironment={!discoverySelection && emptyWithPreferences ? relaxPreferences : undefined}
          onRestoreIndividualPreferences={!discoverySelection && canRestoreIndividualPreferences ? restoreIndividualPreferences : undefined}/></div>}
      {showHomes && <main id="homes-workspace" tabIndex={-1} className={`lp-main ${mobileMap?'is-map-view':''} ${active?'is-detail-view':''} ${active && browseOrigin.current==='list'?'from-list':''}`}>
        {active&&<HomeDetails key={active.id} listing={active} commute={{workplace,times,pair:routes[active.id],onSettings:openWorkplace,retry,retryBlocked}} comparison={livingComparison([active])} photo={<ListingPhoto listing={active} large/>} places={nearbyPlaces} liveResults={liveNearby.results} onRetryNearby={liveNearby.retry} category={placeCategory} focusedPlace={focusedPlace} onCategory={chooseCategory} onPlace={choosePlace} onClose={close} onMap={()=>{setFocusedPlaceId(null);setFocusRequest({listingId:active.id,target:'home'});showMap();}} resultPosition={activeResultIndex>=0?activeResultIndex+1:undefined} resultCount={activeResultIndex>=0?results.length:undefined} onPrevious={activeResultIndex>0?()=>moveDetail(-1):undefined} onNext={activeResultIndex>=0&&activeResultIndex<results.length-1?()=>moveDetail(1):undefined} saved={favorites.includes(active.id)} compared={comparison.includes(active.id)} full={comparison.length===3} onSave={toggleActiveSave} onCompare={()=>toggleCompare(active.id)} onManageCompare={manageFullComparison} onNeighborhoodGuide={openNeighborhoodGuide} notify={setNotice}/>}
        <section inert={!!active} className="lp-results-panel" id="lp-results" tabIndex={-1} aria-label="월세 검색 결과">
          <h2 className="browse-results-summary" aria-live="polite" aria-atomic="true">{filters.savedOnly?'관심 매물':timeLimited&&!discoverySelection&&!preferredCommute?'내 조건에 맞는 월세':resultArea+' 월세'} <b>{results.length.toLocaleString()}건</b></h2>
          <div className="browse-sort">
            {mobileViewport && !mobileMap && <button type="button" className="mobile-map-inline" onClick={showMap}><Map size={15} aria-hidden="true"/>지도</button>}
            <select aria-label="주택 유형" value={filters.category} onChange={e=>change({category:e.target.value as Category})}>{listingCategories.map(c=><option key={c} value={c}>{c==='전체'?'모든 주택 유형':c}</option>)}</select>
            {hasFilters && <button onClick={()=>resetFilters()}>초기화</button>}
            <select aria-label="매물 정렬" value={sort} onChange={e=>setSort(e.target.value as Sort)}>
              <option value="default">{usePreferenceSort?'내 선호 조건순':'기본 순'}</option><option value="price">보증금 낮은 순</option><option value="monthly">월세+관리비 낮은 순</option><option value="area">면적 넓은 순</option><option value="park">공원 가까운 순</option>
            </select>
          </div>
          {(filterCount > 0 || timeLimited) && <div className="browse-condition-chips" role="group" aria-label="적용한 상세 조건">
            {timeLimited && <button type="button" onClick={()=>changeMinutes('')} aria-label="출퇴근 조건 해제">출퇴근 편도 {minutes}분 이내{preferredCommute ? ' · 선호' : ''}<X size={12}/></button>}
            {activeConditions.map(({ key, label }) => <button key={key} onClick={()=>change(clearCondition(key,configuredFilters))}
              aria-label={key==='requireAllPreferences'?'전체 필수 적용 해제':label+' 조건 해제'}>{label}<X size={12}/></button>)}
          </div>}
          {discoverySelection && <div className="lp-selection-note"><span>{discoverySelection.name} · 선택한 동네
            {timeLimited && <small className="commute-context">{times.outbound} 출발 · {workplace.name}까지 편도 {minutes}분 이내{preferredCommute ? ' 선호' : ''}</small>}
          </span><button onClick={()=>{setDiscoverySelection(null);if(path==='destination')scrollToSection(discoverySubmitted?'discovery-results':'home-search');}}><X size={14}/>{path==='destination'?'동네 다시 선택':'전체 위치'}</button></div>}
          {(cluster||inMap)&&<div className="lp-selection-note">{spatialResultLabel}<button onClick={clearMapScope}><X size={14}/>전체 위치</button></div>}
          <div className="lp-list" ref={resultRef}>
            {visible.map(l=><ListingCard key={l.id} listing={l} filters={filters}
              outbound={timeLimited ? verifiedRoute(discoveryRoutes[l.id]) : undefined}
              preferredCommuteLimit={timeLimited && preferredCommute ? Number(minutes) : undefined}
              saved={favorites.includes(l.id)} compared={comparison.includes(l.id)} full={comparison.length===3} onSave={()=>toggleSave(l.id)} onCompare={()=>toggleCompare(l.id)} onOpen={()=>open(l.id)} onHover={setHovered}/>)}
            {emptyWithSpatial ? <div className="lp-empty"><MapPin size={32}/><h3>현재 지도 범위에 맞는 집이 없어요</h3>
              <p>같은 검색 조건으로 지도 범위를 넓혀보세요.</p>
              <button onClick={widenSpatial}>지도 범위 넓히기</button></div>
            : checkingAreaRoutes ? <div className="lp-empty" role="status"><Clock3 size={32}/><h3>{discoverySelection?.name}의 이동 시간을 다시 확인하고 있어요</h3>
              <p>확인된 매물부터 보여드려요.</p></div>
            : emptyWithAllPreferences ? <div className="lp-empty"><Search size={32}/><h3>선택한 조건을 모두 충족한 집이 없어요</h3>
              <p>예산은 유지하고, 항목별 선호·필수 설정으로 돌아가 보세요.</p>
              <button onClick={restoreIndividualPreferences}>항목별 설정으로 돌아가기</button></div>
            : emptyWithTimeLimit ? <div className="lp-empty"><Clock3 size={32}/><h3>편도 {minutes}분 이내로 확인된 집이 없어요</h3>
              <p>{discoverySelection.name}에서 확인한 경로를 기준으로 한 결과예요.</p>
              <button onClick={()=>scrollToSection('commute-limit')}>이동 가능 시간 조정</button></div>
            : emptyWithPreferences ? <div className="lp-empty"><Search size={32}/><h3>필수 {relaxingEnvironment ? '생활환경 조건' : '거리 조건'}을 모두 충족한 집이 없어요</h3>
              <p>현재 지역과 예산 안에서 {relaxedCriteriaTitles} 조건을 선호로 바꿔 다시 비교해 보세요.</p>
              <button onClick={relaxPreferences}>{relaxedCriteriaLabel}을 선호로 바꾸기</button></div>
            : timeLimited&&!discoverySelection&&!results.length ? <div className="lp-empty"><Clock3 size={32}/><h3>아직 이동 조건을 충족한 매물이 확인되지 않았어요</h3><p>위 동네 후보에서 경로를 더 확인하거나 이동 시간을 조정해 보세요.</p></div>
            : !results.length&&<div className="lp-empty">
              <Search size={32}/><h3>{emptyWithSaved?'관심 매물을 저장해 보세요':'조건에 맞는 월세가 없어요'}</h3>
              <p>{emptyWithSaved?'매물의 하트를 누르면 여기에 모아볼 수 있어요.':emptyWithQuery?'검색어를 지우고 다른 조건으로 찾아보세요.':emptyWithDetails?'예산과 필수 조건을 확인하고 조정할 항목을 골라 보세요.':'예산이나 면적, 지역 범위를 넓혀보세요.'}</p>
              <button onClick={()=>{
                if(emptyWithQuery){change({query:''});scrollToSection('lp-results');}
                else if(emptyWithDetails)openFilters();
                else resetFilters(filters.savedOnly&&favorites.length>0);
              }}>
                {emptyWithQuery?'검색어만 지우기':emptyWithDetails?'조건 조정하기':filters.savedOnly&&favorites.length>0?'관심 매물 전체 보기':'전체 월세 보기'}
              </button></div>}
            {visible.length<results.length&&<button className="lp-load-more" onClick={()=>setPage(p=>p+1)}>월세 더 보기<ChevronDown size={17}/><span>{visible.length} / {results.length}</span></button>}
            <footer className="lp-list-footer"><House size={19}/><strong>성남시 월세 매물</strong><p>예시 자료 · 실제 계약 정보 아님</p><button onClick={()=>setDialog('guide')}>자료 안내<ArrowUpRight size={13}/></button></footer>
          </div>
        </section>
        <section ref={mapPanelRef} tabIndex={-1} className={`lp-map-panel${mapPreview?' is-preview':''}`} aria-label={mapPreview?'성남 매물 지도 미리보기':active?'선택한 집과 주변 정보 지도':'지도에서 월세 찾기'}><div className="lp-map-interactions" inert={mapPreview}><div className="lp-map-topline"><span><MapPin size={15}/>{active?`${active.legalDong} · 선택한 집 주변`:`경기도 성남시${filters.district?' › '+filters.district:''}${mapAreaName?' › '+mapAreaName:''}`}</span><span className="service-area-key" title="현재 자료는 성남시 매물만 포함합니다.">성남시 밖 자료 없음</span>{active?<button className="lp-map-exit" onClick={close}>전체 매물<X size={14}/></button>:<label><input type="checkbox" checked={inMap} onChange={e=>{setInMap(e.target.checked);setPage(1);}}/>지도 안의 매물만</label>}</div><PropertyMap workplace={workplace} listings={eligible} markerListings={inMap && !active ? scopedListings : undefined} heatCondition={heatCondition} zoning={zoning} preserveViewport={!!cluster || inMap} selectedId={selected??hovered} activeListing={active} nearbyPlaces={nearbyPlaces} placeCategory={placeCategory} focusedPlace={focusedPlace} focusRequest={focusRequest} onFocusHandled={()=>setFocusRequest(null)} onPlace={choosePlace} onCategory={chooseCategory} onClearPlace={()=>setFocusedPlaceId(null)} onSelect={open} onCluster={selection=>{if(selected)close();setCluster(selection);setPage(1);}} onBounds={setBounds} onNeighborhoodGuide={openNeighborhoodGuide}/></div>{mapPreview && <button type="button" className="lp-map-preview-open" onClick={showMap}><span><Map size={16}/>지도 열기</span></button>}</section>
      </main>}
      {showHomes && mobileMap && <div className="lp-mobile-view"><button onClick={()=>switchMobileView(!mobileMap)}>{mobileMap?<List size={17}/>:<Map size={17}/>}
        {active ? mobileMap?'매물 정보 보기':'주변 지도 보기' : mobileMap?'목록 보기':'지도 보기'}
        {!active && <span>{results.length}</span>}
      </button></div>}
    </>}
    {comparison.length>0&&mode==='listings'&&<aside className="lp-compare-tray" aria-label="선택한 비교 매물" tabIndex={-1}>
      <div className="lp-tray-heading"><Columns3 size={18}/><b>매물 비교</b><span>{comparison.length} / 3</span></div>
      <div className="lp-tray-items">{compareEntries.map(l=>{
        const alert = comparisonBudgetAlert(l, filters);
        const total = monthlyTotal(l);
        const outbound = commuteLimit !== null && l.dongMatchStatus === 'matched'
          ? verifiedRoute(currentDiscoveryRoutes?.[l.id]) ?? getTransitRoute.cached(l, workplace, times.outbound)
          : undefined;
        const remaining = remainingCommuteMinutes(outbound, commuteLimit);
        const timeAlert = remaining === null ? '시간 확인 필요' : remaining < 0 ? preferredCommute ? '선호 시간 초과' : '이동 시간 초과' : null;
        return <div key={l.id}><button onClick={()=>open(l.id)}>
          <span>{l.legalDong}</span><strong>{total===null?'월 합계 미확인':'월 합계 '+money(total)+'만원'}</strong>
          {alert && <span className="comparison-budget-alert">{alert}</span>}
          {commuteLimit !== null && timeAlert && <span className="comparison-time-alert">{timeAlert}</span>}
        </button><button aria-label={`${l.title} 비교에서 제외`} onClick={()=>toggleCompare(l.id)}><X size={14}/></button></div>;
      })}</div>
      <button className="lp-primary" onClick={openCompare}>비교하기</button>
    </aside>}

    {dialog==='compare'&&<Modal title="관심 매물 비교" close={closeDialog} wide><ListingComparison filters={filters} commuteLimit={commuteLimit}
      commutePreference={activeCommutePreference} routes={routes} retryOutbound={retryOutbound} retryBlocked={retryBlocked} times={times} workplace={workplace}
      renderPhoto={l=><ListingPhoto listing={l}/>} entries={compareEntries} remove={toggleCompare} open={open} scrollLeft={comparisonScrollLeft.current}>{livingComparison(compareEntries)}</ListingComparison></Modal>}
    {dialog==='filters'&&<Modal title="매물 상세 조건" close={closeDialog}><form onSubmit={e=>{
      e.preventDefault();setFilters(draft);if(hasEnvironmentPreferences(draft))setSort('default');
      setDialog(null);search();
    }}>
      <div className="lp-filter-body"><h3>예산과 공간</h3><p className="lp-filter-intro">보증금·월세와 관리비 합계·면적 범위를 설정하세요.</p><BudgetFields value={draft} change={patch=>setDraft(f=>({...f,...patch}))}/><p className="lp-note">월 예산을 지정하면 관리비 포함 여부나 합계를 확인할 수 있는 매물만 보여요. 면적은 원문 표기 기준이며 전용·공급 구분은 미확인입니다.</p><EnvironmentFilters value={draft} workplaceName={workplace.name} includesCommute={!!configuredCommutePreference} change={patch=>setDraft(f=>({...f,...patch}))}/></div>
      <footer className="lp-filter-footer"><button type="button" onClick={()=>setDraft(f=>({...f,...emptyDetailFilters}))}>조건 초기화</button><button type="submit" className="lp-primary">{path==='destination'?destinationAction:`월세 ${draftResultCount}개 보기`}</button></footer>
    </form></Modal>}
    {dialog==='guide'&&<Modal title="매물·주변 정보 안내" close={closeDialog} wide>
      <div className="lp-guide">
        <div className="lp-guide-lead"><Info size={23}/><p>비아파트 월세 <b>{listings.length}건</b>을 비교할 수 있어요. 계약 가능 여부는 매물 원문에서 확인하세요.</p></div>
        <p>월세와 관리비를 모두 확인할 수 있는 매물에 합계를 표시해요. 대표 사진이 있는 매물은 {catalogPhotoCount}건이에요.</p>
        {listingMetadata.coordinateRegionMismatchCount > 0 && <p>광고 지역과 좌표의 구가 다른 {listingMetadata.coordinateRegionMismatchCount}건은 생활환경 자료 연결을 보류했어요.</p>}
        <p>주변 장소까지의 도보 시간은 직선거리를 분속 75m로 환산한 예상치예요. 에너지 비용은 행정동 단위 참고값이에요.</p>
        <p>생활시설은 선택한 매물 위치를 기준으로 카카오 장소 검색에서 반경 1km 안의 지하철·편의점·대형마트·병원·약국·카페를 종류별 최대 5곳 확인해요.</p>
        <SourceGuide/>
      </div>
    </Modal>}
    {dialog==='neighborhood-guide'&&<Modal title="동네 지표와 데이터 안내" close={closeDialog} wide><div className="lp-neighborhood-guide"><SourceGuide/></div></Modal>}
    {commuteDraft && <Modal title="학교·직장과 출발 시각" close={()=>setCommuteDraft(null)}>
      <div className="commute-settings"><WorkplacePicker workplace={commuteDraft.workplace} onChange={place=>setCommuteDraft({...commuteDraft,workplace:place})}/>
        <div className="commute-times">{(['outbound','inbound'] as const).map(direction=><label key={direction}>{direction==='outbound'?'집에서 출발':'목적지에서 출발'}
          <input type="time" required value={commuteDraft.times[direction]}
            onChange={event=>setCommuteDraft({...commuteDraft,times:{...commuteDraft.times,[direction]:event.currentTarget.value}})}/>
        </label>)}</div>
        <p className="lp-home-note">목적지·출발 시각은 이 기기에 저장됩니다.</p>
      </div><footer className="lp-filter-footer"><button type="button" className="lp-primary" disabled={!validCommuteDraft} onClick={applyCommuteSettings}>완료</button></footer>
    </Modal>}
    <Suspense fallback={null}><ListingChat launcherHost={mobileViewport ? chatLauncherHost : null} workplace={workplace} onOpenListing={id=>{
      if (!listingIds.has(id)) return;
      setMode('listings');
      const mobile=window.matchMedia('(max-width:1099px)').matches;
      open(id, mobile);
      setFocusRequest({listingId:id,target:'recommendation'});
      requestAnimationFrame(()=>{
        if(mobile)window.scrollTo({top:0});
        mapPanelRef.current?.focus({preventScroll:true});
      });
    }}/></Suspense>
    {notice&&<div className="lp-toast" role="status"><Check size={17}/>{notice}</div>}
  </div>;
}

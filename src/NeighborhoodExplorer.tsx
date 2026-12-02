import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  CircleHelp,
  Columns3,
  House,
  Layers3,
  List,
  Map,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import DongMap, { CommuteHomes } from './DongMap';
import { CultureBasis, CulturePicker, CultureValue } from './CultureAccess';
import { cultureFacilityLabel, type CultureFacility } from './culture-access';
import { layerLabel, layerValue, mapMetrics, summarizeCommutes, type MapMetric, type DongCommute } from './dong-layers';
import { defaultWorkplace, type Workplace } from './workplace';
import { dongs, districts, snapshotDate, type Dong } from './dong-data';
import { neighborhoodRankHint } from './NeighborhoodGuide';
import {
  DongDetail,
  energyReason,
  entertainmentLabel,
  metricValue,
  number,
  percent,
  overview,
  SourceGuide,
} from './DongDetails';

const allIds = new Set(dongs.map((d) => d.climate_emd_code));
const comparisonKey = 'wonhomes:admin-dong:comparison:v1';
const favoritesKey = 'wonhomes:admin-dong:favorites:v1';
function readIds(key: string, limit = dongs.length): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored)
      ? [...new Set(stored.filter((s): s is string => typeof s === 'string' && allIds.has(s)))].slice(
          0,
          limit,
        )
      : [];
  } catch {
    return [];
  }
}
function Dialog({
  title,
  context,
  close,
  children,
  wide = false,
}: {
  title: string;
  context?: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const dismiss = () => { ref.current?.close(); close(); };
  return (
    <dialog
      ref={ref}
      className={`wh-dialog ${wide ? 'wide' : ''}`}
      aria-labelledby="dialog-heading"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const rect = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            dismiss();
        }
      }}
    >
      <header>
        {context && <span className="eyeline">{context}</span>}
        <h2 id="dialog-heading">{title}</h2>
        <button type="button" className="icon-btn modal-close" onClick={dismiss} aria-label="닫기">
          <X size={20} />
        </button>
      </header>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
function Compare({ entries, workplace, commutes, change, facility, onFacilityChange }: {
  entries: Dong[]; workplace: Workplace; commutes: ReadonlyMap<string, DongCommute>; change: (id: string) => void;
  facility: CultureFacility; onFacilityChange: (value: CultureFacility) => void;
}) {
  const rows: { name: string; render: (d: Dong) => ReactNode }[] = [
    { name: '출퇴근 편의 · ' + workplace.name + '까지', render: d => {
      const stats = commutes.get(d.climate_emd_code);
      return stats ? `직선 ${number(stats.medianKm)}km · 매물 ${stats.homes.length}개 중앙값` : '해당 매물 없음';
    } },
    { name: '공원', render: d => `${metricValue(d,'park')} · ${d.metrics.park.percentile.tie_count > 1 ? '공동 ' : ''}${d.metrics.park.percentile.better_count + 1}위` },
    { name: '공원·조성녹지 면적 비중', render: d => percent(d.metrics.park.mapped_created_green_pct) },
    { name: '문화·여가 접근성 · ' + cultureFacilityLabel(facility), render: d => <CultureValue dong={d} facility={facility}/> },
    { name: '에너지 부담 · 33㎡ 추정 비용', render: d => d.metrics.energy.value === null ? energyReason(d) : metricValue(d,'energy') },
    { name: `${mapMetrics.heat.name} · 10등급 면적 비율`, render: d => `${metricValue(d,'heat')} · ${d.metrics.heat.percentile.tie_count > 1 ? '공동 ' : ''}${d.metrics.heat.percentile.better_count + 1}위` },
    { name: `${mapMetrics.neighborhood.name} · 용도지역`, render: d => `주거지역 ${layerLabel(layerValue(d, 'residential'), 'residential')} · 상업지역 ${layerLabel(layerValue(d, 'commercial'), 'commercial')}` },
    { name: '카드 업종 기록 · 유흥주점', render: entertainmentLabel },

  ];
  return (
    <div className="wh-compare">
      <p>최대 세 동의 생활환경을 나란히 볼 수 있어요.</p>
      <div className="compare-controls">
        {entries.map((d) => (
          <button
            key={d.climate_emd_code}
            onClick={() => change(d.climate_emd_code)}
            aria-label={`${d.dong} 비교에서 제외`}
          >
            {d.dong}
            <X size={15} />
          </button>
        ))}
        {entries.length < 3 && (
          <select
            aria-label="비교할 행정동 추가"
            value=""
            onChange={(e) => e.target.value && change(e.target.value)}
          >
            <option value="">+ 비교할 행정동 선택</option>
            {districts.map((dist) => (
              <optgroup label={dist} key={dist}>
                {dongs
                  .filter((d) => d.district === dist && !entries.includes(d))
                  .map((d) => (
                    <option key={d.climate_emd_code} value={d.climate_emd_code}>
                      {d.dong}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      {entries.length > 0 ? (
        <>
          <div className="culture-access">
            <strong>문화·여가 접근성</strong>
            <CulturePicker facility={facility} onChange={onFacilityChange}/>
            <CultureBasis facility={facility}/>
          </div>
          <div className="compare-scroll" tabIndex={0} role="region" aria-label="행정동 비교표">
            <table>
              <thead>
                <tr>
                  <th scope="col">생활환경 지표</th>
                  {entries.map((d) => (
                    <th key={d.climate_emd_code} scope="col">
                      <small>{d.district}</small>
                      {d.dong}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    {entries.map((d) => (
                      <td key={d.climate_emd_code}>{row.render(d)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="compare-note">
            {neighborhoodRankHint} 에너지 비용은 같은 면적에 고정 요금을 적용한 시나리오예요.
          </p>
        </>
      ) : (
        <div className="compare-empty">
          <Columns3 />
          <h3>비교할 동을 선택하세요</h3>
          <p>위 목록에서 행정동을 추가하면 항목별 수치가 표시돼요.</p>
        </div>
      )}
    </div>
  );
}

type Pane = 'list' | 'map' | 'detail';
type NeighborhoodBrowseState = {
  query: string; district: string; selectedId: string; metric: MapMetric;
  pane: Pane; favoritesOnly: boolean; sort: string; facility?: CultureFacility;
};
interface ExplorerProps {
  initialDistrict?: string;
  workplace?: Workplace;
  homeCounts?: ReadonlyMap<string, number>;
  checkCommute?: boolean;
  onViewHomes?: (code: string, name: string) => void;
}
export default function NeighborhoodExplorer({ initialDistrict = '전체', workplace = defaultWorkplace, homeCounts, checkCommute = false, onViewHomes }: ExplorerProps) {
  const [previous] = useState<NeighborhoodBrowseState | undefined>(() => history.state?.neighborhoodBrowse);
  const [query, setQuery] = useState(previous?.query ?? '');
  const [district, setDistrict] = useState(previous?.district ?? initialDistrict);
  const [selectedId, setSelectedId] = useState(() => previous?.selectedId ??
    dongs.find(d => (initialDistrict === '전체' || d.district === initialDistrict) && (homeCounts?.get(d.climate_emd_code) ?? 0) > 0)?.climate_emd_code ??
    dongs[0]?.climate_emd_code ?? '');
  const [metric, setMetric] = useState<MapMetric>(previous?.metric ?? 'park');
  const [facility, setFacility] = useState<CultureFacility>(previous?.facility ?? 'library');
  const commutes = useMemo(() => summarizeCommutes(workplace), [workplace]);
  const [pane, setPane] = useState<Pane>(previous?.pane ?? 'map');
  const [dialog, setDialog] = useState<'compare' | 'source' | 'detail' | null>(null);
  const [comparison, setComparison] = useState(() => readIds(comparisonKey, 3));
  const [favorites, setFavorites] = useState(() => readIds(favoritesKey));
  const [favoritesOnly, setFavoritesOnly] = useState(previous?.favoritesOnly ?? false);
  const [sort, setSort] = useState(previous?.sort ?? 'code');
  const cleaned = query.normalize('NFC').replace(/\s/g, '');
  const visible = dongs.filter(
    (d) =>
      (!favoritesOnly || favorites.includes(d.climate_emd_code)) &&
      (district === '전체' || d.district === district) &&
      `성남시${d.district}${d.dong}`.includes(cleaned),
  );
  if (sort === 'name') visible.sort((a, b) => a.dong.localeCompare(b.dong, 'ko', { numeric: true }));
  const dongList = useRef<HTMLDivElement>(null);
  const current = visible.find((d) => d.climate_emd_code === selectedId) ?? visible[0];
  useEffect(() => {
    const list = dongList.current;
    const row = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !row || !list.clientHeight) return;
    const frame = list.getBoundingClientRect();
    const selected = row.getBoundingClientRect();
    if (selected.top < frame.top || selected.bottom > frame.bottom)
      list.scrollTop += (selected.top + selected.bottom - frame.top - frame.bottom) / 2;
  }, [current?.climate_emd_code, pane, sort, query, district, favoritesOnly]);
  const homeCount = current && homeCounts ? homeCounts.get(current.climate_emd_code) ?? 0 : undefined;
  const homesAction = current && onViewHomes && (
    <button type="button" className="dong-view-homes" disabled={homeCount === 0}
      onClick={() => {
        const neighborhoodBrowse: NeighborhoodBrowseState = {
          query, district, selectedId: current.climate_emd_code, metric, pane, favoritesOnly, sort, facility,
        };
        // The housing results get their own history entry. Back restores this view.
        history.replaceState({ ...history.state, neighborhoodBrowse }, '');
        onViewHomes(current.climate_emd_code, current.dong);
      }}>
      <House size={16} aria-hidden="true" />
      {homeCount === 0 ? '조건에 맞는 매물 없음'
        : checkCommute ? `${current.dong} 이동 시간 확인`
        : `${current.dong} 매물${homeCount === undefined ? '' : ` ${homeCount}개`} 보기`}
    </button>
  );
  const ids = visible.map((d) => d.climate_emd_code);
  const selectedForCompare = current && comparison.includes(current.climate_emd_code);
  function select(id: string) {
    setSelectedId(id);
    setPane('detail');
  }
  function toggleCompare(id: string) {
    setComparison((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : prev.length < 3 ? [...prev, id] : prev,
    );
  }
  useEffect(() => {
    try {
      localStorage.setItem(comparisonKey, JSON.stringify(comparison));
    } catch {
      /* Comparison stays available for this session. */
    }
  }, [comparison]);
  useEffect(() => {
    try {
      localStorage.setItem(favoritesKey, JSON.stringify(favorites));
    } catch {
      /* Bookmarks remain available for this session. */
    }
  }, [favorites]);
  function reset() {
    setFavoritesOnly(false);
    setDistrict('전체');
    setQuery('');
  }
  function showFavorites() {
    setQuery('');
    setDistrict('전체');
    setFavoritesOnly(true);
  }
  const hasHiddenFavorites = favoritesOnly && favorites.length > 0 && !current;
  return (
    <div className="wh-app">
      <a className="skip-to" href="#workspace" onClick={event => {
        event.preventDefault();
        const workspace = document.getElementById('workspace');
        workspace?.focus({ preventScroll: true });
        workspace?.scrollIntoView({ block: 'start' });
      }}>
        탐색 영역 바로가기
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="brand"
            onClick={() => {
              reset();
              setPane('map');
              setDialog(null);
              setMetric('park');
              setFacility('library');
              setSelectedId(dongs[0].climate_emd_code);
            }}
            aria-label="취향세권 처음으로"
          >
            <img className="mentor-brand-mark" src="/brand/mentor-house.svg" width={42} height={42} alt="" />
            취향세권
          </button>
          <nav aria-label="주 메뉴">
            <button
              className="nav-explore"
              onClick={() => {
                setDialog(null);
                setPane('map');
                document.getElementById('workspace')?.scrollIntoView({ block: 'nearest' });
              }}
            >
              <Map size={17} />
              동네 탐색
            </button>
            <button onClick={() => setDialog('compare')}>
              <Columns3 size={17} />
              동네 비교<span className="count-dot">{comparison.length}</span>
            </button>
          </nav>
          <button className="guide-btn" aria-label="지표와 데이터 안내" onClick={() => setDialog('source')}>
            <CircleHelp size={17} />
            <span>지표 안내</span>
          </button>
        </div>
      </header>
      <main>
        <div className="intro">
          <div className="location">
            <MapPin size={14} />
            경기도
            <ChevronRight size={13} />
            성남시
          </div>
          <div className="intro-line">
            <div>
              <h1>성남 동네 환경 비교</h1>
              <p>지표 선택 → 동네 선택</p>
            </div>
            <div className="snapshot">
              <span className="snapshot-icon">
                <Layers3 size={20} />
              </span>
              <div>
                <small>자료 정리일</small>
                <time dateTime={snapshotDate}>{snapshotDate.replaceAll('-', '.')}</time>
              </div>
            </div>
          </div>
        </div>
        <div className="mobile-switch" aria-label="탐색 보기">
          {(
            [
              { id: 'map', icon: Map, label: '지도' },
              { id: 'list', icon: List, label: '동 목록' },
              { id: 'detail', icon: BookOpen, label: '동 정보' },
            ] as const
          ).map((p) => (
            <button key={p.id} aria-pressed={pane === p.id} onClick={() => setPane(p.id)}>
              <p.icon size={16} />
              {p.label}
            </button>
          ))}
        </div>
        <div className="workspace" id="workspace" data-pane={pane} tabIndex={-1} role="region" aria-label="성남 동네 탐색">
          <aside className="directory panel">
            <div className="directory-head">
              <div className="panel-caption">
                <List size={16} />
                행정동 목록
              </div>
              <h2>동네 찾기</h2>
              <div className="search-field">
                <Search size={17} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="행정동 이름 검색"
                  aria-label="행정동 이름 검색"
                />
                {query && (
                  <button aria-label="검색어 지우기" onClick={() => setQuery('')}>
                    <X size={14} />
                  </button>
                )}
              </div>
              <div className="districts" aria-label="지역 선택">
                {['전체', ...districts].map((name) => (
                  <button key={name} onClick={() => setDistrict(name)} aria-pressed={district === name}>
                    {name}
                  </button>
                ))}
              </div>
              <button
                className="favorites-filter"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly(!favoritesOnly)}
              >
                <Bookmark size={14} />
                관심 동만 보기 <b>{favorites.length}</b>
              </button>
            </div>
            <div className="list-meta">
              <span aria-live="polite">
                행정동 <b>{visible.length}</b>
              </span>
              <select value={sort} aria-label="행정동 정렬" onChange={(e) => setSort(e.target.value)}>
                <option value="code">행정구역순</option>
                <option value="name">가나다순</option>
              </select>
            </div>
            <div className="dong-list" ref={dongList}>
              {visible.map((d) => (
                <button
                  key={d.climate_emd_code}
                  className="dong-option"
                  aria-pressed={d === current}
                  onClick={() => select(d.climate_emd_code)}
                >
                  <span className="dong-symbol">
                    <MapPin size={17} />
                  </span>
                  <span className="dong-name">
                    {d.dong}
                    <small>{d.district}{!!homeCounts?.get(d.climate_emd_code) && ` · ${checkCommute ? '예산·생활환경 후보' : '매물'} ${homeCounts.get(d.climate_emd_code) ?? 0}개`}</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              {!current && (
                <div className="no-results">
                  <Search size={20} />
                  <p>
                    {favoritesOnly && favorites.length === 0
                      ? '아직 저장한 관심 동이 없어요.'
                      : '검색 결과가 없어요.'}
                  </p>
                  <button onClick={hasHiddenFavorites ? showFavorites : reset}>
                    {hasHiddenFavorites ? '저장한 관심 동 전체 보기' : '전체 동 보기'}
                  </button>
                </div>
              )}
            </div>
          </aside>
          <section className="map-panel panel">
            <div className="map-panel-head">
              <div className="panel-caption">
                <Layers3 size={16} />
                행정동별 분포
              </div>
              <h2>동네 지표 지도</h2>
              <div className="metric-tabs" aria-label="지도 지표">
                {(Object.keys(mapMetrics) as MapMetric[]).map((key) => {
                  const m = mapMetrics[key];
                  return (
                    <button key={key} aria-pressed={metric === key} onClick={() => setMetric(key)}>
                      <m.icon size={16} />
                      {m.name}
                    </button>
                  );
                })}
              </div>
              {metric === 'culture' && <div className="culture-access">
                <CulturePicker facility={facility} onChange={setFacility}/>
                {current && <div className="culture-value"><b>{current.dong}</b>{' · '}<CultureValue dong={current} facility={facility}/></div>}
                <CultureBasis facility={facility}/>
              </div>}
            </div>
            <div className="map-stage">
              <DongMap
                workplace={workplace}
                metric={metric}
                showCultureBoundariesOnly={facility !== 'library'}
                commutes={commutes}
                visibleIds={ids}
                selectedId={current?.climate_emd_code ?? null}
                onSelect={select}
                onOpenGuide={() => setDialog('source')}
              />
            </div>
          </section>
          <aside className="selected-panel panel">
            {current ? (
              <>
                <div className="selected-head">
                  <div className="panel-caption">
                    <MapPin size={15} />
                    선택한 행정동
                  </div>
                  <div className="selected-title">
                    <h2>{current.dong}</h2>
                    <span>{current.district}</span>
                    <button
                      className="favorite-toggle"
                      aria-label={current.dong + ' 관심 동 저장'}
                      title="관심 동 저장"
                      aria-pressed={favorites.includes(current.climate_emd_code)}
                      onClick={() =>
                        setFavorites((prev) =>
                          prev.includes(current.climate_emd_code)
                            ? prev.filter((id) => id !== current.climate_emd_code)
                            : [...prev, current.climate_emd_code],
                        )
                      }
                    >
                      <Bookmark size={19} />
                    </button>
                  </div>
                  <button
                    className="compare-add"
                    onClick={() =>
                      selectedForCompare || comparison.length < 3
                        ? toggleCompare(current.climate_emd_code)
                        : setDialog('compare')
                    }
                    aria-pressed={!!selectedForCompare}
                  >
                    {selectedForCompare ? <Check size={15} /> : <Plus size={15} />}{' '}
                    {selectedForCompare
                      ? '비교에서 빼기'
                      : comparison.length === 3
                        ? '비교 목록 관리 (3/3)'
                        : '비교에 담기'}
                  </button>
                  {comparison.length > 0 && <button
                    type="button" className="dong-open-comparison" aria-haspopup="dialog"
                    onClick={() => setDialog('compare')}
                  ><Columns3 size={16} aria-hidden="true"/>선택한 동네 {comparison.length}곳 비교하기</button>}
                  {dialog !== 'detail' && homesAction}
                </div>
                <div className="overview">
                  {overview(current, workplace, commutes.get(current.climate_emd_code)).map((m) => (
                    <div className={`summary-row item-${m.key}`} key={m.key}>
                      <span className="metric-icon">
                        <m.icon size={17} />
                      </span>
                      <div>
                        <div className="summary-line">
                          <span>{m.title}</span>
                          <strong>{m.key === 'culture' && metric === 'culture' ? cultureFacilityLabel(facility) : m.value}</strong>
                        </div>
                        {m.key === 'culture' && metric === 'culture' ? <div className="culture-access">
                          <CulturePicker facility={facility} onChange={setFacility}/>
                          <CultureValue dong={current} facility={facility}/>
                          <CultureBasis facility={facility}/>
                        </div> : <small>{m.detail}</small>}
                        {m.key === 'commute' && <CommuteHomes commute={commutes.get(current.climate_emd_code)} dongName={current.dong}/>}
                      </div>
                    </div>
                  ))}
                </div>
                <button className="more-info" onClick={() => setDialog('detail')}>
                  상세 수치와 산정 기준
                  <ArrowRight size={16} />
                </button>
              </>
            ) : (
              <div className="no-results">
                <MapPin />
                <h3>선택할 동이 없어요</h3>
                <button onClick={reset}>전체 동 보기</button>
              </div>
            )}
          </aside>
        </div>
        <footer>
          <span>
            <img src="/brand/mentor-house.svg" width={22} height={22} alt="" />
            취향세권
          </span>
          <button onClick={() => setDialog('source')}>
            자료 출처와 해석 기준
            <ArrowDownRight size={14} />
          </button>
        </footer>
      </main>
      {dialog === 'source' && (
        <Dialog title="동네 지표와 데이터 안내" context="성남시" close={() => setDialog(null)}>
          <SourceGuide />
        </Dialog>
      )}
      {dialog === 'detail' && current && (
        <Dialog
          title={`${current.dong} 생활환경`}
          context={`성남시 · ${current.district}`}
          close={() => setDialog(null)}
          wide
        >
          {homesAction}
          <DongDetail dong={current} workplace={workplace} />
        </Dialog>
      )}
      {dialog === 'compare' && (
        <Dialog title="동네 비교" context="성남시 생활환경" close={() => setDialog(null)} wide>
          <Compare
            workplace={workplace}
            commutes={commutes}
            entries={comparison.map((id) => dongs.find((d) => d.climate_emd_code === id)!)}
            change={toggleCompare}
            facility={facility} onFacilityChange={setFacility}
          />
        </Dialog>
      )}
    </div>
  );
}

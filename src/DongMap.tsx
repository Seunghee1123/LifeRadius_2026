import { lazy, memo, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { BookOpen, LocateFixed, Minus, Plus, Trees, Flag } from 'lucide-react';
import { dongs, libraries, type Library } from './dong-data';
import DongLegendGuide from './DongLegendGuide';
import { layerColor, layerDistribution, layerLabel, layerValue, scales, missingColor, type CharacterLayer, type DongCommute, type DongLayer, type MapMetric } from './dong-layers';
import { money } from './listings';
import {
  getParks,
  getRegions,
  polygonPath,
  project,
  unionBox,
  type Box,
  type ParkShape,
  type Region,
} from './dong-geography';
import type { PolygonStyle } from './kakao-maps';
import { serviceAreaPolygons, serviceAreaShade } from './service-area';
import type { Workplace } from './workplace';
import './dong-map.css';

const KakaoDongMap = lazy(() => import('./KakaoDongMap'));
interface DongMapProps {
  selectedId: string | null;
  visibleIds?: readonly string[];
  onSelect: (id: string) => void;
  metric: DongLayer;
  commutes: ReadonlyMap<string, DongCommute>;
}

const profiles = new Map(dongs.map((d) => [d.climate_emd_code, d]));
const allIds = dongs.map((d) => d.climate_emd_code);
const characterLayers: CharacterLayer[] = ['residential','commercial','entertainment'];

function valueOf(id: string, layer: DongLayer, commutes: ReadonlyMap<string, DongCommute>) {
  const dong = profiles.get(id);
  return dong ? layerValue(dong, layer, commutes.get(id)) : null;
}

export function CommuteHomes({ commute, dongName }: { commute?: DongCommute; dongName: string }) {
  if (!commute) return <p className="dm-layer-status">{dongName}의 출퇴근 경로를 확인할 수 있는 매물이 없어요.</p>;
  return <label className="dm-commute-homes">{dongName} 매물에서 출퇴근 확인
    <select value="" onChange={event => { if (event.target.value) location.hash = 'listing/' + event.target.value; }}>
      <option value="">매물 {commute.homes.length}개 중 선택</option>
      {commute.homes.map(home => <option key={home.id} value={home.id}>
        {home.complex || home.type} · {money(home.depositKrw)}/{money(home.monthlyRentKrw)}만 · {home.floor} · {home.title}
      </option>)}
    </select>
  </label>;
}

const initialView = { zoom: 1, x: 0, y: 0 };
const serviceAreaPath = polygonPath(serviceAreaPolygons.flat().map(ring => ring.map(project)));

const emptyParks: ParkShape[] = [];
const ParkLayer = memo(function ParkLayer({ parks }: { parks: ParkShape[] }) {
  return (
    <g
      className="dm-parks"
      pointerEvents="none"
      role="img"
      aria-label={`성남시 선정 공원 도형 ${parks.length.toLocaleString('ko-KR')}개`}
    >
      {parks.map((park) => (
        <path key={park.id} d={park.path} fillRule="evenodd" />
      ))}
    </g>
  );
});

function ThematicMap({
  regions,
  highlighted,
  selectedId,
  onSelect,
  metric,
  commutes,
  facilities,
  parks,
  destination,
  onLibrary,
  boundariesOnly,
}: DongMapProps & {
  regions: Region[];
  highlighted: ReadonlySet<string>;
  facilities: Library[];
  parks: ParkShape[];
  destination: Workplace | null;
  onLibrary: (library: Library) => void;
  boundariesOnly: boolean;
}) {
  const patternId = useId().replace(/:/g, '');
  const maskId = patternId + '-outside-city';
  const root = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(initialView);
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(420);
  const drag = useRef<{ clientX: number; clientY: number; x: number; y: number; moved: boolean } | null>(
    null,
  );
  const preventClick = useRef(false);
  useEffect(() => {
    if (!root.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width && entry.contentRect.height) {
        setWidth(entry.contentRect.width);
        setHeight(entry.contentRect.height);
      }
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setView(initialView);
    setHovered(null);
  }, [highlighted, destination]);
  const visible = useMemo(
    () => regions.filter((region) => highlighted.has(region.id)),
    [regions, highlighted],
  );
  const target = useMemo(
    () => (destination ? project([destination.lon, destination.lat]) : null),
    [destination],
  );
  const extent = useMemo(() => {
    const boxes = (visible.length ? visible : regions).map((region) => region.box);
    if (target) boxes.push([target[0], target[1], target[0], target[1]]);
    return unionBox(boxes);
  }, [visible, regions, target]);
  const vScale =
    Math.max(
      (extent[2] - extent[0]) / Math.max(100, width - 78),
      (extent[3] - extent[1]) / Math.max(100, height - 74),
    ) / view.zoom;
  const cx = (extent[0] + extent[2]) / 2 + view.x,
    cy = (extent[1] + extent[3]) / 2 + view.y;
  const viewport = {
    x: cx - (width * vScale) / 2,
    y: cy - (height * vScale) / 2,
    width: width * vScale,
    height: height * vScale,
  };
  const active = visible.find((r) => r.id === (hovered || selectedId));
  const districtLabels = useMemo(() => {
    const groups = new Map<string, Box[]>();
    for (const r of visible) groups.set(r.district, [...(groups.get(r.district) ?? []), r.box]);
    return Array.from(groups)
      .filter(([, boxes]) => boxes.length > 4)
      .map(([name, boxes]) => {
        const [x1, y1, x2, y2] = unionBox(boxes);
        return { name, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
      });
  }, [visible]);
  function zoom(delta: number) {
    setView((v) => ({ ...v, zoom: Math.max(1, Math.min(6, v.zoom * delta)) }));
  }
  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    preventClick.current = false;
    drag.current = { clientX: event.clientX, clientY: event.clientY, x: view.x, y: view.y, moved: false };
  }
  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const origin = drag.current;
    if (!origin) return;
    const dx = event.clientX - origin.clientX,
      dy = event.clientY - origin.clientY;
    if (!origin.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    origin.moved = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    setView((v) => ({ ...v, x: origin.x - dx * vScale, y: origin.y - dy * vScale }));
  }
  function endDrag() {
    if (drag.current) preventClick.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
  }
  function onKey(event: KeyboardEvent<SVGPathElement>, id: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(id);
    }
  }
  return (
    <>
      <svg
        ref={root}
        className={'dm-svg' + (dragging ? ' is-dragging' : '')}
        viewBox={`${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`}
        role="group"
        aria-label="성남시 행정동 경계 지도"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => {
          if (!dragging) endDrag();
          setHovered(null);
        }}
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" {...viewport}>
            <rect {...viewport} fill="white" />
            <path d={serviceAreaPath} fill="black" fillRule="evenodd" />
          </mask>
          <pattern id={patternId} width={6 * vScale} height={6 * vScale} patternUnits="userSpaceOnUse">
            <rect width="100%" height="100%" fill="#E3E7DF" />
            <path d={`M0,0 l${6 * vScale},${6 * vScale}`} stroke="#B4BDB2" strokeWidth={1.2 * vScale} />
          </pattern>
        </defs>
        <rect
          {...viewport}
          mask={`url(#${maskId})`}
          fill={serviceAreaShade.color}
          fillOpacity={serviceAreaShade.opacity}
          pointerEvents="none"
          aria-hidden="true"
        />
        {regions.map((r) => {
          const available = highlighted.has(r.id);
          const value = valueOf(r.id, metric, commutes);
          return (
            <path
              key={r.id}
              d={r.path}
              className={'dm-dong' + (available ? ' dm-selectable' : '')}
              fill={available ? (boundariesOnly ? '#DCE8DA' : value === null ? `url(#${patternId})` : layerColor(value, metric)) : '#E4E6DC'}
              role={available ? 'button' : undefined}
              tabIndex={available ? 0 : undefined}
              aria-hidden={!available}
              aria-label={`${r.district} ${r.name}${boundariesOnly ? "" : `, ${scales[metric].label} ${layerLabel(value, metric)}`}`}
              aria-pressed={available ? r.id === selectedId : undefined}
              onClick={() => {
                if (available && !preventClick.current) onSelect(r.id);
              }}
              onKeyDown={(event) => onKey(event, r.id)}
              onPointerEnter={() => {
                if (!drag.current && available) setHovered(r.id);
              }}
              onFocus={() => setHovered(r.id)}
              onBlur={() => setHovered(null)}
            >
              <title>
                {r.district} {r.name}{!boundariesOnly && ` · ${layerLabel(value, metric)}`}
              </title>
            </path>
          );
        })}
        {parks.length > 0 && <ParkLayer parks={parks} />}
        {districtLabels.map((l) => (
          <text
            className="dm-district-label"
            key={l.name}
            x={l.x}
            y={l.y}
            textAnchor="middle"
            fontSize={13 * vScale}
            strokeWidth={3 * vScale}
          >
            {l.name}
          </text>
        ))}
        {active && (
          <g pointerEvents="none">
            <path className="dm-active" d={active.path} fill="none" />
            <g transform={`translate(${active.label[0]}, ${active.label[1]}) scale(${vScale})`}>
              <circle r="4" fill="#28453a" stroke="#fff" strokeWidth="1.5" />
              <path d="M-5,-10 L0,-4 L5,-10" fill="#28453a" />
              <rect x="-39" y="-32" width="78" height="23" rx="7" fill="#28453a" />
              <text y="-16" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">
                {active.name}
              </text>
            </g>
          </g>
        )}
        {facilities.map((library) => {
          const [x, y] = project([library.lon, library.lat]);
          const select = () => onLibrary(library);
          return (
            <g
              key={library.id}
              className="dm-library-point"
              role="button"
              tabIndex={0}
              aria-label={library.name}
              transform={`translate(${x},${y}) scale(${vScale})`}
              onPointerEnter={() => setHovered(null)}
              onClick={() => {
                if (!preventClick.current) select();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  select();
                }
              }}
            >
              <title>{library.name}</title>
              <circle r="9" fill="#f7fbf9" stroke="#264a39" strokeWidth="1.3" />
              <BookOpen x="-5.5" y="-5.5" width="11" height="11" stroke="#264a39" strokeWidth="2.6" />
            </g>
          );
        })}
        {target && destination && (
          <g
            className="dm-destination"
            role="img"
            aria-label={'출퇴근 목적지 ' + destination.name}
            pointerEvents="none"
            transform={`translate(${target[0]},${target[1]}) scale(${vScale})`}
          >
            <title>
              {[destination.name, destination.address].filter(Boolean).join(' · ')}
            </title>
            <circle r="6" fill="#fff" stroke="#245c47" strokeWidth="2" />
            <rect x="-51" y="9" width="102" height="22" rx="6" fill="#245c47" stroke="#fff" />
            <text y="24" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">
              {destination.name.length > 8 ? destination.name.slice(0, 7) + '…' : destination.name}
            </text>
          </g>
        )}
      </svg>
      <div className="dm-north" aria-hidden="true">
        <span>N</span>
        <i />
      </div>
      <div className="dm-tools">
        <button
          type="button"
          aria-label="지도 확대"
          title="확대"
          disabled={view.zoom >= 6}
          onClick={() => zoom(1.45)}
        >
          <Plus size={17} />
        </button>
        <button
          type="button"
          aria-label="지도 축소"
          title="축소"
          disabled={view.zoom <= 1}
          onClick={() => zoom(1 / 1.45)}
        >
          <Minus size={17} />
        </button>
        <button
          type="button"
          aria-label="지도 범위 복원"
          title="범위 복원"
          onClick={() => setView(initialView)}
        >
          <LocateFixed size={16} />
        </button>
      </div>
    </>
  );
}

export default function DongMap({ metric, commutes, selectedId, visibleIds, onSelect, workplace, onOpenGuide, showCultureBoundariesOnly = false }: Omit<DongMapProps, 'metric'> & { metric: MapMetric; workplace: Workplace; onOpenGuide: () => void; showCultureBoundariesOnly?: boolean }) {
  const boundariesOnly = metric === 'culture' && showCultureBoundariesOnly;
  const [characterLayer, setCharacterLayer] = useState<CharacterLayer>('residential');
  const layer = metric === 'neighborhood' ? characterLayer : metric;
  const current = selectedId ? profiles.get(selectedId) : undefined;
  const selectedCommute = selectedId ? commutes.get(selectedId) : undefined;
  const [regions, setRegions] = useState<Region[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kakao, setKakao] = useState(false);
  const [showParks, setShowParks] = useState(false);
  const [parks, setParks] = useState<ParkShape[]>(emptyParks);
  const [parksFailed, setParksFailed] = useState(false);
  const [showDestination, setShowDestination] = useState(false);
  const destination = showDestination ? workplace : null;
  useEffect(() => {
    if (!showParks) return;
    let live = true;
    getParks()
      .then((shapes) => {
        if (live) setParks(shapes);
      })
      .catch(() => {
        if (live) {
          setParksFailed(true);
          setShowParks(false);
        }
      });
    return () => {
      live = false;
    };
  }, [showParks]);
  const [showLibraries, setShowLibraries] = useState(false);
  const [activeLibrary, setActiveLibrary] = useState<Library | null>(null);
  const [kakaoError, setKakaoError] = useState(false);
  // Stable filter state keeps selection and metric changes from resetting the user's view.
  const visibleKey = [...(visibleIds ?? allIds)].sort().join('|');
  const highlighted = useMemo(() => new Set(visibleKey ? visibleKey.split('|') : []), [visibleKey]);
  const facilities = useMemo(
    () => (showLibraries && !boundariesOnly ? libraries.filter((item) => highlighted.has(item.climate_emd_code)) : []),
    [highlighted, showLibraries, boundariesOnly],
  );
  function selectLibrary(library: Library) {
    onSelect(library.climate_emd_code);
    setActiveLibrary(library);
  }
  const shownLibrary =
    activeLibrary &&
    showLibraries && !boundariesOnly &&
    highlighted.has(activeLibrary.climate_emd_code) &&
    selectedId === activeLibrary.climate_emd_code
      ? activeLibrary
      : null;
  function selectDong(id: string) {
    setActiveLibrary(null);
    onSelect(id);
  }
  useEffect(() => {
    let live = true;
    getRegions()
      .then((data) => {
        if (live) setRegions(data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  const styleFor = useCallback(
    (id: string): PolygonStyle => {
      const enabled = highlighted.has(id),
        active = enabled && id === selectedId;
      return {
        strokeColor: active ? '#24483E' : '#636D62',
        strokeWeight: active ? 3 : 1,
        strokeOpacity: enabled ? 0.85 : 0.25,
        fillColor: enabled ? boundariesOnly ? '#DCE8DA' : layerColor(valueOf(id, layer, commutes), layer) : missingColor,
        fillOpacity: enabled ? 0.68 : 0.19,
      };
    },
    [highlighted, layer, commutes, selectedId, boundariesOnly],
  );
  const info = scales[layer];
  return (
    <div className="dong-map">
      {metric === 'neighborhood' && <div className="dm-character-layers" aria-label="동네 성격 표시 항목">
        {characterLayers.map(key => <button key={key} type="button" aria-pressed={layer === key} onClick={() => setCharacterLayer(key)}>
          {{residential:'주거지역',commercial:'상업지역',entertainment:'유흥업종 기록'}[key]}
        </button>)}
      </div>}
      <div className="dm-canvas">
        {regions ? (
          kakao ? (
            <Suspense fallback={<p className="dm-loading">카카오 지도 여는 중…</p>}>
              <KakaoDongMap
                regions={regions}
                highlighted={highlighted}
                selectedId={selectedId}
                onSelect={selectDong}
                facilities={facilities}
                parks={showParks ? parks : emptyParks}
                destination={destination}
                onLibrary={selectLibrary}
                styleFor={styleFor}
                onError={() => {
                  setKakao(false);
                  setKakaoError(true);
                }}
              />
            </Suspense>
          ) : (
            <ThematicMap
              regions={regions}
              highlighted={highlighted}
              metric={layer}
              boundariesOnly={boundariesOnly}
              commutes={commutes}
              selectedId={selectedId}
              onSelect={selectDong}
              facilities={facilities}
              parks={showParks ? parks : emptyParks}
              destination={destination}
              onLibrary={selectLibrary}
            />
          )
        ) : (
          <div className="dm-loading" role="status">
            {failed ? (
              <>
                <span>행정동 경계를 불러올 수 없습니다.</span>
                <button
                  onClick={() => {
                    setFailed(false);
                    setAttempt((a) => a + 1);
                  }}
                >
                  다시 시도
                </button>
              </>
            ) : (
              '행정동 경계 읽는 중…'
            )}
          </div>
        )}
        {regions && __KAKAO_JAVASCRIPT_KEY__ && (
          <div className="dm-base" role="group" aria-label="지도 배경">
            <button type="button" aria-pressed={!kakao} onClick={() => setKakao(false)}>
              행정동
            </button>
            <button
              type="button"
              aria-pressed={kakao}
              onClick={() => {
                setKakaoError(false);
                setKakao(true);
              }}
            >
              카카오맵
            </button>
          </div>
        )}
        {regions && (
          <div className="dm-library-panel">
            {shownLibrary && (
              <div className="dm-library-popup" role="status">
                <strong>{shownLibrary.name}</strong>
                <span>
                  {shownLibrary.district} {shownLibrary.dong}
                </span>
                <button type="button" aria-label="도서관 이름표 닫기" onClick={() => setActiveLibrary(null)}>
                  ×
                </button>
              </div>
            )}
          </div>
        )}
        {kakaoError && (
          <span className="dm-notice" role="status">
            카카오맵 연결 실패 · 행정동 지도 표시 중
          </span>
        )}
      </div>
      {regions && (
        <div className="dm-layer-bar" role="group" aria-label="추가 지도 정보">
          <button
            type="button"
            className="dm-library-toggle"
            aria-pressed={showParks}
            onClick={() => {
              setParksFailed(false);
              setShowParks((v) => !v);
            }}
          >
            <Trees size={14} />
            공원 경계
          </button>
          {!boundariesOnly && <button
            type="button"
            className="dm-library-toggle"
            aria-pressed={showLibraries}
            onClick={() => {
              setActiveLibrary(null);
              setShowLibraries((value) => !value);
            }}
          >
            <BookOpen size={14} />
            공립 작은도서관{showLibraries ? ' ' + facilities.length + '곳' : ''}
          </button>}
          <button
            type="button"
            className="dm-library-toggle"
            aria-pressed={showDestination}
            onClick={() => setShowDestination((v) => !v)}
          >
            <Flag size={14} />
            출퇴근 목적지
          </button>
        </div>
      )}
      {parksFailed && (
        <p className="dm-layer-status" role="status">
          공원 자료를 불러올 수 없습니다. 공원 경계를 눌러 다시 시도하세요.
        </p>
      )}
      {showParks && !parks.length && (
        <p className="dm-layer-status" role="status">
          공원 도형을 읽는 중…
        </p>
      )}
      {boundariesOnly ? <p className="dm-layer-status">동네 선택 → 가까운 시설 거리</p> : <>
      <div className="dm-legend" aria-label={info.label + ' 범례'}>
        <div className="dm-legend-title">
          <strong>{info.label}</strong>
          <span>
            {[info.unit, info.date].filter(Boolean).join(' · ')}
          </span>
          <span className="service-area-key">성남시 밖</span>
        </div>
        <div className="dm-scale">
          {info.colors.map((color, i) => (
            <div key={color} className="dm-bin">
              <i style={{ backgroundColor: color }} />
              <span>{info.bins[i]}</span>
            </div>
          ))}
          {info.missing && (
            <div className="dm-bin dm-missing">
              <i style={kakao ? {background: missingColor} : undefined} />
              <span>{info.missing}</span>
            </div>
          )}
        </div>
        <details className="dm-distribution">
          <summary>동별 분포 보기</summary>
          <p>성남시 전체 {dongs.length}개 동 · 현재 지도 지표</p>
          <ul>{layerDistribution(dongs.map(d => layerValue(d, layer, commutes.get(d.climate_emd_code))), layer).map(bin =>
            <li key={bin.label}><span>{bin.label}</span><meter min={0} max={Math.max(dongs.length, 1)} value={bin.count} aria-hidden="true" style={{'--bin-color': bin.color} as import('react').CSSProperties}/><b>{bin.count}곳</b></li>)}</ul>
        </details>
        {current && <p className="dm-selected-value" aria-live="polite"><b>{current.dong}</b>
          {layerLabel(layerValue(current, layer, selectedCommute), layer)}
        </p>}
        {metric === 'commute' && <>
          <p className="dm-layer-status">목적지 · {workplace.name}</p>
          {current && <CommuteHomes commute={selectedCommute} dongName={current.dong}/>}
        </>}
        {metric === 'neighborhood' && current && <p className="dm-layer-status">{current.dong} 주거지역 {layerLabel(layerValue(current,'residential'),'residential')} · 상업지역 {layerLabel(layerValue(current,'commercial'),'commercial')} · 유흥주점 {layerLabel(layerValue(current,'entertainment'),'entertainment')}</p>}
        {showParks && parks.length > 0 && (
          <p className="dm-overlay-caption">
            <i className="dm-park-key" />
            성남시 선정 공원 경계 · {parks.length.toLocaleString('ko-KR')}개 도형 (2024)
          </p>
        )}
        {destination && (
          <p className="dm-overlay-caption">
            <i className="dm-target-key" />
            내 직장 · {destination.name}
          </p>
        )}
        <small>경계 · 행정동{showLibraries ? '　시설 · 공립 작은도서관' : ''}</small>
      </div>
      <DongLegendGuide layer={layer} dong={current} onOpenGuide={onOpenGuide} />
      </>}
    </div>
  );
}

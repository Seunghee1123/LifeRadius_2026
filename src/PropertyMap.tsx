import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowUpRight, Building2, Flag, House, Layers3, LocateFixed, Minus, Plus, RotateCcw, ThermometerSun, Trees, Zap, X } from 'lucide-react';
import { loadKakaoMaps, type KakaoMap, type KakaoMapsSdk, type KakaoOverlay } from './kakao-maps';
import { layerColor, layerValue, missingColor, scales } from './dong-layers';
import { getRegions } from './dong-geography';
import { addKakaoServiceAreaMask, addLeafletServiceAreaMask, serviceAreaBounds } from './service-area';
import { distanceLabel, dongByCode, money, monthlyTotal, type Listing } from './listings';
import { defaultZoningType, heatTitle, zoningTitle, type ZoningType } from './preference-settings';
import { getParkShapes, placeCategories, placeCategoryInfo, placeLink, type NearbyPlace, type PlaceCategory } from './surroundings';
import { PlaceIcon } from './PlaceIcon';
import type { Workplace } from './workplace';
import { walkingLabel } from './walking';
import { mapGroupKey, type Bounds, type MapSelection } from './map-search';
import './map-browsing.css';

export type MapFocusRequest = { listingId: string; target: 'home' | 'recommendation' | NearbyPlace };
type Layer = 'homes' | 'park' | 'heat' | 'energy' | 'zoning';
interface Props {
  listings: Listing[];
  markerListings?: Listing[];
  heatCondition?: string;
  zoning?: { type: ZoningType; condition: string };
  workplace: Workplace;
  selectedId: string | null;
  activeListing: Listing | null;
  nearbyPlaces: NearbyPlace[];
  placeCategory: PlaceCategory;
  focusedPlace: NearbyPlace | null;
  focusRequest: MapFocusRequest | null;
  onFocusHandled: () => void;
  onPlace: (place: NearbyPlace) => void;
  onCategory: (category: PlaceCategory) => void;
  onClearPlace: () => void;
  onSelect: (id: string) => void;
  onCluster: (selection: MapSelection) => void;
  preserveViewport: boolean;
  onBounds: (bounds: Bounds) => void;
  onNeighborhoodGuide: () => void;
}
interface Group { lat: number; lon: number; listings: Listing[]; key: string; level: number; region: string | null; scope: 'district' | 'dong' | 'location' }
function groups(items: Listing[], level: number): Group[] {
  const scope = level >= 8 ? 'district' : level === 7 ? 'dong' : 'location';
  const cells = new Map<string, Listing[]>();
  for (const l of items) {
    const key = mapGroupKey(l, level);
    const current = cells.get(key);
    if (current) current.push(l); else cells.set(key, [l]);
  }
  return [...cells].map(([key, listings]) => ({
    key, level, scope, region: scope === 'district' ? listings[0].sourceDistrict : scope === 'dong' ? listings[0].legalDong : null,
    listings, lat: listings.reduce((a, l) => a + l.lat, 0) / listings.length,
    lon: listings.reduce((a, l) => a + l.lon, 0) / listings.length,
  }));
}
function markerLabel(l: Listing) {
  const total=monthlyTotal(l);
  return total === null ? '월 합계 미확인' : `월 합계 ${money(total)}만`;
}
export default function PropertyMap(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const leaf = useRef<L.Map | null>(null);
  const kakao = useRef<{ map: KakaoMap; sdk: KakaoMapsSdk } | null>(null);
  const refs = useRef(props);
  refs.current = props;
  const placeMarkers = useMemo(() => props.nearbyPlaces
    .filter(place => props.placeCategory === 'all' || place.category === props.placeCategory)
    .map(place => ({ place, container: document.createElement('div') })), [props.nearbyPlaces, props.placeCategory]);
  const renderMarkers = useRef<() => void>(() => {});
  const buttons = useRef<{ ids: string[]; node: HTMLButtonElement }[]>([]);
  const lastCenteredHome = useRef<{ map: unknown; id: string } | null>(null);
  const fittedResults = useRef<{ map: KakaoMap | L.Map; listings: Listing[] } | null>(null);
  const [ready, setReady] = useState(0);
  const [error, setError] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [selectedLayer, setLayer] = useState<Layer>('homes');
  const layer = selectedLayer === 'zoning' && !props.zoning ? 'homes' : selectedLayer;
  const zoningType = props.zoning?.type ?? defaultZoningType;
  const [tileError, setTileError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [parkError, setParkError] = useState(false);
  const [hiddenForListing, setHiddenForListing] = useState<string | null>(null);
  const showOtherHomes = hiddenForListing !== props.activeListing?.id;
  const contextHomes = useRef(showOtherHomes);
  contextHomes.current = showOtherHomes;
  const key = __KAKAO_JAVASCRIPT_KEY__;

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    let cleanup = () => {};
    setError(false);
    const markerHomes = () => {
      const { markerListings, listings, activeListing } = refs.current;
      return (markerListings ?? listings).filter(home => home.id !== activeListing?.id);
    };
    const markerButton = (g: Group, focus: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `lp-map-pin ${g.listings.length > 1 ? 'is-cluster' : ''} ${refs.current.activeListing ? 'is-background' : ''}`;
      const ids = g.listings.map((l) => l.id);
      let description = `${g.listings[0].legalDong} ${markerLabel(g.listings[0])} 상세 보기`;
      button.textContent = markerLabel(g.listings[0]);
      if (g.listings.length > 1) {
        description = `${g.region ?? '이 위치'} 매물 ${g.listings.length}건 보기`;
        button.textContent = String(g.listings.length);
        if (g.region) {
          button.classList.add('is-region');
          button.dataset.scope = g.scope;
          button.dataset.region = g.region;
          const name = document.createElement('strong');
          name.textContent = g.region;
          const count = document.createElement('span');
          count.className = 'lp-region-count';
          count.textContent = String(g.listings.length);
          button.replaceChildren(name, count);
          const totals = g.listings.map(monthlyTotal).filter((value):value is number => value !== null);
          if (totals.length && g.scope === 'district') {
            const price = document.createElement('small');
            price.textContent = `월 합계 ${money(Math.min(...totals))}만부터`;
            button.append(price);
            description += `, ${price.textContent}`;
          }
        }
      }
      button.setAttribute('aria-label', description);
      button.title = description;
      button.setAttribute('aria-pressed', String(ids.includes(refs.current.selectedId ?? '')));
      button.onclick = (event) => {
        event.stopPropagation();
        if (ids.length > 1) { refs.current.onCluster({key: g.key, level: g.level, label: g.region ?? '선택한 위치'}); focus(); }
        else refs.current.onSelect(ids[0]);
      };
      buttons.current.push({ ids, node: button });
      return button;
    };
    const start = async () => {
      if (key && !fallback) {
        const sdk = await loadKakaoMaps(key);
        if (disposed || !host.current) return;
        const map = new sdk.Map(host.current, { center: new sdk.LatLng(37.3905, 127.119), level: 7, keyboardShortcuts: true });
        kakao.current = { map, sdk };
        map.setMinLevel(1); map.setMaxLevel(10);
        const removeMask = addKakaoServiceAreaMask(map, sdk);
        let overlays: KakaoOverlay[] = [];
        const draw = () => {
          overlays.forEach((o) => o.setMap(null)); buttons.current = [];
          overlays = [];
          if (refs.current.activeListing && !contextHomes.current) return;
          overlays = groups(markerHomes(), map.getLevel()).map((g) => new sdk.CustomOverlay({ map,
            position: new sdk.LatLng(g.lat, g.lon), content: markerButton(g, () => {
              const bounds = new sdk.LatLngBounds();
              g.listings.forEach(l => bounds.extend(new sdk.LatLng(l.lat, l.lon)));
              map.setBounds(bounds, 65, 65, 65, 65);
            }),
            clickable: true, zIndex: g.listings.some((l) => l.id === refs.current.selectedId) ? 10 : 2,
          }));
        };
        renderMarkers.current = draw;
        const idle = () => {
          const bounds = map.getBounds();
          const sw = bounds.getSouthWest(), ne = bounds.getNorthEast();
          refs.current.onBounds([sw.getLng(), sw.getLat(), ne.getLng(), ne.getLat()]);
          draw();
        };
        sdk.event.addListener(map, 'idle', idle);
        const observer = new ResizeObserver(() => { if (!host.current?.clientWidth || !host.current?.clientHeight) return; const center = map.getCenter(); map.relayout(); map.setCenter(center); setReady(r => r + 1); }); observer.observe(host.current);
        draw(); setReady((r) => r+1);
        cleanup = () => { observer.disconnect(); removeMask(); sdk.event.removeListener(map, 'idle', idle); overlays.forEach((o) => o.setMap(null)); kakao.current = null; host.current?.replaceChildren(); };
      } else {
        // A delayed zoom transition can outlive the map when the user opens the introduction.
        const map = L.map(host.current!, { center: [37.3905, 127.119], zoom: 13, minZoom: 10, maxZoom: 19, zoomControl: false, zoomAnimation: false, trackResize: false });
        leaf.current = map;
        const removeMask = addLeafletServiceAreaMask(map);
        const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>', maxZoom: 19,
        }).addTo(map);
        tiles.on('tileerror', () => setTileError(true)); tiles.on('tileload', () => setTileError(false));
        const markers = L.layerGroup().addTo(map);
        const draw = () => {
          markers.clearLayers(); buttons.current = [];
          if (refs.current.activeListing && !contextHomes.current) return;
          for (const g of groups(markerHomes(), 20-map.getZoom())) {
            const button = markerButton(g, () => map.fitBounds(L.latLngBounds(g.listings.map(l => [l.lat, l.lon])), { padding: [55, 55], maxZoom: 15 }));
            L.DomEvent.disableClickPropagation(button);
            L.marker([g.lat, g.lon], { keyboard: false, icon: L.divIcon({ html: button, className: 'lp-leaf-pin', iconSize: [1,1], iconAnchor: [0,0] }) }).addTo(markers);
          }
        };
        renderMarkers.current = draw;
        const moved = () => {
          const b = map.getBounds(); refs.current.onBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); draw();
        };
        map.on('moveend', moved);
        const observer = new ResizeObserver(() => { if (!host.current?.clientWidth || !host.current?.clientHeight) return; map.invalidateSize(); setReady(r => r + 1); }); observer.observe(host.current!);
        draw(); setReady((r) => r+1);
        cleanup = () => { observer.disconnect(); removeMask(); map.remove(); leaf.current = null; };
      }
    };
    start().catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; cleanup(); buttons.current = []; renderMarkers.current = () => {}; };
  }, [key, fallback, retry]);

  const { lat, lon, name } = props.workplace;
  useEffect(() => {
    const flag = document.createElement('span');
    flag.className = 'lp-destination lp-destination-compact';
    flag.textContent = '⚑';
    flag.title = `학교·직장 · ${name}`;
    flag.setAttribute('aria-label', flag.title);
    Object.assign(flag.style, { maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' });
    if (kakao.current) {
      const { map, sdk } = kakao.current;
      const marker = new sdk.CustomOverlay({ map, content: flag, position: new sdk.LatLng(lat, lon), zIndex: 5, yAnchor: 1 });
      return () => marker.setMap(null);
    }
    if (leaf.current) {
      flag.style.transform = 'translate(-50%, -100%)';
      const icon = L.divIcon({ html: flag, className: 'lp-dest-icon', iconSize: [0, 0], iconAnchor: [0, 0] });
      const marker = L.marker([lat, lon], { keyboard: false, interactive: false, icon }).addTo(leaf.current);
      return () => { marker.remove(); };
    }
  }, [lat, lon, name, ready]);

  useEffect(() => {
    if (hiddenForListing && hiddenForListing !== props.activeListing?.id) setHiddenForListing(null);
    renderMarkers.current();
  }, [props.listings, props.markerListings, props.activeListing, hiddenForListing]);
  const fitListings = (items: Listing[]) => {
    if (!items.length) return;
    if (leaf.current) leaf.current.fitBounds(L.latLngBounds(items.map(l => [l.lat, l.lon])), { padding: [55, 55], maxZoom: 15 });
    if (kakao.current) {
      const { sdk, map } = kakao.current;
      const bounds = new sdk.LatLngBounds();
      items.forEach(l => bounds.extend(new sdk.LatLng(l.lat, l.lon)));
      map.setBounds(bounds, 65, 65, 65, 65);
    }
  };
  const centerHome = (home: Listing, recommendation = false) => {
    const north = 500 / 111320;
    const east = north / Math.cos(home.lat * Math.PI / 180);
    const box = L.latLngBounds([home.lat - north, home.lon - east], [home.lat + north, home.lon + east]);
    const smooth = recommendation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (leaf.current) {
      const map = leaf.current;
      const point = L.latLng(home.lat, home.lon);
      const neighborhoodZoom = Math.min(17, map.getBoundsZoom(box, false, L.point(44, 60)));
      const zoom = recommendation ? Math.max(map.getZoom(), neighborhoodZoom) : neighborhoodZoom;
      if (recommendation) map.stop();
      if (smooth && map.getZoom() === zoom && map.getBounds().contains(point)) map.panTo(point, { duration: 0.3 });
      else map.setView(point, zoom, recommendation ? { animate: false } : undefined);
    }
    if (kakao.current) {
      const { sdk, map } = kakao.current;
      const point = new sdk.LatLng(home.lat, home.lon);
      const bounds = new sdk.LatLngBounds();
      bounds.extend(new sdk.LatLng(box.getSouth(), box.getWest()));
      bounds.extend(new sdk.LatLng(box.getNorth(), box.getEast()));
      if (!recommendation) { map.setBounds(bounds, 32, 22, 28, 22); return; }
      const level = Math.min(map.getLevel(), 4);
      if (smooth && map.getLevel() === level) map.panTo(point);
      else {
        map.setCenter(point);
        map.setLevel(level);
      }
    }
  };
  useEffect(() => {
    const map = kakao.current?.map ?? leaf.current;
    if (!map || !host.current?.clientWidth || !host.current.clientHeight) return;
    const home = refs.current.activeListing;
    if (home) {
      if (lastCenteredHome.current?.map === map && lastCenteredHome.current.id === home.id) return;
      lastCenteredHome.current = { map, id: home.id };
      if (refs.current.focusRequest?.listingId !== home.id) centerHome(home);
      return;
    }
    const previous = fittedResults.current;
    const returningFromHome = lastCenteredHome.current !== null;
    lastCenteredHome.current = null;
    const items = props.listings;
    if (props.preserveViewport && previous?.map === map && !returningFromHome) return;
    if (!returningFromHome && previous?.map === map && previous.listings.length === items.length && previous.listings.every((item, i) => item === items[i])) return;
    fittedResults.current = { map, listings: items };
    if (previous?.map !== map) {
      if (leaf.current) leaf.current.fitBounds(serviceAreaBounds, { padding: [14, 16], animate: false });
      if (kakao.current) {
        const { map, sdk } = kakao.current;
        const bounds = new sdk.LatLngBounds();
        bounds.extend(new sdk.LatLng(serviceAreaBounds.getSouth(), serviceAreaBounds.getWest()));
        bounds.extend(new sdk.LatLng(serviceAreaBounds.getNorth(), serviceAreaBounds.getEast()));
        map.setBounds(bounds, 16, 14, 16, 14);
      }
    } else fitListings(items);
  }, [props.listings, props.activeListing?.id, props.focusRequest, props.preserveViewport, ready]);
  useEffect(() => {
    for (const entry of buttons.current) entry.node.setAttribute('aria-pressed', String(entry.ids.includes(props.selectedId ?? '')));
  }, [props.selectedId]);

  useEffect(() => {
    let disposed = false;
    const shapes: { setMap(map: KakaoMap | null): void }[] = [];
    let overlay: L.Layer | undefined;
    if (layer !== 'homes' && !props.activeListing) getRegions().then((regions) => {
      if (disposed) return;
      const color = (id: string) => {
        const d = dongByCode.get(id);
        if (layer === 'energy') return layerColor(d?.metrics.energy.value ?? null, 'energy');
        if (layer === 'zoning') return layerColor(d ? layerValue(d, zoningType) : null, zoningType);
        const v = layer === 'park' ? d?.metrics.park.percentile.top_pct : d?.metrics.heat.percentile.top_pct;
        return (v ?? 100) <= 25 ? '#4e8665' : (v ?? 100) <= 60 ? '#a5bd85' : '#e8b783';
      };
      const fillOpacity = layer === 'energy' ? .48 : .25;
      if (leaf.current) {
        overlay = L.layerGroup(regions.map((r) => L.polygon(r.rings.map((ring) => ring.map(([lon,lat]) => [lat,lon] as L.LatLngTuple)), {
          color: color(r.id), fillOpacity, weight: 1, interactive: false,
        }))).addTo(leaf.current);
      } else if (kakao.current) {
        const { sdk, map } = kakao.current;
        regions.forEach((r) => shapes.push(new sdk.Polygon({ map, path: r.rings.map((ring) => ring.map(([lon,lat]) => new sdk.LatLng(lat,lon))),
          strokeColor: color(r.id), strokeWeight: 1, strokeOpacity: .6, fillColor: color(r.id), fillOpacity,
        })));
      }
    }).catch(() => { if (!disposed) setTileError(true); });
    return () => { disposed = true; overlay?.remove(); shapes.forEach((s) => s.setMap(null)); };
  }, [layer, ready, props.activeListing, zoningType]);

  // Nearby markers stay tied to the selected home, even after panning the map.
  useEffect(() => {
    const home = props.activeListing;
    if (!home) return;
    const overlays: { setMap(map: KakaoMap | null): void }[] = [];
    const local = leaf.current ? L.layerGroup().addTo(leaf.current) : null;
    const marker = (lat: number, lon: number, node: HTMLElement, zIndex: number) => {
      if (kakao.current) { const { sdk, map } = kakao.current; overlays.push(new sdk.CustomOverlay({ map, content: node, position: new sdk.LatLng(lat, lon), zIndex, clickable: true })); }
      if (local) { L.DomEvent.disableClickPropagation(node); L.marker([lat, lon], { keyboard: false, zIndexOffset: zIndex * 100, icon: L.divIcon({ html: node, className: 'lp-nearby-leaf', iconSize: [1, 1], iconAnchor: [0, 0] }) }).addTo(local); }
    };
    for (const radius of [1000, 500]) {
      if (kakao.current) { const { sdk, map } = kakao.current; overlays.push(new sdk.Circle({ map, center: new sdk.LatLng(home.lat, home.lon), radius, strokeWeight: 1.5, strokeColor: '#496d63', strokeOpacity: .5, strokeStyle: 'dash', fillColor: '#6d9c85', fillOpacity: radius === 1000 ? .04 : .05, zIndex: 1 })); }
      if (local) L.circle([home.lat, home.lon], { radius, color: '#496d63', weight: 1.5, opacity: .5, dashArray: '5 5', fillColor: '#6d9c85', fillOpacity: .04, interactive: false }).addTo(local);
    }
    const selected = document.createElement('button'); selected.type = 'button'; selected.className = 'lp-home-marker'; selected.textContent = '선택한 집'; selected.setAttribute('aria-label', `${home.legalDong} 선택한 집 위치`); selected.onclick = () => refs.current.onClearPlace();
    marker(home.lat, home.lon, selected, 30);
    for (const {place, container} of placeMarkers) {
      marker(place.lat, place.lon, container, place.id === props.focusedPlace?.id ? 40 : 15);
    }
    return () => { overlays.forEach(o => o.setMap(null)); local?.remove(); };
  }, [props.activeListing, placeMarkers, props.focusedPlace, ready]);

  useEffect(() => {
    const home = props.activeListing;
    const request = props.focusRequest;
    if (!request || !home || request.listingId !== home.id || (!leaf.current && !kakao.current) || !host.current?.clientWidth || !host.current.clientHeight) return;
    // A map command can reveal a hidden mobile panel before its resize observer runs.
    leaf.current?.invalidateSize();
    kakao.current?.map.relayout();
    props.onFocusHandled();
    const place = request.target;
    if (typeof place === 'string') { centerHome(home, place === 'recommendation'); return; }
    const mobile = window.matchMedia('(max-width:1099px)').matches;
    if (leaf.current) leaf.current.fitBounds([[home.lat, home.lon], [place.lat, place.lon]], { paddingTopLeft: [45, 65], paddingBottomRight: [45, mobile ? 155 : 170], maxZoom: 17 });
    if (kakao.current) {
      const { sdk, map } = kakao.current;
      const bounds = new sdk.LatLngBounds(); bounds.extend(new sdk.LatLng(home.lat, home.lon)); bounds.extend(new sdk.LatLng(place.lat, place.lon)); map.setBounds(bounds, 65, 45, mobile ? 155 : 170, 45);
    }
  }, [props.activeListing?.id, props.focusRequest, ready]);

  useEffect(() => {
    let disposed = false;
    const shapes: { setMap(map: KakaoMap | null): void }[] = [];
    const local = leaf.current ? L.layerGroup().addTo(leaf.current) : null;
    setParkError(false);
    if (props.activeListing && (props.placeCategory === 'all' || props.placeCategory === 'park')) {
      const ids = new Set(props.nearbyPlaces.filter(p => p.category === 'park').map(p => p.id));
      getParkShapes().then(parks => {
        if (disposed) return;
        for (const park of parks.filter(p => ids.has(p.id))) {
          const focused = park.id === props.focusedPlace?.id;
          if (local) L.polygon(park.rings.map(r => r.map(([lon, lat]) => [lat, lon] as L.LatLngTuple)), { color: '#367a50', weight: focused ? 3 : 1.5, fillOpacity: focused ? .3 : .17, interactive: false }).addTo(local);
          if (kakao.current) { const { sdk, map } = kakao.current; shapes.push(new sdk.Polygon({ map, path: park.rings.map(r => r.map(([lon, lat]) => new sdk.LatLng(lat, lon))), strokeColor: '#367a50', strokeWeight: focused ? 3 : 1.5, strokeOpacity: .8, fillColor: '#67a879', fillOpacity: focused ? .3 : .17 })); }
        }
      }).catch(() => { if (!disposed) setParkError(true); });
    }
    return () => { disposed = true; local?.remove(); shapes.forEach(s => s.setMap(null)); };
  }, [props.activeListing, props.nearbyPlaces, props.placeCategory, props.focusedPlace, ready]);

  const fit = () => {
    if (props.activeListing) {
      props.onClearPlace();
      centerHome(props.activeListing);
    } else fitListings(props.listings);
  };
  const toggleOtherHomes = () => {
    if (props.activeListing) setHiddenForListing(showOtherHomes ? props.activeListing.id : null);
  };
  const zoom = (direction: number) => {
    leaf.current?.setZoom(leaf.current.getZoom()+direction);
    if (kakao.current) kakao.current.map.setLevel(kakao.current.map.getLevel()-direction);
  };
  return <div className="lp-map-wrap spatial-map">
    <div ref={host} className="lp-map-canvas" aria-label="매물 위치 지도" />
    {placeMarkers.map(({place, container}) => {
      const label = placeCategoryInfo(place.category).label;
      const description = `${label} · ${place.name} · 도보 ${walkingLabel(place.distanceM)} (직선 ${distanceLabel(place.distanceM)})`;
      return createPortal(
        <button type="button" className={`lp-poi-marker is-${place.category}`} data-place-id={place.id}
          aria-label={description} title={description} aria-pressed={place.id === props.focusedPlace?.id}
          onClick={event => { event.stopPropagation(); props.onPlace(place); }}>
          <span><PlaceIcon category={place.category} size={18}/></span><span>{label} {walkingLabel(place.distanceM)}</span>
        </button>, container, place.id);
    })}
    {props.activeListing ? <div className="lp-poi-filters" aria-label="주변 장소 지도 필터">{placeCategories.map(c => <button key={c.id} aria-pressed={props.placeCategory === c.id} onClick={() => props.onCategory(c.id)}><PlaceIcon category={c.id} size={15}/>{c.label}</button>)}</div> : <div className="lp-map-layers" aria-label="지도 레이어">
      {([{id:'homes',label:'매물 지도',icon:House},{id:'park',label:'공원',icon:Trees},{id:'heat',label:heatTitle,icon:ThermometerSun},{id:'energy',label:'에너지',icon:Zap}] as const).map((l) => <button key={l.id} aria-pressed={layer === l.id} onClick={() => setLayer(l.id)}><l.icon size={15}/>{l.label}</button>)}
      {props.zoning && <button type="button" aria-pressed={layer === 'zoning'} onClick={() => setLayer('zoning')}><Building2 size={15}/>{zoningTitle}</button>}
    </div>}
    {layer !== 'homes' && !props.activeListing && <div className="lp-layer-legend" aria-live="polite">
      {layer === 'zoning' && props.zoning ? <>
        {scales[zoningType].bins.map((label, i) => <span key={label}><i style={{background: scales[zoningType].colors[i]}}/>{label}</span>)}
        <span><i style={{background: missingColor}}/>정보 없음</span>
        <small>{scales[zoningType].label}(%) · {scales[zoningType].date}<br/>{props.zoning.condition}</small>
      </> : layer === 'energy' ? <>
        {scales.energy.bins.map((label, i) => <span key={label}><i style={{background: scales.energy.colors[i]}}/>{label}</span>)}
        <span><i style={{background: missingColor}}/>자료 없음</span>
        <small>33㎡ 전기·가스 추정 비용 중앙값 · 원/월</small>
      </> : <>
        <span><i style={{background:'#4e8665'}}/>{layer === 'heat' ? '덜 더운 편 상위' : '상위'} 25% 이내</span><span><i style={{background:'#a5bd85'}}/>{layer === 'heat' ? '덜 더운 편 상위' : '상위'} 25% 초과~60%</span><span><i style={{background:'#e8b783'}}/>그 외</span>
        <small>성남 50개 동 · {layer === 'park' ? '공원 점수가 높은 순' : '10등급 면적 비율이 낮은 순'}</small>
        {layer === 'heat' && props.heatCondition && <small>{props.heatCondition}</small>}
        <button type="button" onClick={props.onNeighborhoodGuide}>지표와 순위 읽는 법</button>
      </>}
    </div>}
    <div className="lp-map-controls">
      <button onClick={fit} aria-label={props.activeListing ? '선택한 집 위치로 돌아가기' : '검색 결과 전체 위치 보기'} title={props.activeListing ? '선택한 집 중심으로' : '검색 결과 전체 보기'}><LocateFixed size={18}/></button>
      <button onClick={()=>zoom(1)} aria-label="지도 확대" title="확대"><Plus size={19}/></button>
      <button onClick={()=>zoom(-1)} aria-label="지도 축소" title="축소"><Minus size={19}/></button>
    </div>
    {props.focusedPlace ? <div className="lp-place-popup" role="region" aria-label="선택한 주변 장소"><button className="lp-place-popup-close" onClick={props.onClearPlace} aria-label="주변 장소 설명 닫기"><X size={17}/></button><span>{props.focusedPlace.category === 'park' ? '공원 구역' : props.focusedPlace.category === 'library' ? '공립 작은도서관' : placeCategoryInfo(props.focusedPlace.category).label} · 도보 <b>{walkingLabel(props.focusedPlace.distanceM)}</b> · 직선 {distanceLabel(props.focusedPlace.distanceM)}</span><h3>{props.focusedPlace.name}</h3><p>{props.focusedPlace.positionNote}</p><a href={placeLink(props.focusedPlace)} target="_blank" rel="noreferrer">카카오맵에서 위치 보기<ArrowUpRight size={14}/></a></div> : props.activeListing ? <div className="lp-map-home-note"><button className="lp-map-alternatives" aria-pressed={showOtherHomes} onClick={toggleOtherHomes}><House size={16}/>다른 매물</button><span>반경 500m · 1km</span></div> : <div className="lp-map-context"><Flag size={15}/><span>목적지 <b style={{overflowWrap: 'anywhere'}}>{name}</b></span></div>}
    {!ready && !error && <p className="map-loading" role="status">성남시 월세 지도를 불러오고 있어요.</p>}
    {parkError && <div className="lp-map-message" role="status">공원 경계를 불러오지 못했어요. 장소 위치와 거리 정보는 확인할 수 있어요.</div>}
    {tileError && <div className="lp-map-message" role="status">지도 자료를 불러오지 못했어요. 매물 목록은 계속 이용할 수 있어요.</div>}
    {error && <div className="lp-map-error" role="status"><Layers3 size={28}/><h3>카카오 지도를 불러오지 못했어요</h3><p>등록 도메인 또는 네트워크 상태를 확인해 주세요.</p><button onClick={()=>setRetry((v)=>v+1)}><RotateCcw size={15}/>다시 시도</button><button onClick={()=>setFallback(true)}>OpenStreetMap으로 보기</button></div>}
  </div>;
}

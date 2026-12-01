import { useEffect, useRef, useState } from 'react';
import {
  loadKakaoMaps,
  type KakaoMap,
  type KakaoMapsSdk,
  type KakaoPolygon,
  type PolygonStyle,
} from './kakao-maps';
import type { Library } from './dong-data';
import type { Region, ParkShape } from './dong-geography';
import { addKakaoServiceAreaMask } from './service-area';
import type { Workplace } from './workplace';

interface Props {
  regions: Region[];
  highlighted: ReadonlySet<string>;
  styleFor: (id: string) => PolygonStyle;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onError: () => void;
  facilities: Library[];
  parks: ParkShape[];
  destination: Workplace | null;
  onLibrary: (library: Library) => void;
}

export default function KakaoDongMap(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [view, setView] = useState<{ map: KakaoMap; sdk: KakaoMapsSdk } | null>(null);
  const polygons = useRef(new Map<string, KakaoPolygon>());

  useEffect(() => {
    let closed = false;
    let cleanup: (() => void) | undefined;
    const container = host.current;
    if (!container) return;
    loadKakaoMaps(__KAKAO_JAVASCRIPT_KEY__)
      .then((sdk) => {
        if (closed) return;
        const map = new sdk.Map(container, {
          center: new sdk.LatLng(37.41, 127.13),
          level: 8,
          keyboardShortcuts: true,
        });
        const removeServiceAreaMask = addKakaoServiceAreaMask(map, sdk);
        const zoom = new sdk.ZoomControl();
        map.addControl(zoom, sdk.ControlPosition.RIGHT);
        const resize = new ResizeObserver(() => map.relayout());
        resize.observe(container);
        setView({ map, sdk });
        cleanup = () => {
          resize.disconnect();
          removeServiceAreaMask();
          map.removeControl(zoom);
          container.replaceChildren();
        };
      })
      .catch(() => {
        if (!closed) latest.current.onError();
      });
    return () => {
      closed = true;
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    if (!view) return;
    const { map, sdk } = view;
    const entries = props.regions.map((region) => {
      const polygon = new sdk.Polygon({
        map,
        path: region.rings.map((ring) => ring.map(([lon, lat]) => new sdk.LatLng(lat, lon))),
        ...latest.current.styleFor(region.id),
      });
      const select = () => {
        if (latest.current.highlighted.has(region.id)) latest.current.onSelect(region.id);
      };
      sdk.event.addListener(polygon, 'click', select);
      polygons.current.set(region.id, polygon);
      return { polygon, select };
    });
    return () => {
      for (const { polygon, select } of entries) {
        sdk.event.removeListener(polygon, 'click', select);
        polygon.setMap(null);
      }
      polygons.current.clear();
    };
  }, [view, props.regions]);

  useEffect(() => {
    for (const [id, polygon] of polygons.current) {
      polygon.setOptions(props.styleFor(id));
      polygon.setZIndex(id === props.selectedId ? 5 : props.highlighted.has(id) ? 4 : 3);
    }
  }, [view, props.styleFor, props.highlighted, props.selectedId]);

  useEffect(() => {
    if (!view) return;
    const bounds = new view.sdk.LatLngBounds();
    for (const region of props.regions) {
      if (!props.highlighted.has(region.id)) continue;
      for (const [lon, lat] of region.rings[0]) bounds.extend(new view.sdk.LatLng(lat, lon));
    }
    if (props.destination) bounds.extend(new view.sdk.LatLng(props.destination.lat, props.destination.lon));
    if (!bounds.isEmpty()) view.map.setBounds(bounds, 36, 34, 40, 34);
  }, [view, props.highlighted, props.regions, props.destination]);

  useEffect(() => {
    if (!view) return;
    const overlays = props.facilities.map((library) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'dm-library-kakao';
      button.title = library.name;
      button.setAttribute('aria-label', library.name);
      button.textContent = '책';
      button.onclick = () => latest.current.onLibrary(library);
      return new view.sdk.CustomOverlay({
        map: view.map,
        content: button,
        clickable: true,
        position: new view.sdk.LatLng(library.lat, library.lon),
        xAnchor: 0.5,
        yAnchor: 0.5,
        zIndex: 3,
      });
    });
    return () => {
      for (const overlay of overlays) overlay.setMap(null);
    };
  }, [props.facilities, view]);

  useEffect(() => {
    if (!view || !props.parks.length) return;
    const drawn: KakaoPolygon[] = [];
    let frame = 0;
    // Schedule a few polygons per frame so the map stays responsive on mobile.
    const draw = () => {
      const stop = Math.min(drawn.length + 30, props.parks.length);
      for (let i = drawn.length; i < stop; i++) {
        const park = props.parks[i];
        const shape = new view.sdk.Polygon({
          map: view.map,
          path: park.rings.map((ring) => ring.map(([lon, lat]) => new view.sdk.LatLng(lat, lon))),
          fillColor: '#197246',
          fillOpacity: 0.96,
          strokeColor: '#114C2F',
          strokeOpacity: 1,
          strokeWeight: 1.2,
        });
        shape.setZIndex(2);
        drawn.push(shape);
      }
      if (drawn.length < props.parks.length) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      for (const shape of drawn) shape.setMap(null);
    };
  }, [view, props.parks]);

  useEffect(() => {
    if (!view || !props.destination) return;
    const { name, address, lat, lon } = props.destination;
    const label = document.createElement('span');
    label.className = 'dm-kakao-destination';
    label.textContent = name.length > 18 ? name.slice(0, 17) + '…' : name;
    label.title = [name, address].filter(Boolean).join(' · ');
    const overlay = new view.sdk.CustomOverlay({
      map: view.map,
      content: label,
      position: new view.sdk.LatLng(lat, lon),
      xAnchor: 0.5,
      yAnchor: 1.2,
      zIndex: 9,
    });
    return () => overlay.setMap(null);
  }, [view, props.destination]);

  return <div className="dm-kakao" ref={host} aria-label="카카오 배경지도와 성남 행정동별 지표" />;
}

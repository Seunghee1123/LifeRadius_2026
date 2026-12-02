import L from 'leaflet';
import type { Box, LonLat } from './dong-geography';
import type { KakaoMap, KakaoMapsSdk } from './kakao-maps';
import boundary from './snapshot/service-area.json' with { type: 'json' };

export const serviceAreaPolygons = boundary.coordinates as LonLat[][][];
export const serviceAreaShade = { color: '#374151', opacity: 0.32 };
const rings = serviceAreaPolygons.flat();
export const serviceAreaBounds = L.latLngBounds(rings.flat().map(([lon, lat]) => L.latLng(lat, lon)));

// The exterior extends beyond the viewport so dragging stays shaded. Its holes
// follow the city, independently of map filters and the currently selected home.
function maskUpdater<T>(point: (lon: number, lat: number) => T, draw: (paths: T[][]) => void) {
  const holes = rings.map(ring => ring.map(([lon, lat]) => point(lon, lat)));
  let frame: L.LatLngBounds | undefined;
  return ([west, south, east, north]: Box) => {
    const view = L.latLngBounds([south, west], [north, east]);
    if (frame?.contains(view)) return;
    const dx = Math.max(east - west, 0.5);
    const dy = Math.max(north - south, 0.5);
    frame = L.latLngBounds([south - dy, west - dx], [north + dy, east + dx]);
    const coversCity = frame.intersects(serviceAreaBounds);
    if (coversCity) frame.extend(serviceAreaBounds);
    const w = frame.getWest(), e = frame.getEast(), s = frame.getSouth(), n = frame.getNorth();
    const exterior = [point(w, s), point(w, n), point(e, n), point(e, s)];
    draw(coversCity ? [exterior, ...holes] : [exterior]);
  };
}

export function addKakaoServiceAreaMask(map: KakaoMap, sdk: KakaoMapsSdk) {
  const mask = new sdk.Polygon({
    map, path: [], fillColor: serviceAreaShade.color, fillOpacity: serviceAreaShade.opacity,
    strokeColor: serviceAreaShade.color, strokeOpacity: 0, strokeWeight: 0,
  });
  mask.setZIndex(-1);
  const update = maskUpdater((lon, lat) => new sdk.LatLng(lat, lon), paths => mask.setPath(paths));
  const sync = () => {
    const bounds = map.getBounds(), sw = bounds.getSouthWest(), ne = bounds.getNorthEast();
    update([sw.getLng(), sw.getLat(), ne.getLng(), ne.getLat()]);
  };
  sync();
  sdk.event.addListener(map, 'bounds_changed', sync);
  return () => {
    sdk.event.removeListener(map, 'bounds_changed', sync);
    mask.setMap(null);
  };
}

export function addLeafletServiceAreaMask(map: L.Map) {
  const mask = L.polygon([], {
    fillColor: serviceAreaShade.color, fillOpacity: serviceAreaShade.opacity,
    stroke: false, interactive: false, fillRule: 'evenodd', className: 'service-area-mask',
  }).addTo(map);
  const update = maskUpdater((lon, lat) => L.latLng(lat, lon), paths => mask.setLatLngs(paths));
  const sync = () => {
    const view = map.getBounds();
    update([view.getWest(), view.getSouth(), view.getEast(), view.getNorth()]);
  };
  sync();
  map.on('move', sync);
  return () => {
    map.off('move', sync);
    mask.remove();
  };
}

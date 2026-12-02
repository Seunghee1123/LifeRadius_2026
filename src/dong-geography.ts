export type LonLat = [number, number];
type Point = [number, number];
export type Box = [number, number, number, number];

export interface Region {
  id: string;
  district: string;
  name: string;
  rings: LonLat[][];
  path: string;
  box: Box;
  label: Point;
}

interface Feature {
  properties: { climate_emd_code: string; district: string; dong: string };
  geometry: { type: 'Polygon'; coordinates: LonLat[][] };
}

// Mercator, translated and scaled to local coordinates for readable SVG paths.
export function project([lon, lat]: LonLat): Point {
  const radians = (lat * Math.PI) / 180;
  return [
    (lon - 127) * 5000,
    ((Math.log(Math.tan(Math.PI / 4 + (37.4 * Math.PI) / 360)) -
      Math.log(Math.tan(Math.PI / 4 + radians / 2))) *
      5000 *
      180) /
      Math.PI,
  ];
}

export function unionBox(boxes: Box[]): Box {
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

export function polygonPath(projected: Point[][]): string {
  return projected
    .map(
      (ring) =>
        ring.map(([x, y], i) => (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1)).join('') + 'Z',
    )
    .join('');
}

function buildRegion(feature: Feature): Region {
  const { geometry, properties } = feature;
  const projected = geometry.coordinates.map((ring) => ring.map(project));
  const path = polygonPath(projected);
  const outer = projected[0];
  const box = unionBox(outer.map(([x, y]) => [x, y, x, y]));
  // An interior label point on a horizontal chord also works for concave dongs.
  const labelY = (box[1] + box[3]) / 2;
  const hits: number[] = [];
  for (let i = 1; i < outer.length; i++) {
    const [ax, ay] = outer[i - 1],
      [bx, by] = outer[i];
    if (ay > labelY !== by > labelY) hits.push(ax + ((labelY - ay) * (bx - ax)) / (by - ay));
  }
  hits.sort((a, b) => a - b);
  let widest = 0,
    labelX = (box[0] + box[2]) / 2;
  for (let i = 1; i < hits.length; i += 2) {
    const width = hits[i] - hits[i - 1];
    if (width > widest) {
      widest = width;
      labelX = (hits[i] + hits[i - 1]) / 2;
    }
  }
  return {
    id: properties.climate_emd_code,
    district: properties.district,
    name: properties.dong,
    rings: geometry.coordinates,
    path,
    box,
    label: [labelX, labelY],
  };
}

/** Inverse of the same interior label point used on the district map. */
export function regionReferencePoint(region: Region): LonLat {
  const [x, y] = region.label;
  const origin = Math.log(Math.tan(Math.PI / 4 + (37.4 * Math.PI) / 360));
  const mercator = origin - y * Math.PI / (5000 * 180);
  return [127 + x / 5000, (2 * Math.atan(Math.exp(mercator)) - Math.PI / 2) * 180 / Math.PI];
}

let cachedRegions: Promise<Region[]> | undefined;
export function getRegions(): Promise<Region[]> {
  cachedRegions ??= fetch(import.meta.env.BASE_URL + 'data/seongnam_dongs.geojson')
    .then(async (response) => {
      if (!response.ok) throw new Error('경계 자료 읽기 실패');
      const data: { features: Feature[] } = await response.json();
      if (data.features.length !== 50 || data.features.some((f) => f.geometry.type !== 'Polygon'))
        throw new Error('경계 자료 형식 확인 필요');
      return data.features.map(buildRegion);
    })
    .catch((error) => {
      cachedRegions = undefined;
      throw error;
    });
  return cachedRegions;
}

export interface ParkShape {
  id: string;
  rings: LonLat[][];
  path: string;
}

type ParkFeature = {
  properties: { source_feature_id: string };
  geometry: Feature['geometry'];
};
let cachedParks: Promise<ParkShape[]> | undefined;

export function getParks(): Promise<ParkShape[]> {
  cachedParks ??= fetch(import.meta.env.BASE_URL + 'data/parks_selected.geojson')
    .then(async (response) => {
      if (!response.ok) throw new Error('공원 도형 읽기 실패');
      const data: { features: ParkFeature[] } = await response.json();
      if (!data.features.length || data.features.some((f) => f.geometry.type !== 'Polygon'))
        throw new Error('공원 도형 형식 확인 필요');
      return data.features.map((f) => ({
        id: f.properties.source_feature_id,
        rings: f.geometry.coordinates,
        path: polygonPath(f.geometry.coordinates.map((ring) => ring.map(project))),
      }));
    })
    .catch((error) => {
      cachedParks = undefined;
      throw error;
    });
  return cachedParks;
}

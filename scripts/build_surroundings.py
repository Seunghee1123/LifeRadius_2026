"""Connect each monthly rental to nearby verified parks and libraries, offline."""
import hashlib
import json
import math
from pathlib import Path

from import_listings import ROOT, covers, meters


def nearest_on_segment(point, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = dx * dx + dy * dy
    t = max(0, min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length)) if length else 0
    return a[0] + t * dx, a[1] + t * dy


def coordinates(point):
    return (127.1 + math.degrees(point[0] / (6371008.8 * math.cos(math.radians(37.4)))),
            37.4 + math.degrees(point[1] / 6371008.8))


def nearest_in_polygon(point, rings):
    if covers(point, rings):
        return 0, point
    projected = meters(point)
    best = min((nearest_on_segment(projected, meters(a), meters(b))
                for ring in rings for a, b in zip(ring, ring[1:] + ring[:1])),
               key=lambda p: math.dist(projected, p))
    return math.dist(projected, best), coordinates(best)


def build():
    park_path = ROOT / 'public/data/parks_selected.geojson'
    library_path = ROOT / 'src/snapshot/libraries.json'
    listing_path = ROOT / 'src/snapshot/listings.json'
    parks = json.loads(park_path.read_text())['features']
    libraries = json.loads(library_path.read_text())
    listings = json.loads(listing_path.read_text())['listings']
    prepared = []
    for park in parks:
        geometry = park['geometry']
        polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
        points = [meters(p) for polygon in polygons for p in polygon[0]]
        xs, ys = zip(*points)
        prepared.append((park['properties'], polygons, (min(xs), min(ys), max(xs), max(ys))))
    results = {}
    for listing in listings:
        if listing['dongMatchStatus'] != 'matched':
            results[listing['id']] = {'status': 'location_unverified', 'places': []}
            continue
        point = listing['lon'], listing['lat']
        projected = meters(point)
        def lower_bound(entry):
            box = entry[2]
            return math.hypot(max(box[0] - projected[0], 0, projected[0] - box[2]),
                              max(box[1] - projected[1], 0, projected[1] - box[3]))
        closest = []
        for properties, polygons, box in sorted(prepared, key=lower_bound):
            if len(closest) == 3 and lower_bound((properties, polygons, box)) > closest[-1][0]:
                break
            distance, anchor = min((nearest_in_polygon(point, polygon) for polygon in polygons), key=lambda x: x[0])
            closest.append((distance, anchor, properties))
            closest = sorted(closest, key=lambda x: (x[0], x[2]['source_feature_id']))[:3]
        places = []
        for index, (distance, (lon, lat), properties) in enumerate(closest):
            places.append(dict(id=properties['source_feature_id'], category='park',
                name='가까운 공원 구역' if index == 0 else f'주변 공원 구역 {index + 1}',
                description=properties['park_type'], lon=lon, lat=lat, distanceM=round(distance),
                sourceId=properties['source_id'], positionNote='공원 도형의 최근접 지점 · 출입구 미확인'))
        for library in sorted(libraries, key=lambda p: math.dist(projected, meters((p['lon'], p['lat']))))[:3]:
            places.append(dict(id='library-' + library['id'], category='library', name=library['name'],
                description=library['dong'] + ' · 공립 작은도서관', lon=library['lon'], lat=library['lat'],
                distanceM=round(math.dist(projected, meters((library['lon'], library['lat'])))),
                sourceId=library['source_id'], positionNote='확인한 공립 작은도서관 21곳 중 가까운 순'))
        results[listing['id']] = dict(status='matched', places=places)
    return {'metadata': {'listingCount': len(listings),
        'parkFeatureCount': len(parks), 'libraryCount': len(libraries),
        'distanceMethod': 'local_equirectangular_straight_line',
        'scope': '각 매물에서 가까운 공원 도형 3곳·검증된 공립 작은도서관 3곳. 반경 밖 포함. 전체 생활시설 목록 아님.',
        'sourceSha256': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in [park_path, library_path, listing_path]}},
        'listings': results}


if __name__ == '__main__':
    output = build()
    (ROOT / 'src/snapshot/listing-surroundings.json').write_text(json.dumps(output, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n')
    print(json.dumps(output['metadata'], ensure_ascii=False, indent=2))

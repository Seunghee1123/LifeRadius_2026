"""Import rental listings from a local CSV."""
from __future__ import annotations
import argparse
import csv
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
from pathlib import Path
import re
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]


def wan(value: str) -> int | None:
    value = value.replace(',', '').replace('만원', '').replace('만', '').replace('원', '').strip()
    try:
        if '억' in value:
            large, small = value.split('억', 1)
            amount = Decimal(large) * 10000 + Decimal(small or '0')
        else:
            amount = Decimal(value)
        result = amount * 10000
        return int(result) if result.is_finite() and result >= 0 and result == int(result) else None
    except (InvalidOperation, ValueError):
        return None


def parse_price(value: str, deal: str) -> dict:
    if deal == '월세':
        parts = value.split('/')
        return dict(depositKrw=wan(parts[0]) if len(parts) == 2 else None,
                    monthlyRentKrw=wan(parts[1]) if len(parts) == 2 else None, salePriceKrw=None)
    amount = wan(value)
    return dict(depositKrw=amount if deal == '전세' else None, monthlyRentKrw=None,
                salePriceKrw=amount if deal == '매매' else None)


def covers_ring(point, ring):
    x, y = point
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        ax, ay = a
        bx, by = b
        cross = (x-ax)*(by-ay) - (y-ay)*(bx-ax)
        if abs(cross) < 1e-13 and min(ax,bx)-1e-10 <= x <= max(ax,bx)+1e-10 and min(ay,by)-1e-10 <= y <= max(ay,by)+1e-10:
            return True
        if (ay > y) != (by > y) and x < (bx-ax)*(y-ay)/(by-ay)+ax:
            inside = not inside
    return inside


def covers(point, rings):
    return covers_ring(point, rings[0]) and not any(covers_ring(point, r) for r in rings[1:])


def meters(point):
    lon, lat = point
    radius = 6371008.8
    return (radius * math.radians(lon-127.1) * math.cos(math.radians(37.4)),
            radius * math.radians(lat-37.4))


def segment_distance(p, a, b):
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = dx*dx + dy*dy
    t = max(0, min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy)/length)) if length else 0
    return math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy)


def build(source: Path, snapshot_date: str):
    regions = json.loads((ROOT/'public/data/seongnam_dongs.geojson').read_text())['features']
    raw_parks = json.loads((ROOT/'public/data/parks_selected.geojson').read_text())['features']
    parks = []
    for f in raw_parks:
        geometry = f['geometry']
        polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
        for rings in polygons:
            projected = [[meters(p) for p in r] for r in rings]
            xs, ys = zip(*projected[0])
            parks.append((rings, projected, (min(xs), min(ys), max(xs), max(ys))))
    libraries = json.loads((ROOT/'src/snapshot/libraries.json').read_text())
    with source.open(encoding='utf-8-sig', newline='') as stream:
        rows = list(csv.DictReader(stream))
    listings, seen = [], set()
    for index, r in enumerate(rows, 2):
        pid = r['매물ID'].strip()
        if not re.fullmatch(r'[0-9a-f]{24}', pid) or pid in seen:
            raise ValueError(f'Invalid or duplicate listing ID at row {index}')
        seen.add(pid)
        # Keep the supplied CSV intact; only monthly rentals enter the public catalog.
        if r['거래종류'] != '월세':
            continue
        district = r.get('구', '분당구').strip()
        if district not in ('분당구', '수정구', '중원구'):
            raise ValueError(f'Unexpected district at row {index}')
        url = urlparse(r['URL'])
        if url.scheme != 'https' or not url.hostname or url.username or url.password:
            raise ValueError(f'Unexpected listing URL at row {index}')
        lon, lat = float(r['경도']), float(r['위도'])
        if not all(math.isfinite(v) for v in (lon, lat)) or not (124 < lon < 132 and 33 < lat < 39):
            raise ValueError(f'Invalid coordinates at row {index}')
        matched = [f['properties'] for f in regions if covers((lon, lat), f['geometry']['coordinates'])]
        coordinate_owner = matched[0] if len(matched) == 1 else None
        region_mismatch = coordinate_owner is not None and coordinate_owner['district'] != district
        owner = coordinate_owner if not region_mismatch else None
        detail = r['설명(층/면적/관리비)']
        area = re.search(r'([\d.]+)\s*(?:m²|m2|㎡)', detail)
        fee = re.search(r'관리비\s*([\d.,]+)\s*만', detail)
        maintenance = wan(fee[1]) if fee else (0 if re.search(r'관리비\s*(?:없음|0원)', detail) else None)
        p = meters((lon,lat))
        nearest = min(libraries, key=lambda lib: math.dist(p, meters((lib['lon'],lib['lat']))))
        best = math.inf
        for rings, projected, box in parks:
            if covers((lon,lat), rings):
                best = 0
                break
            lower = math.hypot(max(box[0]-p[0],0,p[0]-box[2]),max(box[1]-p[1],0,p[1]-box[3]))
            if lower >= best:
                continue
            for ring in projected:
                best = min(best, min(segment_distance(p,a,b) for a,b in zip(ring,ring[1:]+ring[:1])))
        listing = dict(id=pid,category=r['카테고리'],type=r['유형'],deal=r['거래종류'],rawPrice=r['가격(만원)'],
            legalDong=r['법정동'],complex=r['단지명'] or None,title=r['제목'] or r['단지명'] or r['유형'],
            rawDetails=detail,floor=detail.split(',')[0].strip(),areaM2=float(area[1]) if area else None,
            areaKind='unspecified',maintenanceFeeKrw=maintenance,
            maintenanceIncluded=True if '관리비 포함' in detail else None,
            lat=lat,lon=lon,transactionMethod=r['거래방식'],sourceUrl=r['URL'],
            photoUrls=[],availability='unverified',snapshotDate=snapshot_date,
            adminDong=owner['dong'] if owner else None,adminDongCode=owner['climate_emd_code'] if owner else None,
            district=district,sourceDistrict=district,coordinateDistrict=coordinate_owner['district'] if coordinate_owner else None,
            coordinateAccuracy='provider_unspecified',dongMatchStatus='region_mismatch' if region_mismatch else 'matched' if owner else 'no_unique_match',
            parkDistanceM=round(best) if owner and math.isfinite(best) else None,
            libraryDistanceM=round(math.dist(p,meters((nearest['lon'],nearest['lat'])))) if owner else None,nearestLibrary=nearest['name'] if owner else None)
        listing.update(parse_price(r['가격(만원)'],r['거래종류']))
        listings.append(listing)
    metadata=dict(snapshotDate=snapshot_date,
        sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),sourceRecordCount=len(rows),
        sourceDealCounts=dict(Counter(r['거래종류'] for r in rows)),catalogDeal='월세',recordCount=len(listings),
        districtCounts=dict(Counter(l['district'] for l in listings)),
        matchedCount=sum(l['adminDongCode'] is not None for l in listings),
        coordinateRegionMismatchCount=sum(l['dongMatchStatus']=='region_mismatch' for l in listings),
        availability='unverified',photosProvided=False,coordinateAccuracy='provider_unspecified',
        distanceMethod='local_equirectangular_straight_line',
        distanceReferenceLatitude=37.4,distanceEarthRadiusM=6371008.8,
        distanceNote='제공 좌표에서 공원 도형과 이용 가능한 도서관 목록까지 계산한 직선거리의 근사값입니다.')
    return dict(metadata=metadata,listings=listings)


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('--snapshot-date',required=True,type=date.fromisoformat)
    args=parser.parse_args()
    payload=build(args.source,args.snapshot_date.isoformat())
    output=ROOT/'src/snapshot/listings.json'
    output.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
    regions=json.loads((ROOT/'public/data/seongnam_dongs.geojson').read_text())['features']
    thumbnails={}
    for f in regions:
        ring=f['geometry']['coordinates'][0]
        xs,ys=zip(*ring)
        west,south,east,north=min(xs),min(ys),max(xs),max(ys)
        # Geographic outline, deliberately without invented roads or property photos.
        sampled=ring[::max(1,len(ring)//80)]
        path='M'+'L'.join(f'{(x-west)/(east-west)*200+20:.1f},{140-(y-south)/(north-south)*120:.1f}' for x,y in sampled)+'Z'
        thumbnails[f['properties']['climate_emd_code']]=dict(path=path,bounds=[west,south,east,north])
    (ROOT/'src/snapshot/dong-thumbnails.json').write_text(json.dumps(thumbnails,ensure_ascii=False,separators=(',',':'))+'\n')
    print(json.dumps(payload['metadata'],ensure_ascii=False,indent=2))

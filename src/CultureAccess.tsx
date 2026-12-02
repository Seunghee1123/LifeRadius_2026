import { useEffect, useState } from 'react';
import { cultureFacilities, cultureFacilityLabel, nearestSmallLibrary, searchCulturePlaces, type CultureAccess as Access, type CultureFacility } from './culture-access';
import { libraries, type Dong } from './dong-data';
import { getRegions, regionReferencePoint } from './dong-geography';
import { loadKakaoMaps } from './kakao-maps';
import './culture-access.css';

export function CulturePicker({ facility, onChange }: { facility: CultureFacility; onChange: (value: CultureFacility) => void }) {
  return <div className="culture-picker" role="group" aria-label="문화·여가 시설 종류">
    {cultureFacilities.map(option => <button key={option.id} type="button" aria-pressed={facility === option.id} onClick={() => onChange(option.id)}>{option.label}</button>)}
  </div>;
}

export function CultureBasis({ facility }: { facility: CultureFacility }) {
  return <small className="culture-basis">행정동 지도 기준점에서 반경 3km 내 검색 결과 중 가장 가까운 시설의 직선거리예요. {facility === 'library' ? '확인한 공립 작은도서관 21곳 기준이에요.' : '카카오 장소 검색 기준이며 전체 시설이나 영업 여부를 보장하지 않아요.'}</small>;
}

export function CultureValue({ dong, facility }: { dong: Dong; facility: CultureFacility }) {
  const identity = dong.climate_emd_code + ':' + facility;
  const [state, setState] = useState<{ identity: string; result: Access }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let disposed = false;
    void getRegions().then(async regions => {
      const region = regions.find(entry => entry.id === dong.climate_emd_code);
      if (!region) return { status: 'error' } as const;
      const [lon, lat] = regionReferencePoint(region);
      const origin = { lat, lon };
      if (facility === 'library') return nearestSmallLibrary(origin, libraries);
      const sdk = await loadKakaoMaps(__KAKAO_JAVASCRIPT_KEY__);
      if (disposed) return { status: 'loading' } as const;
      return searchCulturePlaces(sdk, origin, facility);
    }).then(result => {
      if (!disposed) setState({ identity, result });
    }).catch(() => {
      if (!disposed) setState({ identity, result: { status: 'error' } });
    });
    return () => { disposed = true; };
  }, [dong.climate_emd_code, facility, identity, attempt]);
  const result = state?.identity === identity ? state.result : { status: 'loading' } as const;
  return <span className="culture-value" aria-live="polite">
    {result.status === 'ok' ? <><strong>직선 {result.place.distanceM.toLocaleString('ko-KR')}m</strong>{' · '}
      <a href={result.place.url} target="_blank" rel="noreferrer">{result.place.name}</a></>
      : result.status === 'empty' ? '반경 3km 내 검색 결과 없음'
      : result.status === 'error' ? <>거리 확인 불가 <button type="button" onClick={() => { setState(undefined); setAttempt(a => a + 1); }}>다시 확인</button></>
      : `${cultureFacilityLabel(facility)} 확인 중…`}
  </span>;
}

import { useState } from 'react';
import {
  BookOpen,
  Building2,
  ChevronDown,
  Search,
  ThermometerSun,
  TrainFront,
  Trees,
  Zap,
} from 'lucide-react';
import { dongs, districts, fitnessFacilities, libraries, type CardMiddle, type Dong } from './dong-data';
import type { Workplace } from './workplace';
import { layerLabel, layerValue, mapMetrics, percent, type DongCommute } from './dong-layers';
import { NeighborhoodMetricGuide, NeighborhoodMethod } from './NeighborhoodGuide';
export { percent } from './dong-layers';

export const number = (value: number, digits = 1) =>
  value.toLocaleString('ko-KR', { maximumFractionDigits: digits });
export function metricValue(d: Dong, key: 'park' | 'heat' | 'energy') {
  const v = d.metrics[key].value;
  if (v === null) return '자료 없음';
  return key === 'park' ? `${number(v)}점` : key === 'heat' ? percent(v) : `${number(v, 0)}원/월`;
}
export function energyReason(d: Dong) {
  return d.metrics.energy.status.startsWith('NO_ELIGIBLE_BUILDINGS')
    ? '비교 대상 건물 자료 없음'
    : '건물 사용량 자료 없음';
}
const energyDongs = dongs.filter((d) => d.metrics.energy.value !== null);
const energyBuildings = energyDongs.reduce((n, d) => n + d.metrics.energy.matched_building_n, 0);
export function entertainmentLabel(d: Dong) {
  const record = d.metrics.neighborhood.card_middle.Q08;
  if (d.metrics.neighborhood.count_definition_confirmed && record) {
    return `유흥주점 ${number(record.mer_cnt_sum, 0)}곳 · 카드 가맹점 기준`;
  }
  switch (d.metrics.neighborhood.entertainment_record_status) {
    case 'POSITIVE_MER_RECORD':
      return '카드 업종 기록 있음 · 실제 업소 수 미확인';
    case 'ZERO_MER_RECORD':
      return '카드 업종 집계값 0 · 실제 업소 수 미확인';
    case 'NO_SOURCE_ROW':
      return '카드 업종 자료 없음';
    default:
      return '카드 업종 기록 미확인';
  }
}
export function overview(d: Dong, workplace: Workplace, commute?: DongCommute) {
  const { park, heat, energy, culture } = d.metrics;
  return [
    { key: 'commute', title: mapMetrics.commute.name, icon: TrainFront,
      value: commute ? `직선 ${number(commute.medianKm)}km` : '매물별 조회',
      detail: commute ? `${workplace.name}까지 비아파트 월세 매물 ${commute.homes.length}개의 거리 중앙값` : workplace.name + '까지의 대중교통 경로' },
    { key: 'park', title: mapMetrics.park.name, icon: Trees, value: metricValue(d, 'park'),
      detail: `공원 점수가 높은 순 · 성남 ${park.percentile.reference_n}개 동 중 ${park.percentile.tie_count > 1 ? '공동 ' : ''}${park.percentile.better_count + 1}위` },
    { key: 'culture', title: mapMetrics.culture.name, icon: BookOpen, value: `동 안의 공립 작은도서관 ${culture.verified_small_library_n}곳`,
      detail: `확인된 공립 작은도서관 ${culture.verified_subset_total}곳 중 동 안의 수` },
    { key: 'energy', title: mapMetrics.energy.name, icon: Zap, value: metricValue(d, 'energy'),
      detail: energy.value === null ? energyReason(d) : '33㎡ 전기·가스 추정 비용 중앙값' },
    { key: 'heat', title: mapMetrics.heat.name, icon: ThermometerSun, value: metricValue(d, 'heat'),
      detail: `덜 더운 순 · 성남 ${heat.percentile.reference_n}개 동 중 ${heat.percentile.tie_count > 1 ? '공동 ' : ''}${heat.percentile.better_count + 1}위` },
    { key: 'neighborhood', title: mapMetrics.neighborhood.name, icon: Building2,
      value: `주거지역 ${layerLabel(layerValue(d, 'residential'), 'residential')} · 상업지역 ${layerLabel(layerValue(d, 'commercial'), 'commercial')}`,
      detail: '용도지역 지정 면적 비율' },
  ];
}

export function DongDetail({ dong, workplace }: { dong: Dong; workplace: Workplace }) {
  const { park, heat, energy, culture, neighborhood } = dong.metrics;
  const inside = libraries.filter((l) => l.climate_emd_code === dong.climate_emd_code);
  const card = Object.values(neighborhood.card_middle)
    .filter((record): record is CardMiddle => record !== undefined)
    .sort((a, b) => a.middle_code.localeCompare(b.middle_code));
  return (
    <div className="full-detail">
      <section>
        <h3>
          <TrainFront />
          출퇴근 편의
        </h3>
        <strong>매물별 대중교통 경로</strong>
        <dl>
          <dt>내 직장</dt>
          <dd>{workplace.name}</dd>
          {workplace.address && workplace.address !== workplace.name && <>
            <dt>직장 주소</dt>
            <dd>{workplace.address}</dd>
          </>}
        </dl>
        <p>같은 동에서도 가까운 정류장과 역이 달라요. 매물 지도에서 집을 선택하면 그 집과 직장 사이의 경로를 확인할 수 있어요.</p>
      </section>
      <section>
        <h3>
          <Trees />
          공원·녹지
        </h3>
        <strong>{metricValue(dong, 'park')}</strong>
        <p>
          성남 {park.percentile.reference_n}개 동 중 {park.percentile.tie_count > 1 ? '공동 ' : ''}{park.percentile.better_count + 1}위 · 공원 점수 내림차순
          점수가 높을수록 상위에 위치해요.
        </p>
        <dl>
          <dt>선정 공원 면적 비중</dt>
          <dd>{percent(park.selected_park_land_pct)}</dd>
          <dt>공원·조성녹지 면적 비중</dt>
          <dd>{percent(park.mapped_created_green_pct)}</dd>
          <dt>매물에서 공원 경계까지 직선거리</dt>
          <dd>매물 좌표 필요</dd>
        </dl>
      </section>
      <section>
        <h3>
          <BookOpen />
          문화·여가 접근성
        </h3>
        <strong>동 안의 공립 작은도서관 {culture.verified_small_library_n}곳</strong>
        <p>
          성남시에서 위치를 확인한 공립 작은도서관 {culture.verified_subset_total}곳 중 {dong.dong} 경계 안에
          있는 시설 수예요. 서점·공연장 등의 위치와 매물에서 시설까지의 실제 보행 경로는 미확인 상태예요.
        </p>
        {inside.length > 0 && (
          <ul>
            {inside.map((l) => (
              <li key={l.id}>{l.name}</li>
            ))}
          </ul>
        )}
        <dl>
          {Object.values(culture.card_middle_reference)
            .filter((record): record is CardMiddle => record !== undefined)
            .map((c) => (
              <div className="dl-pair" key={c.middle_code}>
                <dt>
                  {c.middle_name} · {c.middle_code}
                </dt>
                <dd>{number(c.mer_cnt_sum, 0)}</dd>
              </div>
            ))}
        </dl>
        <small>업종 수치는 행정동별 집계예요.</small>
        <FitnessDirectory />
      </section>
      <section>
        <h3>
          <Zap />
          에너지 부담
        </h3>
        <strong>{metricValue(dong, 'energy')}</strong>
        {energy.value === null ? (
          <p>{energyReason(dong)}. 월 비용을 계산할 자료가 있는 동네만 참고값을 표시해요.</p>
        ) : (
          <p>
            단독주택 {number(energy.matched_building_n, 0)}채의 전기·가스 사용량을 건물별로 33㎡에
            배분하고 고정 요금을 적용한 월 비용의 중앙값이에요.
          </p>
        )}
        {energy.historical_spatial_query_complete && energy.eligible_frame_position_n !== null && (
          <dl>
            <dt>위치 자료의 조회 대상</dt>
            <dd>{number(energy.eligible_frame_position_n, 0)}곳</dd>
            <dt>비용 계산에 사용한 건물</dt>
            <dd>{number(energy.matched_building_n, 0)}채</dd>
          </dl>
        )}
        <small>
          성남시 {energyDongs.length}개 행정동, {number(energyBuildings, 0)}채를 기준으로 추정한 비용이에요.
          개별 가구의 청구액은 사용량과 요금제에 따라 달라요.
        </small>
      </section>
      <section>
        <h3>
          <ThermometerSun />
          {mapMetrics.heat.name}
        </h3>
        <strong>{metricValue(dong, 'heat')}</strong>
        <p>
          더위 등급을 매긴 면적 중 가장 더운 10등급이 차지하는 비중이에요. 성남시 50개 행정동에서
          성남 {heat.percentile.reference_n}개 동 중 {heat.percentile.tie_count > 1 ? '공동 ' : ''}{heat.percentile.better_count + 1}위 · 덜 더운 순
        </p>
        <dl>
          <dt>자료 조회일</dt>
          <dd>{heat.retrieved_on || '미제공'}</dd>
          <dt>평가 기준연도</dt>
          <dd>미확인</dd>
        </dl>
        <details>
          <summary>
            지역 자연의 열완화 가치 <ChevronDown size={16} />
          </summary>
          <dl>
            <dt>동 전체 · 연간</dt>
            <dd>{number(heat.regional_cooling.annual_won, 0)}원/년</dd>
            <dt>토지 100㎡ · 연간</dt>
            <dd>{number(heat.regional_cooling.won_per_land100m2_year, 0)}원/년</dd>
            <dt>토지 100㎡ · 월평균</dt>
            <dd>{number(heat.regional_cooling.won_per_land100m2_month_average, 0)}원/월</dd>
          </dl>
          <small>
            지역 자연이 제공한 환경 편익 추정액이에요. 월평균은 연간 가치를 12로 나눈 값이에요.
          </small>
        </details>
      </section>
      <section>
        <h3>
          <Building2 />
          {mapMetrics.neighborhood.name}
        </h3>
        <strong>용도지역과 업종 기록</strong>
        <dl>
          <dt>주거지역 지정 면적</dt>
          <dd>{layerLabel(layerValue(dong, 'residential'), 'residential')}</dd>
          <dt>상업지역 지정 면적</dt>
          <dd>{layerLabel(layerValue(dong, 'commercial'), 'commercial')}</dd>
          <dt>주변 업종 · 유흥주점</dt>
          <dd>{entertainmentLabel(dong)}</dd>
        </dl>
        <p>
          용도지역은 행정동 전체 면적에서 차지하는 비율이에요. 카드 기록은 행정동의 업종 분류별 집계예요.
        </p>
        <details>
          <summary>
            카드 업종별 집계 {card.length}개 <ChevronDown size={16} />
          </summary>
          <small>mer_cnt 합계(집계 정의 확인 중)</small>
          <dl>
            {card.map((c) => (
              <div className="dl-pair" key={c.middle_code}>
                <dt>
                  {c.middle_name} · {c.middle_code}
                </dt>
                <dd>{number(c.mer_cnt_sum, 0)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
    </div>
  );
}
export function SourceGuide() {
  return (
    <div className="source-guide">
      <p>공원과 더위 등 생활환경 자료는 행정동 단위로 비교해요. 관측 시점은 지표마다 달라요.</p>
      <NeighborhoodMetricGuide />
      <NeighborhoodMethod />
      <FitnessDirectory />
    </div>
  );
}

function FitnessDirectory() {
  const [query, setQuery] = useState('');
  const [district, setDistrict] = useState('');
  const [page, setPage] = useState(0);
  const [opened, setOpened] = useState(false);
  const pageSize = 12;
  const needle = query.trim().toLocaleLowerCase('ko').replace(/\s+/g, '');
  const matches = opened
    ? fitnessFacilities.filter((f) => {
        if (district && f.district !== district) return false;
        const text = [f.name, f.legal_dong, f.address].join(' ').toLocaleLowerCase('ko').replace(/\s+/g, '');
        return text.includes(needle);
      })
    : [];
  const pages = Math.ceil(matches.length / pageSize);
  return (
    <details className="fitness-directory" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>
        성남시 체력단련장 주소록 · {fitnessFacilities.length}곳 <ChevronDown size={16} />
      </summary>
      {opened && (
        <div>
          <p>
            시설의 이름과 소재지를 법정동 기준으로 찾아볼 수 있어요.
          </p>
          <div className="fitness-search">
            <label className="search-field">
              <Search size={15} />
              <input
                type="search"
                aria-label="체력단련장 이름, 법정동 또는 주소 검색"
                placeholder="시설명·법정동·주소 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <select
              aria-label="체력단련장 구 선택"
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                setPage(0);
              }}
            >
              <option value="">성남 전체</option>
              {districts.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <p className="fitness-total" role="status">
            검색 결과 {number(matches.length, 0)}곳
          </p>
          <ul className="fitness-list">
            {matches.slice(page * pageSize, (page + 1) * pageSize).map((f) => (
              <li key={f.source_row}>
                <b>{f.name}</b>
                <span>
                  {f.district} · {f.legal_dong}
                </span>
                <div>{f.address || '주소 미제공'}</div>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="fitness-pagination">
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                이전
              </button>
              <span aria-live="polite">
                {page + 1} / {pages}
              </span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                다음
              </button>
            </div>
          )}
        </div>
      )}
    </details>
  );
}

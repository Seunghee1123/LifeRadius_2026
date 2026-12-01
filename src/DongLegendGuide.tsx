import { useId } from 'react';
import type { Dong } from './dong-data';
import { layerLabel, percent, type DongLayer } from './dong-layers';

const descriptions: Record<DongLayer, { title: string; reading: string; method: string }> = {
  commute: {
    title: '출퇴근 거리 읽는 법',
    reading: '숫자가 작을수록 수집한 매물에서 선택한 직장까지의 거리가 대체로 짧아요. 대중교통 출근·퇴근 시간은 매물 상세에서 확인할 수 있어요.',
    method: '비아파트 월세 매물에서 직장까지의 직선거리를 구해요. 행정동이 확인된 매물의 거리를 동별로 정렬해 가운데 값(중앙값)을 표시해요. 매물 수가 짝수이면 가운데 두 거리의 평균을 써요.',
  },
  park: {
    title: '공원·녹지 지표 읽는 법',
    reading: '진한 초록일수록 공원환경 종합점수가 높아요. 지도에서 ‘공원 경계’를 켜면 선정 공원의 위치와 범위를 볼 수 있어요. 공원·조성녹지 면적 비율은 동네 상세에서 확인할 수 있어요.',
    method: '행정동별 공원환경 종합점수예요. 집에서 가까운 공원까지의 거리는 매물 상세에 따로 표시해요.',
  },
  culture: {
    title: '작은도서관 수 읽는 법',
    reading: '진한 갈색일수록 확인된 공립 작은도서관이 많아요. 0곳은 확인한 목록에서 해당 동 경계 안에 있는 시설이 없다는 뜻이에요. 매물 상세에서 집과 가까운 도서관을 확인할 수 있어요.',
    method: '성남시 공립 작은도서관 중 위치를 확인한 21곳을 행정동 경계와 대조해 세었어요. 동 경계 밖의 도서관도 집에서 가까울 수 있어요.',
  },
  energy: {
    title: '에너지 비용 읽는 법',
    reading: '진한 파란색일수록 33㎡ 기준으로 비교한 전기·가스 월 비용이 높아요. 각 집의 고지서는 사용량과 요금제에 따라 달라져요.',
    method: '단독주택 사용량을 33㎡ 기준으로 환산하고 고정 요금을 적용한 뒤, 행정동별로 가운데 값(중앙값)을 골랐어요. 기준 자료가 있는 동네만 비용을 표시해요.',
  },
  heat: {
    title: '여름 더위 지표 읽는 법',
    reading: '더위 등급은 1~10등급이며, 10등급이 가장 더운 구역이에요. 진한 주황·갈색일수록 등급을 매긴 면적에서 10등급 구역이 차지하는 비율이 높아요. 범례의 5–15는 5% 이상 15% 미만이에요.',
    method: '10등급 면적을 1~10등급으로 분류된 면적의 합으로 나눴어요. 실제 더위는 같은 동 안에서도 장소와 시간에 따라 달라요.',
  },
  residential: {
    title: '주거지역 면적 읽는 법',
    reading: '색이 진할수록 동 전체 면적에서 주거지역으로 지정된 땅의 비율이 커요. 주택 수나 건물이 실제로 차지하는 면적은 별도 자료로 확인해야 해요.',
    method: '용도지역 자료에서 확인한 주거지역 지정 면적을 행정동 전체 면적으로 나눴어요.',
  },
  commercial: {
    title: '상업지역 면적 읽는 법',
    reading: '색이 진할수록 동 전체 면적에서 상업지역으로 지정된 땅의 비율이 커요. 상점 수나 영업 현황은 별도 자료로 확인해야 해요.',
    method: '용도지역 자료에서 확인한 상업지역 지정 면적을 행정동 전체 면적으로 나눴어요.',
  },
  entertainment: {
    title: '유흥업종 기록 읽는 법',
    reading: '‘기록 있음’은 해당 업종의 집계값이 0보다 큰 경우예요. ‘집계값 0’은 원자료에 값이 0으로 들어 있고, ‘원자료 행 없음’은 집계값을 확인할 수 없는 경우예요.',
    method: '행정동별 업종 자료의 유흥주점 분류(Q08)를 사용했어요. 실제 업소 수와 현재 영업 여부는 별도 확인이 필요해요.',
  },
};

export default function DongLegendGuide({ layer, dong, onOpenGuide }: {
  layer: DongLayer;
  dong?: Dong;
  onOpenGuide: () => void;
}) {
  const headingId = useId();
  const { title, reading, method } = descriptions[layer];
  const rank = dong && (layer === 'heat' || layer === 'park') ? dong.metrics[layer].percentile : null;
  const heatValue = layer === 'heat' ? dong?.metrics.heat.value : undefined;

  return <section className="dm-legend-guide" aria-labelledby={headingId}>
    <div className="dm-legend-guide-head">
      <h3 id={headingId}>{title}</h3>
      <button type="button" onClick={onOpenGuide}>지표와 데이터 안내</button>
    </div>
    <p>{reading}</p>
    {dong && heatValue !== undefined && <p className="dm-legend-example">
      <strong>{dong.dong} {layerLabel(heatValue, 'heat')}</strong>는 등급을 매긴 면적을 100㎡로 환산했을 때 약 {heatValue.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}㎡가 10등급이라는 뜻이에요.
    </p>}
    <dl>
      <dt>자료와 계산 기준</dt>
      <dd>{method}</dd>
      {rank && dong && <>
        <dt>성남시 전체에서의 순위</dt>
        <dd>{dong.dong}은 {rank.reference_n}개 행정동 중 <strong>{rank.tie_count > 1 ? '공동 ' : ''}{rank.better_count + 1}위(상위 {percent(rank.top_pct)})</strong>예요. {layer === 'heat' ? '10등급 면적 비율이 낮은 순' : '공원환경 종합점수가 높은 순'}으로 비교한 결과예요.</dd>
      </>}
    </dl>
  </section>;
}

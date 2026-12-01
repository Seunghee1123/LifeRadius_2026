import { Leaf, ThermometerSun, Trees } from 'lucide-react';
import { heatTitle } from './preference-settings';
import './neighborhood-guide.css';

export const neighborhoodLabel = '동네 지표 비교';
export const neighborhoodRankHint = '상위 비율은 성남시 50개 행정동을 지표별로 비교한 순위를 나타내요.';

const metricDescriptions = [
  {
    title: '가까운 공원',
    icon: Trees,
    text: '근린공원이나 어린이공원처럼 산책하고 쉴 곳이에요. 자주 이용할 곳이 집에서 얼마나 가까운지 살펴보세요.',
  },
  {
    title: '동네의 녹지',
    icon: Leaf,
    text: '나무와 풀이 자라는 공간이에요. 나무는 그늘을 만들고 주변의 열기를 줄이는 데 도움이 돼요. 동네 상세에서 공원과 조성녹지 면적을 확인할 수 있어요.',
  },
  {
    title: heatTitle,
    icon: ThermometerSun,
    text: '한여름에 바깥 활동을 하기 좋은 동네를 고를 때, 더위가 심한 구역이 동네에 얼마나 넓게 펼쳐져 있는지 참고할 수 있어요.',
  },
];

export function NeighborhoodMetricGuide() {
  return <>
    <h3>공원·녹지와 동네 더위, 왜 볼까요?</h3>
    <ul className="neighborhood-guide-tiles">
      {metricDescriptions.map(({ title, icon: Icon, text }) => <li key={title}>
        <div className="neighborhood-guide-icon"><Icon size={21} aria-hidden="true" /></div>
        <strong>{title}</strong>
        <p>{text}</p>
      </li>)}
    </ul>
  </>;
}

export function NeighborhoodMethod() {
  return <div className="neighborhood-method">
    <h3>데이터는 어떻게 만들었나요?</h3>
    <dl>
      <dt>공원 점수와 거리</dt>
      <dd>점수는 행정동의 공원환경을 비교하는 종합 지표예요. 집에서 공원까지의 거리는 매물 좌표에서 가까운 공원 경계까지 직선으로 계산해요.</dd>
      <dt>공원·조성녹지 면적</dt>
      <dd>공원·조성녹지 지도에서 행정동 경계 안의 면적을 구해요. 겹치는 부분은 한 번만 세고, 동 전체 면적으로 나눠 비율을 구해요. ‘선정 공원’은 근린·주제공원, 어린이공원, 소공원만 집계한 값이에요.</dd>
      <dt>{heatTitle}</dt>
      <dd>1~10등급으로 분류한 면적 중 더위가 가장 심한 10등급 면적의 비율을 계산해요.</dd>
    </dl>
    <h3>‘상위 9%’는 무슨 뜻인가요?</h3>
    <p>은행2동의 공원 점수를 예로 들면, 상위 9%는 성남시 50개 행정동 중 5위예요. 공원 점수가 높을수록, 더위가 가장 심한 구역의 비율이 낮을수록 앞에 와요.</p>
    <p>동마다 같은 비중으로 비교하고, 값이 같은 동이 여러 곳이면 해당 순위의 가운데를 써요. 각 순위는 해당 지표에만 적용돼요.</p>
  </div>;
}

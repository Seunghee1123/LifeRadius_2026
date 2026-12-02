import { ChevronDown, Info } from 'lucide-react';
import type { QuickCriterion } from './HomeCriteria';
import { adjustableEnvironment, energyBasis, heatBasis, heatScope, zoningBasis, zoningScope } from './preference-settings';
import './environment-information.css';

const infoKeys = ['commute','parkNearby','libraryNearby','lowEnergy','mildHeat','neighborhoodZoning'] as const;
const information = [
  {
    title: '출퇴근',
    summary: '매일 오가는 직장까지 얼마나 걸리는지',
    daily: '매일 반복되는 출퇴근. 집에서 직장까지 얼마나 걸리는지 살펴보고, 하루에 남는 여유를 생각해 보세요.',
    measure: '선택한 학교나 직장까지 도보와 대중교통으로 걸리는 예상 편도 시간과 환승 횟수를 보여드려요.',
    scope: '집에서 출발하는 시각과 같은 목적지를 기준으로 비교하세요. 대중교통 시간표로 계산한 예상 시간이므로 실제 운행과 지연 여부도 확인해 주세요.',
  },
  {
    title: adjustableEnvironment.parkNearby.title,
    summary: '산책하고 자연을 즐길 공간이 가까운지',
    daily: '퇴근 후 가벼운 산책, 주말 아침의 러닝. 집 가까이에서 자연을 얼마나 쉽게 만날 수 있는지 확인해 보세요.',
    measure: '매물 좌표에서 가장 가까운 공원 경계까지의 직선거리를 m 단위로 보여드려요.',
    scope: '도보 시간 표시는 직선거리를 분속 75m로 환산한 추정치예요. 실제 출입구까지의 길은 지도나 현장에서 확인해 주세요.',
  },
  {
    title: adjustableEnvironment.libraryNearby.title,
    summary: '일상 속 문화와 여가를 얼마나 가까이에서 누릴 수 있는지',
    daily: '책을 읽고, 취미를 즐기는 시간. 동네에서 내가 원하는 여가를 보낼 수 있는지 살펴보세요.',
    measure: '현재 매물 비교는 가장 가까운 공립 작은도서관까지의 직선거리를 사용해요.',
    scope: '수집한 작은도서관 좌표의 범위에서 계산해요. 원하는 시설의 종류와 이용 시간은 방문 전에 확인해 주세요.',
  },
  {
    title: adjustableEnvironment.lowEnergy.title,
    summary: '내가 살 건물은 에너지를 얼마나 사용하는지',
    daily: '주거비를 생각할 때 전기와 가스도 빼놓을 수 없죠. 동네의 에너지 사용을 바탕으로 만든 비용 참고값을 살펴보세요.',
    measure: energyBasis,
    scope: '같은 기준으로 계산한 동네 참고값이에요. 실제 세대의 청구액은 주택의 특성과 생활 습관에 따라 달라요.',
  },
  {
    title: adjustableEnvironment.mildHeat.title,
    summary: '여름철 우리 동네는 얼마나 더운지',
    daily: '녹지와 건물의 밀집도 등에 따라 동네의 열환경은 달라집니다. 내가 살아갈 동네의 여름을 미리 살펴보세요.',
    measure: heatBasis,
    scope: heatScope,
  },
  {
    title: adjustableEnvironment.neighborhoodZoning.title,
    summary: '집 주변에는 어떤 가게와 시설이 있는지',
    daily: '장보기 좋은 상점가, 주거공간이 모인 동네. 주변 업종과 토지의 쓰임을 살펴보고 나의 생활과 잘 맞는지 생각해 보세요.',
    measure: `주거지역 또는 상업지역을 골라 비교할 수 있어요. ${zoningBasis}`,
    scope: zoningScope,
  },
];

export default function EnvironmentInformation({ introduction = false, focusCriterion }: { introduction?: boolean; focusCriterion?: QuickCriterion }) {
  const entries = <div className={`environment-information-list${introduction ? ' is-introduction' : ''}`}>
    {information.map(({ title, summary, daily, measure, scope }, index) =>
      <details key={title+':'+String(focusCriterion)} id={introduction ? 'criterion-info-'+infoKeys[index] : undefined} open={introduction && (focusCriterion ? focusCriterion === infoKeys[index] : index === 0)}>
        <summary>
          <strong>{title}</strong><span>{summary}</span><ChevronDown size={19} aria-hidden="true"/>
        </summary>
        <div className="environment-explanation">
          <p>{daily}</p>
          <dl>
            <dt>어떤 정보인가요?</dt><dd>{measure}</dd>
            <dt>이렇게 확인해 주세요</dt><dd>{scope}</dd>
          </dl>
        </div>
      </details>
    )}
  </div>;

  return introduction ? entries : <details className="environment-information">
    <summary><Info size={16} aria-hidden="true"/>생활환경 기준 설명<ChevronDown size={16} className="environment-information-chevron" aria-hidden="true"/></summary>
    {entries}
  </details>;
}

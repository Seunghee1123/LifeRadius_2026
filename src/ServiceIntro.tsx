import { useEffect, useRef, useState } from 'react';
import type { QuickCriterion } from './HomeCriteria';
import CommutePreferenceFields from './CommutePreferenceFields';
import EnvironmentInformation from './EnvironmentInformation';
import EnvironmentPreferenceFields from './EnvironmentPreferenceFields';
import RequireAllPreferences from './RequireAllPreferences';
import WorkplacePicker from './WorkplacePicker';
import { preferenceConditionStatus, type Listing } from './listings';
import { adjustableEnvironment, adjustableEnvironmentKeys, defaultEnvironmentPreference, type EnvironmentRules } from './preference-settings';
import { commuteLimits, type CommutePreference } from './search-session';
import type { Workplace } from './workplace';
import './service-intro.css';

export default function ServiceIntro({ focusCriteria, focusCriterion, onBrowse, onApply, workplace, initialMinutes, initialPreference, departure, initialRules, initialRequireAll, environmentCandidates }: {
  focusCriteria: boolean;
  focusCriterion?: QuickCriterion;
  onBrowse: () => void;
  onApply: (rules: EnvironmentRules, requireAll: boolean, commute?: { workplace: Workplace; minutes: string; preference: CommutePreference }) => void;
  workplace: Workplace;
  initialMinutes: string;
  initialPreference?: CommutePreference;
  departure: string;
  initialRules: EnvironmentRules;
  initialRequireAll: boolean;
  environmentCandidates: Listing[];
}) {
  const criteriaHeading = useRef<HTMLHeadingElement>(null);
  const [commuteSelected, setCommuteSelected] = useState(!!initialPreference);
  const [destination, setDestination] = useState(workplace);
  const [minutes, setMinutes] = useState(initialMinutes || '30');
  const [preference, setPreference] = useState<CommutePreference>(initialPreference ?? { importance: 2, required: false });
  const [rules, setRules] = useState(initialRules);
  const [requireAll, setRequireAll] = useState(initialRequireAll);
  const selectedKeys = adjustableEnvironmentKeys.filter(key => rules[key]);
  const hasSelection = commuteSelected || selectedKeys.length > 0;
  const conditionScope = rules.lowEnergy || rules.mildHeat || rules.neighborhoodZoning ? '생활환경' : '거리';
  const canApply = hasSelection || initialPreference || initialRequireAll || adjustableEnvironmentKeys.some(key => initialRules[key]);
  const coverage = { matched: 0, unknown: 0 };
  if (selectedKeys.length) {
    for (const home of environmentCandidates) {
      let matched = true;
      let unknown = false;
      for (const key of selectedKeys) {
        const rule = rules[key];
        if (!rule) continue;
        const status = preferenceConditionStatus(home, key, rule);
        if (status === '정보 없음') unknown = true;
        if (status !== '조건 충족') matched = false;
      }
      if (matched) coverage.matched += 1;
      if (unknown) coverage.unknown += 1;
    }
  }

  useEffect(() => {
    if (focusCriteria) jumpToCriteria();
  }, [focusCriteria]);

  useEffect(() => {
    if (!focusCriterion) return;
    const detail = document.getElementById('criterion-info-'+focusCriterion);
    detail?.querySelector('summary')?.focus({preventScroll:true});
    detail?.scrollIntoView({block:'start'});
  }, [focusCriterion]);

  function jumpToCriteria() {
    criteriaHeading.current?.focus({ preventScroll: true });
    criteriaHeading.current?.scrollIntoView({ block: 'start' });
  }

  return <div className="service-intro">
    <section className="service-intro-hero" aria-labelledby="service-intro-heading">
      <div className="service-intro-container service-intro-hero-grid">
        <div className="service-intro-copy">
          <h1 id="service-intro-heading">집을 고르는 일, <span>일상을 고르는 일.</span></h1>
          <p className="service-intro-places">숲세권, 역세권, 공세권, 학세권.</p>
          <p>누군가는 퇴근 후 산책할 수 있는 공원이 가까운 집을, 누군가는 출퇴근이 편리한 집을, 또 누군가는 좋아하는 카페와 문화시설을 가까이에서 즐길 수 있는 집을 원합니다.</p>
          <p>사람마다 살아가는 방식이 다르듯, 좋은 집의 기준도 다릅니다.</p>
          <div className="service-intro-actions">
            <button type="button" className="service-intro-primary" onClick={jumpToCriteria}>나의 주거 취향 알아보기</button>
            <button type="button" className="service-intro-secondary" onClick={onBrowse}>매물 둘러보기</button>
          </div>
        </div>
        <figure className="service-intro-map">
          <img src="/seongnam-parks-preview.png" width="416" height="440" alt="성남시 행정동별 공원환경 점수 지도" />
          <figcaption><strong>성남시 공원환경</strong><span>행정동 단위 비교</span></figcaption>
        </figure>
      </div>
    </section>
    <div className="service-intro-container service-intro-context">
      <section aria-labelledby="intro-different-information">
        <h2 id="intro-different-information">같은 집 찾기, 다른 정보</h2>
        <p>아파트를 알아볼 때는 주변 녹지, 교통, 편의시설 등 다양한 주거환경 정보를 비교적 쉽게 확인할 수 있습니다.</p>
        <p>하지만 원룸, 빌라, 다세대주택과 같은 비아파트 주거지를 알아볼 때는 어떨까요? 가격, 위치, 면적 외에 내가 살아갈 환경에 대한 정보를 얻기는 상대적으로 어렵습니다. 여름에 얼마나 더운 동네인지, 산책할 공간은 충분한지, 주변에 어떤 상권이 형성되어 있는지는 직접 방문하거나 살아본 뒤에야 알게 되는 경우도 많습니다.</p>
        <p><strong>주거 형태가 다르다고 해서, 주거환경을 알아볼 수 있는 기회까지 달라져야 할까요?</strong></p>
      </section>
      <section aria-labelledby="intro-open-data">
        <h2 id="intro-open-data">데이터는 이미 있었습니다.</h2>
        <p>우리가 살아가는 환경에 관한 다양한 정보는 이미 공공데이터 속에 존재합니다. 다만 이러한 정보가 흩어져 있어 집을 구하는 과정에서 활용하기 어려웠습니다.</p>
        <p>취향세권은 환경·공간 데이터와 부동산 매물정보를 연결하여, 기존의 집 찾기에서 확인하기 어려웠던 주거환경을 한눈에 살펴볼 수 있도록 합니다.</p>
      </section>
    </div>
    <section className="service-intro-metrics" aria-labelledby="intro-information">
      <div className="service-intro-container">
        <h2 id="intro-information">당신의 일상에는 무엇이 중요한가요?</h2>
        <p>항목을 열면 의미와 확인 방법을 볼 수 있어요.</p>
        <EnvironmentInformation introduction focusCriterion={focusCriterion}/>
        <p>미처 생각하지 못했던 주거환경을 발견하고, 나에게 중요한 요소를 집을 고르는 기준에 더해 보세요.</p>
      </div>
    </section>
    <div className="service-intro-container service-intro-conclusion">
      <section aria-labelledby="intro-your-home">
        <h2 id="intro-your-home">모두에게 좋은 집보다, 나에게 좋은 집.</h2>
        <p>취향세권은 모든 사람에게 하나의 좋은 집을 제안하지 않습니다.</p>
        <p>더 비싼 집을 찾는 것이 아니라, 주어진 조건 안에서 나의 생활 방식에 더 잘 맞는 집을 찾는 것.</p>
        <p>어떤 형태의 집에 살든, 누구나 자신이 살아갈 환경을 충분히 알고 선택할 수 있는 것.</p>
        <p>그것이 취향세권이 만들고 싶은 변화입니다.</p>
        <div className="service-intro-start" aria-labelledby="intro-criteria">
          <h3 id="intro-criteria" tabIndex={-1} ref={criteriaHeading}>당신만의 취향세권을 찾아보세요.</h3>
          <p>항목을 고르고, 나에게 맞는 조건을 설정해 보세요.</p>
          <div className="service-intro-preference-options" role="group" aria-label="중요한 생활환경 항목">
            <label className="commute-preference-toggle">
              <input type="checkbox" checked={commuteSelected} onChange={event => setCommuteSelected(event.currentTarget.checked)} />
              출퇴근
            </label>
            {adjustableEnvironmentKeys.map(key => <label key={key} className="commute-preference-toggle">
              <input type="checkbox" checked={!!rules[key]} onChange={event => {
                const checked = event.currentTarget.checked;
                setRules(previous => ({ ...previous, [key]: checked ? { ...defaultEnvironmentPreference(key, 2), required: false } : undefined }));
              }} />
              {adjustableEnvironment[key].title}
            </label>)}
          </div>
          {commuteSelected ? <div className="service-intro-commute">
            <WorkplacePicker workplace={destination} onChange={setDestination} />
            <label className="service-intro-commute-time">
              편도 목표 시간
              <select aria-label="편도 목표 시간" value={minutes} onChange={event => setMinutes(event.currentTarget.value)}>
                {commuteLimits.map(limit => <option key={limit} value={limit}>{limit}분 이내</option>)}
              </select>
            </label>
            <CommutePreferenceFields preference={preference} requiredByAll={requireAll} onChange={setPreference} />
            <p className="service-intro-commute-note">설정한 조건과 중요도를 실제 매물 비교에 반영해요.</p>
            <p className="service-intro-commute-note">{departure} 집에서 출발 · 경로 조회 시 집과 목적지 좌표를 경로 서비스로 보내요.</p>
          </div> : null}
          {selectedKeys.map(key => {
            const rule = rules[key];
            return rule && <EnvironmentPreferenceFields key={key} criterion={key} rule={rule} requiredByAll={requireAll}
              onChange={next => setRules(previous => ({ ...previous, [key]: next }))}/>;
          })}
          {!commuteSelected && !selectedKeys.length && <p>위에서 항목을 고르면 거리·시간·금액과 중요도를 직접 설정할 수 있어요.</p>}
          {selectedKeys.length > 0 && <p className="service-intro-environment-summary" role="status">
            현재 지역·예산 후보 {environmentCandidates.length.toLocaleString('ko-KR')}곳 중 {conditionScope} 조건을 모두 충족한 매물 {coverage.matched.toLocaleString('ko-KR')}곳 · {conditionScope} 정보 확인 필요 {coverage.unknown.toLocaleString('ko-KR')}곳
            {commuteSelected && <small>이동 시간은 동네 후보에서 확인해요.</small>}
          </p>}
          <RequireAllPreferences checked={requireAll} hasSelection={hasSelection} onChange={setRequireAll}/>
          <div className="service-intro-actions">
            <button type="button" className="service-intro-primary" disabled={!canApply}
              onClick={() => onApply(rules, requireAll && hasSelection, commuteSelected ? { workplace: destination, minutes, preference } : undefined)}>
              이 취향으로 집 찾기
            </button>
            <button type="button" className="service-intro-secondary" onClick={onBrowse}>매물 둘러보기</button>
          </div>
        </div>
      </section>
    </div>
    <footer className="service-intro-footer">
      <p className="service-intro-container"><strong>취향세권은</strong> 집을 찾을 때 주거 환경을 함께 비교할 수 있는 서비스입니다.</p>
    </footer>
  </div>;
}

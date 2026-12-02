import { BookOpen, Building2, Info, RotateCcw, ThermometerSun, TrainFront, Trees, Zap } from 'lucide-react';
import { adjustableEnvironment, adjustableEnvironmentKeys, defaultEnvironmentPreference, quickWalkingLimits, zoningKeys, zoningTypes, defaultZoningType, type AdjustableEnvironmentKey, type EnvironmentRules, type ZoningType } from './preference-settings';
import { commuteLimits } from './search-session';
import { walkingMetersPerMinute, walkingMinutes } from './walking';

export type QuickCriterion = AdjustableEnvironmentKey | 'commute';
const icons = { parkNearby: Trees, libraryNearby: BookOpen, lowEnergy: Zap, mildHeat: ThermometerSun, neighborhoodZoning: Building2 };
const isWalk = (key: QuickCriterion) => key === 'parkNearby' || key === 'libraryNearby';
export default function HomeCriteria({ rules, setRules, minutes, setMinutes, workplace, openDestination, openInfo, openAdvanced, departure, changed, searchLabel, reset }: {
  rules: EnvironmentRules; setRules: (rules: EnvironmentRules) => void; minutes: string; setMinutes: (v: string) => void; workplace: string;
  openDestination: () => void; openInfo: (key: QuickCriterion) => void; openAdvanced: () => void;
  departure: string; changed: boolean; searchLabel: string; reset: () => void;
}) {
  const count = Number(!!minutes) + adjustableEnvironmentKeys.filter(key => rules[key]).length;
  function update(key: AdjustableEnvironmentKey, value: string) {
    const prev = rules[key];
    const defaults = { ...defaultEnvironmentPreference(key, 2), required: true };
    const zone = value as ZoningType;
    setRules({ ...rules, [key]: !value ? undefined : key === 'neighborhoodZoning'
      ? { ...defaults, ...prev, zone, threshold: prev?.zone === zone ? prev.threshold : zoningTypes[zone].defaultThreshold }
      : { ...defaults, ...prev, threshold: Number(value) } });
  }
  const info = (key: QuickCriterion, label: string) => <button type="button" className="home-criterion-info" aria-label={label+' 설명 보기'} onClick={() => openInfo(key)}><Info size={16} aria-hidden="true"/></button>;
  return <section className="home-criteria" id="home-criteria" aria-labelledby="home-criteria-title">
    <header className="home-criteria-head">
      <div><h2 id="home-criteria-title">내 취향에 맞는 집을 찾아보세요!</h2><span aria-live="polite">{count ? count+'개 기준 선택' : '나의 집 찾기 기준'}</span></div>
      {count > 0 && <button type="button" onClick={reset}><RotateCcw size={14} aria-hidden="true"/>기준 초기화</button>}
    </header>
    <span className="home-criteria-swipe">옆으로 밀어 나머지 기준 보기</span>
    <div className="home-criteria-grid" role="group" aria-label="개인화 기준 6개">
      <div className="home-criterion" data-active={!!minutes}>
        <div className="home-criterion-heading"><TrainFront size={17} aria-hidden="true"/><label htmlFor="commute-limit">출퇴근 편의</label>{info('commute','출퇴근 편의')}</div>
        <button className="home-criterion-place" type="button" aria-label={'학교·직장 위치 변경: '+workplace} onClick={openDestination}>{workplace}</button>
        <select id="commute-limit" aria-label="출퇴근 편도 소요 시간" value={minutes} onChange={e=>setMinutes(e.currentTarget.value)}>
          <option value="">선택 안 함</option>{commuteLimits.map(n=><option key={n} value={n}>{n}분 이내</option>)}
        </select>
      </div>
      {adjustableEnvironmentKeys.map(key=>{
        const rule = rules[key], Icon = icons[key], label = key === 'libraryNearby' ? '작은도서관' : adjustableEnvironment[key].title;
        const walking = isWalk(key);
        const thresholds = walking ? quickWalkingLimits : adjustableEnvironment[key].options;
        const allThresholds = rule && !thresholds.includes(rule.threshold) ? [...thresholds,rule.threshold].sort((a,b)=>a-b) : thresholds;
        return <div className="home-criterion" data-active={!!rule} key={key}>
          <div className="home-criterion-heading"><Icon size={17} aria-hidden="true"/><label htmlFor={'quick-'+key}>{label}</label>{info(key,label)}</div>
          <select id={'quick-'+key} value={key==='neighborhoodZoning' ? (rule ? rule.zone ?? defaultZoningType : '') : rule?.threshold ?? ''} onChange={e=>update(key,e.currentTarget.value)}>
            <option value="">선택 안 함</option>
            {key==='neighborhoodZoning' ? zoningKeys.map(zone => <option key={zone} value={zone}>{zoningTypes[zone].label}</option>)
              : allThresholds.map(n=><option key={n} value={n}>{walking ? `약 ${walkingMinutes(n)}분 이내${n%walkingMetersPerMinute ? ' (기존 기준)' : ''}` : key==='mildHeat' ? `덜 더운 동네 상위 ${n}%` : `월 ${n.toLocaleString('ko-KR')}원 이하`}</option>)}
          </select>
          {key==='neighborhoodZoning' && rule && <small>지정 면적 {rule.threshold}% 이상</small>}
        </div>;
      })}
    </div>
    <footer className="home-criteria-footer">
      <div><button type="button" onClick={openAdvanced}>개인화 상세 설정</button><small>공원·작은도서관 도보 시간은 직선거리 기준 추정치예요.</small>
      {!!minutes && <small>{departure} 출발 · 경로 조회 시 집과 목적지 좌표를 경로 서비스로 보내요.</small>}</div>
      <button type="submit" className="home-criteria-apply" disabled={!changed}>조건 적용하기</button><button type="submit" className="home-criteria-apply home-criteria-mobile-submit">{changed ? '조건 적용하기' : searchLabel}</button>
    </footer>
  </section>;
}

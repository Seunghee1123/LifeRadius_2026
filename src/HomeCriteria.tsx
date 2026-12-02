import { useId } from 'react';
import { Settings2, BookOpen, Building2, Info, RotateCcw, ThermometerSun, TrainFront, Trees, Zap } from 'lucide-react';
import { adjustableEnvironment, adjustableEnvironmentKeys, defaultEnvironmentPreference, quickWalkingLimits, quickEnergyLimits, quickHeatLimits, zoningKeys, zoningTypes, defaultZoningType, type AdjustableEnvironmentKey, type EnvironmentRules, type ZoningType } from './preference-settings';
import { quickCommuteLimits } from './search-session';
import { walkingMetersPerMinute, walkingMinutes } from './walking';

export type QuickCriterion = AdjustableEnvironmentKey | 'commute';
const icons = { parkNearby: Trees, libraryNearby: BookOpen, lowEnergy: Zap, mildHeat: ThermometerSun, neighborhoodZoning: Building2 };
const isWalk = (key: QuickCriterion) => key === 'parkNearby' || key === 'libraryNearby';
const criterionInfo: Record<QuickCriterion, string> = {
  commute: '학교·직장까지 예상 편도 시간',
  parkNearby: '가장 가까운 공원까지 도보 시간',
  libraryNearby: '가장 가까운 공립 작은도서관까지 도보 시간',
  lowEnergy: '동네의 월 전기·가스 비용 참고값',
  mildHeat: '가장 더운 구역의 비율이 낮은 동부터 비교',
  neighborhoodZoning: '동네에서 주거·상업지역으로 지정된 면적',
};
export default function HomeCriteria({ rules, setRules, minutes, setMinutes, openInfo, openAdvanced, openMore, departure, changed, searchLabel, reset }: {
  rules: EnvironmentRules; setRules: (rules: EnvironmentRules) => void; minutes: string; setMinutes: (v: string) => void;
  openInfo: (key: QuickCriterion) => void; openAdvanced: () => void; openMore: () => void;
  departure: string; changed: boolean; searchLabel: string; reset: () => void;
}) {
  const infoId = useId();
  const count = Number(!!minutes) + adjustableEnvironmentKeys.filter(key => rules[key]).length;
  function update(key: AdjustableEnvironmentKey, value: string) {
    const prev = rules[key];
    const defaults = { ...defaultEnvironmentPreference(key, 2), required: true };
    const zone = value as ZoningType;
    setRules({ ...rules, [key]: !value ? undefined : key === 'neighborhoodZoning'
      ? { ...defaults, ...prev, zone, threshold: prev?.zone === zone ? prev.threshold : zoningTypes[zone].defaultThreshold }
      : { ...defaults, ...prev, threshold: Number(value) } });
  }
  const info = (key: QuickCriterion, label: string) => {
    const id = infoId + '-' + key;
    const basis = key === 'commute' ? `${departure} 출발 기준 · 시간표 기반 예상`
      : isWalk(key) ? '직선거리 기준 추정'
      : key === 'lowEnergy' ? '33㎡ 기준 · 실제 청구액과 다를 수 있음'
      : key === 'mildHeat' ? '성남 50개 동 · 열환경 10등급 면적 기준'
      : '용도지역 지정 면적 기준';
    return <>
      <button type="button" className="home-criterion-info" aria-label={label+' 설명 보기'} popoverTarget={id}
        onClick={e => {
          const trigger = e.currentTarget.getBoundingClientRect();
          const panel = document.getElementById(id);
          if (!panel) return;
          panel.style.left = Math.max(12, Math.min(trigger.right - 264, window.innerWidth - 276)) + 'px';
          panel.style.top = Math.max(8, Math.min(trigger.bottom + 6, window.innerHeight - 142)) + 'px';
        }}><Info size={16} aria-hidden="true"/></button>
      <div id={id} popover="auto" className="criterion-popover" aria-label={label+' 기준'}>
        <strong>{criterionInfo[key]}</strong><small>{basis}</small>
        <button type="button" onClick={e => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); openInfo(key); }}>더 알아보기</button>
      </div>
    </>;
  };
  return <section className="home-criteria" id="home-criteria" aria-labelledby="home-criteria-title">
    <header className="home-criteria-head">
      <div><h2 id="home-criteria-title">나의 집 찾기 기준</h2>{count > 0 && <span aria-live="polite">{count}개 선택</span>}</div>
      {count > 0 && <button type="button" onClick={reset}><RotateCcw size={14} aria-hidden="true"/>기준 초기화</button>}
    </header>
    <span className="home-criteria-swipe">옆으로 밀어 나머지 기준 보기</span>
    <div className="home-criteria-grid" role="group" aria-label="개인화 기준 6개">
      <div className="home-criterion" data-active={!!minutes}>
        <div className="home-criterion-heading"><TrainFront size={17} aria-hidden="true"/><label htmlFor="commute-limit">출퇴근</label>{info('commute','출퇴근')}</div>
        <select id="commute-limit" aria-label="출퇴근 편도 소요 시간" value={minutes} onChange={e=>setMinutes(e.currentTarget.value)}>
          <option value="">선택 안 함</option>{[...new Set([...quickCommuteLimits, ...(minutes ? [minutes] : [])])].sort((a,b)=>Number(a)-Number(b)).map(n=><option key={n} value={n}>{n}분 이내</option>)}
        </select>
      </div>
      {adjustableEnvironmentKeys.map(key=>{
        const rule = rules[key], Icon = icons[key], label = adjustableEnvironment[key].title;
        const walking = isWalk(key);
        const thresholds = walking ? quickWalkingLimits : key === 'lowEnergy' ? quickEnergyLimits : key === 'mildHeat' ? quickHeatLimits : adjustableEnvironment[key].options;
        const allThresholds = rule && !thresholds.includes(rule.threshold) ? [...thresholds,rule.threshold].sort((a,b)=>a-b) : thresholds;
        return <div className="home-criterion" data-active={!!rule} key={key}>
          <div className="home-criterion-heading"><Icon size={17} aria-hidden="true"/><label htmlFor={'quick-'+key}>{label}</label>{info(key,label)}</div>
          <select aria-label={label} id={'quick-'+key} value={key==='neighborhoodZoning' ? (rule ? rule.zone ?? defaultZoningType : '') : rule?.threshold ?? ''} onChange={e=>update(key,e.currentTarget.value)}>
            <option value="">선택 안 함</option>
            {key==='neighborhoodZoning' ? zoningKeys.map(zone => <option key={zone} value={zone}>{zoningTypes[zone].label}</option>)
              : allThresholds.map(n=><option key={n} value={n}>{walking ? `약 ${walkingMinutes(n)}분 이내${n%walkingMetersPerMinute ? ' (기존 기준)' : ''}` : key==='mildHeat' ? `덜 더운 편 상위 ${n}%` : `월 ${n.toLocaleString('ko-KR')}원 이하`}</option>)}
          </select>
          {key==='neighborhoodZoning' && rule && <small>지정 면적 {rule.threshold}% 이상</small>}
        </div>;
      })}
    </div>
    <footer className="home-criteria-footer">
      <div className="home-criteria-tools"><button className="home-criteria-advanced" type="button" onClick={openAdvanced}><Settings2 size={16} aria-hidden="true"/>상세 설정</button><button className="home-more-button" type="button" onClick={openMore}>상세 조건</button></div>
      <button type="submit" className="home-criteria-apply" aria-disabled={!changed} onClick={e=>{if(!changed)e.preventDefault();}}>조건 적용하기</button><button type="submit" className="home-criteria-apply home-criteria-mobile-submit">{changed ? '조건 적용하기' : searchLabel}</button>
    </footer>
  </section>;
}

import { BookOpen, BriefcaseBusiness, Building2, ChevronDown, ThermometerSun, Trees, Zap } from 'lucide-react';
import { applyEnvironmentRule, emptyDetailFilters, environmentConditionLabel, environmentCriteria, selectedEnvironmentRules, type DetailFilters } from './listings';
import { adjustableEnvironmentKeys, isAdjustableEnvironmentKey } from './preference-settings';
import EnvironmentInformation from './EnvironmentInformation';
import EnvironmentPreferenceFields from './EnvironmentPreferenceFields';
import RequireAllPreferences from './RequireAllPreferences';
import './environment-filters.css';

const icons = { parkNearby: Trees, mildHeat: ThermometerSun, libraryNearby: BookOpen, lowEnergy: Zap, neighborhoodZoning: Building2, avoidNightlifeRecord: Building2 };

export function appliedConditions(value: DetailFilters) {
  const selected: {label: string; key: keyof DetailFilters}[] = [];
  if (value.maxPrice) selected.push({ key: 'maxPrice', label: `보증금 ${value.maxPrice}만원 이하` });
  if (value.maxRent) selected.push({ key: 'maxRent', label: `월세 ${value.maxRent}만원 이하` });
  if (value.maxMonthlyTotal) selected.push({ key: 'maxMonthlyTotal', label: `월세+관리비 ${value.maxMonthlyTotal}만원 이하` });
  if (value.minArea) selected.push({ key: 'minArea', label: `면적 ${value.minArea}㎡ 이상` });
  if (value.maxArea) selected.push({ key: 'maxArea', label: `면적 ${value.maxArea}㎡ 이하` });
  if (value.workplaceRadiusKm) selected.push({ key: 'workplaceRadiusKm', label: `목적지 반경 ${value.workplaceRadiusKm}km` });
  for (const { key, choice } of environmentCriteria) {
    if (value[key]) selected.push({ key, label: `${value[key] === 'prefer' ? '선호' : '필수'} · ${environmentConditionLabel(value, key, choice)}` });
  }
  return selected;
}

export function clearCondition(key: keyof DetailFilters, value: DetailFilters): Partial<DetailFilters> {
  if (isAdjustableEnvironmentKey(key)) return applyEnvironmentRule(value, key, undefined);
  return { [key]: emptyDetailFilters[key] };
}

export function EnvironmentFilters({ value, change, workplaceName, compact = false, includesCommute = false }: {
  value: DetailFilters;
  change: (patch: Partial<DetailFilters>) => void;
  workplaceName?: string;
  compact?: boolean;
  includesCommute?: boolean;
}) {
  const rules = selectedEnvironmentRules(value);
  const hasEnvironmentSelection = adjustableEnvironmentKeys.some(key => rules[key]);
  return <fieldset className={`environment-filters${compact ? ' environment-compact' : ''}`}>
    <legend>생활환경 기준</legend>
    <p className="environment-hint">선호 조건과 중요도는 매물 순서에 반영해요. 필수 조건은 충족한 집만 남겨요.</p>
    <EnvironmentInformation/>
    <RequireAllPreferences checked={value.requireAllPreferences} hasSelection={hasEnvironmentSelection || includesCommute}
      onChange={requireAllPreferences => change({ requireAllPreferences })}/>
    <div className="environment-grid">
      {environmentCriteria.filter(({ key }) => key !== 'avoidNightlifeRecord' || value[key]).map(({ key, title, choice, basis }) => {
        const Icon = icons[key];
        const requiredByAll = value.requireAllPreferences && isAdjustableEnvironmentKey(key);
        const priority = value[key];
        return <label className={`environment-check${value[key] ? ' is-selected' : ''}`} key={key}>
          <Icon className="environment-icon" size={20} aria-hidden="true"/>
          <span className="environment-description">
            <strong>{title}</strong>
            <span>{environmentConditionLabel(value, key, choice)}</span>
            {!compact && <small>{basis}</small>}
          </span>
          <span className="environment-select">
            <select aria-label={`${title} 적용 방식`} value={priority && (requiredByAll || priority === true) ? 'required' : priority || ''}
              onChange={event => {
                const selected = event.currentTarget.value;
                if (!selected) change(clearCondition(key, value));
                else change({ [key]: requiredByAll ? priority || 'prefer' : selected === 'prefer' ? 'prefer' : true });
              }}>
              <option value="">선택 안 함</option>{!requiredByAll && <option value="prefer">선호</option>}<option value="required">필수</option>
            </select><ChevronDown size={14} aria-hidden="true"/>
          </span>
        </label>;
      })}
    </div>
    {hasEnvironmentSelection && <details className="environment-preference-settings">
      <summary>{value.lowEnergy || value.mildHeat || value.neighborhoodZoning ? '조건과 중요도 설정' : '거리와 중요도 설정'}</summary>
      {adjustableEnvironmentKeys.map(key => {
        const rule = rules[key];
        return rule && <EnvironmentPreferenceFields key={key} criterion={key} rule={rule} requiredByAll={value.requireAllPreferences}
          onChange={next => change(applyEnvironmentRule(value, key, next))}/>;
      })}
    </details>}
    {!compact && <label className="environment-workplace">
      <BriefcaseBusiness className="environment-icon" size={20} aria-hidden="true"/>
      <span className="environment-description"><strong>목적지까지 직선거리</strong><small>{workplaceName} 기준 · 대중교통 시간은 매물 상세에서 확인</small></span>
      <span className="environment-select">
        <select aria-label="목적지까지 직선거리" value={value.workplaceRadiusKm} onChange={e => change({ workplaceRadiusKm: e.target.value })}>
          <option value="">제한 없음</option>{[2,5,10].map(km => <option key={km} value={km}>{km}km 이내</option>)}
        </select><ChevronDown size={14} aria-hidden="true"/>
      </span>
    </label>}
  </fieldset>;
}

import { walkingLabel } from './walking';
import { adjustableEnvironment, defaultZoningType, environmentThresholdOptions, heatScope, preferenceImportance, zoningKeys, zoningScope, zoningTypes,
  type AdjustableEnvironmentKey, type EnvironmentRule } from './preference-settings';

export default function EnvironmentPreferenceFields({ criterion, rule, requiredByAll = false, onChange }: {
  criterion: AdjustableEnvironmentKey;
  rule: EnvironmentRule;
  requiredByAll?: boolean;
  onChange: (rule: EnvironmentRule) => void;
}) {
  const { title, label, rangeUnit, requiredLabel, basis } = adjustableEnvironment[criterion];
  const zone = rule.zone ?? defaultZoningType;
  const options = environmentThresholdOptions(criterion, zone).filter(limit => criterion !== 'mildHeat' || limit !== 100 || rule.threshold === 100);
  return <fieldset className="environment-preference-fields">
    <legend>{title} 기준</legend>
    <div className="environment-preference-controls">
      {criterion === 'neighborhoodZoning' && <label>선호 용도지역
        <select aria-label="선호 용도지역" value={zone} onChange={event => {
          const next = zoningKeys.find(type => type === event.currentTarget.value);
          if (next) onChange({ ...rule, zone: next, threshold: zoningTypes[next].defaultThreshold });
        }}>
          {zoningKeys.map(type => <option key={type} value={type}>{zoningTypes[type].label}</option>)}
        </select>
      </label>}
      <label>{label}
        <select aria-label={label} value={rule.threshold} onChange={event => {
          const threshold = Number(event.currentTarget.value);
          if (options.includes(threshold)) onChange({ ...rule, threshold });
        }}>
          {options.map(limit => <option key={limit} value={limit}>{criterion === 'mildHeat' ? '덜 더운 편 상위 ' + limit + '%' : criterion === 'parkNearby' || criterion === 'libraryNearby' ? `도보 ${walkingLabel(limit)} 이내 · ${limit.toLocaleString('ko-KR')}m` : limit.toLocaleString('ko-KR') + rangeUnit}</option>)}
        </select>
      </label>
      <label>나에게 얼마나 중요한가요?
        <select aria-label={`${title} 중요도`} value={rule.importance} onChange={event => {
          const importance = preferenceImportance.find(option => option.value === Number(event.currentTarget.value))?.value;
          if (importance) onChange({ ...rule, importance });
        }}>
          {preferenceImportance.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    <p className="environment-preference-note">{basis}{criterion === 'lowEnergy' && ' 실제 청구액은 집과 사용량에 따라 달라요.'}</p>
    {criterion === 'mildHeat' && <p className="environment-preference-note">{heatScope}</p>}
    {criterion === 'neighborhoodZoning' && <p className="environment-preference-note">{zoningScope}</p>}
    <label className="commute-preference-toggle">
      <input type="checkbox" checked={rule.required || requiredByAll} disabled={requiredByAll} onChange={event => onChange({ ...rule, required: event.currentTarget.checked })} />
      {requiredLabel}
    </label>
  </fieldset>;
}

import { preferenceImportance } from './preference-settings';
import type { CommutePreference } from './search-session';
import './commute-preference.css';

export default function CommutePreferenceFields({ preference, requiredByAll = false, onChange }: {
  preference: CommutePreference;
  requiredByAll?: boolean;
  onChange: (value: CommutePreference) => void;
}) {
  return <fieldset className="commute-preference-fields">
    <legend>출퇴근 기준</legend>
    <label className="commute-preference-select">
      <span>나에게 얼마나 중요한가요?</span>
      <select aria-label="출퇴근 중요도" value={preference.importance} onChange={event => {
        const importance = preferenceImportance.find(option => String(option.value) === event.currentTarget.value)?.value;
        if (importance) onChange({ ...preference, importance });
      }}>
        {preferenceImportance.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="commute-preference-toggle">
      <input type="checkbox" checked={preference.required || requiredByAll} disabled={requiredByAll} onChange={event => onChange({ ...preference, required: event.currentTarget.checked })} />
      이동 시간을 필수로 적용
    </label>
  </fieldset>;
}

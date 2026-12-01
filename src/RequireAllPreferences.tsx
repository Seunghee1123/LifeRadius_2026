export default function RequireAllPreferences({ checked, hasSelection, onChange }: {
  checked: boolean;
  hasSelection: boolean;
  onChange: (checked: boolean) => void;
}) {
  if (!checked && !hasSelection) return null;
  return <div className="require-all-preferences">
    <label className="commute-preference-toggle">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.currentTarget.checked)} />
      선택한 조건을 모두 충족하는 매물만 보기
    </label>
    {checked && <small>끄면 항목별 선호·필수 설정으로 돌아가요.</small>}
  </div>;
}

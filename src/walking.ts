export const walkingMetersPerMinute = 75;

export function walkingMinutes(distanceM: number | null): number | null {
  if (distanceM === null || !Number.isFinite(distanceM) || distanceM < 0) return null;
  return Math.ceil(distanceM / walkingMetersPerMinute);
}

export function walkingLabel(distanceM: number | null) {
  const minutes = walkingMinutes(distanceM);
  if (minutes === null) return '시간 미확인';
  return minutes === 0 ? '1분 미만' : `약 ${minutes}분`;
}

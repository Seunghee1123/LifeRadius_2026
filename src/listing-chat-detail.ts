import { maintenanceLabel, money, moneyUnit, monthlyTotal, workplaceDistanceKm, type Listing } from './listings.ts';
import { walkingLabel } from './walking.ts';
import type { Workplace } from './workplace.ts';

const ordinal = /([1-3])\s*번(?:째)?|(첫\s*번째|첫째|두\s*번째|둘째|세\s*번째|셋째)/g;
const ordinalIndex = (word: string) => /첫/.test(word) ? 0 : /두|둘/.test(word) ? 1 : 2;
const price = (value: number | null) => value === null ? '미정' : money(value) + moneyUnit(value);

/** Resolve explicit references to the cards in the last batch, using their source data. */
export function describeChatCandidates(
  question: string,
  results: { items: Listing[]; reasons: Record<string, string[]> },
  workplace: Workplace,
): string | null {
  const text = question.normalize('NFKC').trim();
  const indices = [...new Set([...text.matchAll(ordinal)].map(m => m[1] ? Number(m[1]) - 1 : ordinalIndex(m[2])))];
  if (!indices.length || !/(매물|후보|방은|집은|집이|집을|집의|비교|차이|관리비|보증금|얼마|몇\s*층|면적|추천.{0,4}이유|왜.{0,4}추천)/.test(text)) return null;
  if (!/(비교|차이|어때|어떤|궁금|알려|얼마|설명|몇\s*층|어디|왜|이유|어느|어떻|더\s*(넓|싼|저렴|가까)|[?？]|(?:관리비|월세|보증금|면적)(?:는|은)?\s*$)/.test(text)) return null;
  if (/(?:찾|검색|제외|빼|말고|상한|이하|이상|바꿔|보여\s*줘|골라\s*줘)/.test(text)) return null;
  if (indices.some(index => !results.items[index])) return `방금 보여드린 매물은 ${results.items.length}개예요. 궁금한 매물의 번호를 알려주세요.`;
  if (/주차|반려|애완|방음|채광|치안|입주|계약|실시간|풀옵션|엘리베이터|역세권|리모델링/.test(text))
    return '그 항목은 이 매물 자료만으로 확인하기 어려워요. 매물 카드를 열면 상세 정보에서 매물 원문을 확인할 수 있어요.';

  const fee = /관리비|총액|합계/.test(text);
  const commute = /직장|회사|출퇴근|출근|퇴근/.test(text);
  const park = /공원|녹지/.test(text);
  const library = /도서관/.test(text);
  const cost = /월세|보증금|저렴|가격|싼/.test(text);
  const space = /면적|평수|넓|층/.test(text);
  const general = !(fee || commute || park || library || cost || space);
  const lines = indices.map(index => {
    const home = results.items[index];
    const parts: string[] = [];
    if (general || cost) parts.push(`보증금 ${price(home.depositKrw)}, 월세 ${price(home.monthlyRentKrw)}`);
    if (general || space) parts.push([home.areaM2 !== null && `${home.areaM2}㎡`, home.floor].filter(Boolean).join(' · '));
    if (fee) {
      parts.push(`관리비 ${maintenanceLabel(home)}`);
      const total = monthlyTotal(home);
      parts.push(total === null ? '월세와 관리비 합계는 확인이 필요해요' : `월세와 관리비 합계 ${price(total)}`);
    }
    if (commute) {
      const km = workplaceDistanceKm(home, workplace);
      parts.push(km === null ? '직장 거리 미확인' : `설정한 직장까지 직선 약 ${Number(km.toFixed(2))}km`);
    }
    if (park) parts.push(home.parkDistanceM === null ? '공원 거리 미확인' : `공원 경계까지 도보 ${walkingLabel(home.parkDistanceM)}`);
    if (library) parts.push(home.libraryDistanceM === null ? '작은도서관 거리 미확인' : `작은도서관까지 도보 ${walkingLabel(home.libraryDistanceM)}`);
    if (general && results.reasons[home.id]?.length) parts.push(...results.reasons[home.id].slice(0, 1));
    return `${index + 1}번 ${home.legalDong} ${home.type} · ${parts.filter(Boolean).join(' / ')}`;
  });
  if (commute) lines.push('각 집의 대중교통 출근·퇴근 시간은 매물 카드를 열면 확인할 수 있어요.');
  else if (general && indices.length > 1) lines.push('매달 낼 월세와 집의 넓이 중 어느 쪽이 더 중요한가요?');
  return lines.join('\n');
}

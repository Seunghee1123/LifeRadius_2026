import { workplaceDistanceKm, type Listing } from './listings.ts';
import type { ChatCriteria } from './listing-chat-types.ts';
import type { Workplace } from './workplace.ts';

const number = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const wan = (value: number) => `${number(value / 10000)}만원`;
const ordinal = ['첫 번째', '두 번째', '세 번째'];

// Compare only the cards in this answer so "첫 번째" always means the visible first card.
function compareShown(items: Listing[], c: ChatCriteria, workplace: Workplace) {
  const first = items[0];
  if (items.length < 2) return '';
  const sameRent = items.every(h => h.monthlyRentKrw === first.monthlyRentKrw);
  const workplaceDistances = c.sort === 'workplace' ? items.map(h => workplaceDistanceKm(h, workplace)) : [];
  const distance = workplaceDistances[0];
  const sameWorkplaceDistance = distance != null && workplaceDistances.every(km => km != null && number(km) === number(distance));
  function description(home: Listing) {
    if (home.monthlyRentKrw === null) return null;
    const rent = `월 ${wan(home.monthlyRentKrw)}`;
    if (c.sort === 'workplace' && !sameWorkplaceDistance) {
      const km = workplaceDistanceKm(home, workplace);
      return km === null ? null : `직장까지 직선 ${number(km)}km${sameRent ? '' : '에 ' + rent}`;
    }
    if (c.sort === 'park' || c.sort === 'library') {
      const park = c.sort === 'park';
      const distance = park ? home.parkDistanceM : home.libraryDistanceM;
      return distance === null ? null : `${park ? '공원' : '작은도서관'}까지 직선 ${number(distance)}m에 ${rent}`;
    }
    if (c.sort === 'deposit' || (sameRent && home.areaM2 === null))
      return home.depositKrw === null ? null : `보증금 ${wan(home.depositKrw)}에 ${rent}`;
    if (home.areaM2 === null) return null;
    if (sameRent && home.depositKrw !== null)
      return `보증금 ${wan(home.depositKrw)}에 ${number(home.areaM2)}㎡`;
    return `${number(home.areaM2)}㎡에 ${rent}`;
  }
  const lead = description(first);
  if (!lead) return '';
  // Highlight a lower-rent alternative to the top priority, or a larger alternative at similar rent.
  const alternatives = items.slice(1).map((home,i) => ({ home, position:i+1, text:description(home) }))
    .filter(option => option.text && option.text !== lead);
  if (c.sort && c.sort !== 'rent') alternatives.sort((a,b) => a.home.monthlyRentKrw! - b.home.monthlyRentKrw!);
  else alternatives.sort((a,b) => (b.home.areaM2 ?? 0) - (a.home.areaM2 ?? 0));
  const alt = alternatives[0];
  const equalDistance = sameWorkplaceDistance ? `보여드린 ${items.length}곳은 설정한 직장까지 모두 직선 약 ${number(distance)}km입니다. ` : '';
  const equalRent = sameRent && first.monthlyRentKrw !== null ? `월세는 모두 ${wan(first.monthlyRentKrw)}입니다. ` : '';
  if (!alt) return (equalDistance + equalRent).trim();
  return `${equalDistance}${equalRent}첫 번째는 ${lead}, ${ordinal[alt.position]}는 ${alt.text}입니다.`;
}

// Choose a real observed upper bound that narrows the current results while retaining a choice.
function nextBudget(candidates: Listing[], field: 'depositKrw' | 'monthlyRentKrw', current?: number) {
  const values = candidates.map(home => home[field]).filter((v): v is number => v !== null).sort((a,b) => a-b);
  if (values.length < 3 || values[0] === values.at(-1)) return null;
  const bound = values[Math.floor((values.length - 1) / 3)] / 10000;
  if (bound >= values.at(-1)! / 10000 || (current !== undefined && bound >= current)) return null;
  return bound;
}

export function guideChatResults(items: Listing[], candidates: Listing[], c: ChatCriteria, workplace: Workplace) {
  const suggestions: string[] = [];
  if (!candidates.length) {
    if (c.maxTotalMan != null) suggestions.push('관리비 포함 제한 없이');
    if (c.maxRentMan != null) suggestions.push('월세 제한 없이');
    if (c.maxDepositMan != null) suggestions.push('보증금 제한 없이');
    if (c.dong || c.district) suggestions.push('지역 제한 없이');
    if (c.parkNearby) suggestions.push('공원 조건 빼줘');
    if (c.libraryNearby) suggestions.push('도서관 조건 빼줘');
    return { comparison:'', nextQuestion:suggestions.length ? '어느 조건부터 풀어볼까요?' : '다른 예산이나 동네로 찾아볼까요?', suggestions:suggestions.slice(0,2) };
  }
  if (!items.length) return { comparison:'', nextQuestion:'', suggestions };
  const rent = nextBudget(candidates, 'monthlyRentKrw', c.maxRentMan);
  const deposit = nextBudget(candidates, 'depositKrw', c.maxDepositMan);
  if (c.sort && c.sort !== 'rent' && rent !== null && c.maxRentMan == null)
    suggestions.push(`월세 ${number(rent)}만원 이하로`);
  if (c.sort !== 'deposit' && deposit !== null && c.maxDepositMan == null)
    suggestions.push(`보증금 ${number(deposit)}만원 이하로`);
  if (!c.excludeBasement && items.some(home => /지층|지하/.test(home.floor)) && candidates.some(home => home.floor && !/지층|지하|미확인|미제공/.test(home.floor)))
    suggestions.push('반지하는 제외해줘');
  if (c.sort !== 'area' && candidates.some(home => home.areaM2 !== null && home.areaM2 > (items[0].areaM2 ?? 0)))
    suggestions.push('더 넓은 순으로');
  if (c.sort !== 'rent' && candidates.some(home => home.monthlyRentKrw !== null && home.monthlyRentKrw < (items[0].monthlyRentKrw ?? 0)))
    suggestions.push('월세 낮은 순으로');
  if (suggestions.length < 2 && !c.parkNearby && candidates.some(h => h.parkDistanceM !== null && h.parkDistanceM <= 500)
    && candidates.some(h => h.parkDistanceM === null || h.parkDistanceM > 500)) suggestions.push('공원 500m 이내로');
  let nextQuestion = '';
  if (suggestions.length) {
    if (suggestions[0].startsWith('보증금')) nextQuestion = '처음에 필요한 보증금을 더 줄여볼까요, 아니면 다른 조건이 더 중요한가요?';
    else if (suggestions[0].startsWith('월세')) nextQuestion = '이 중에서 한 달 월세를 더 줄이는 쪽으로 살펴볼까요?';
    else if (suggestions[0].includes('반지하')) nextQuestion = '반지층도 괜찮으세요? 원하면 지상층으로 좁혀볼게요.';
    else if (suggestions[0].includes('넓은')) nextQuestion = '같은 조건에서 면적이 더 넓은 집도 볼까요?';
    else nextQuestion = '공원을 걸어서 이용하기 쉬운 집으로 좁혀볼까요?';
  }
  return { comparison:compareShown(items,c,workplace), nextQuestion, suggestions:suggestions.slice(0,2) };
}

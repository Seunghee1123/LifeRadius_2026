import { districts, dongs } from './dong-data.ts';
import { dongByCode, emptyFilters, filterListings, inCategory, legalDongs, listings, monthlyTotal, workplaceDistanceKm, type Listing } from './listings.ts';
import { normalizeCriteria, type ChatCriteria } from './listing-chat-types.ts';
import { guideChatResults } from './listing-chat-guide.ts';
import { walkingLabel } from './walking.ts';
import type { Workplace } from './workplace.ts';

export type { ChatCriteria };
export const chatPageSize = 3;
const n = (value: number) => value.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const sortLabels = { rent: '월세 낮은 순', deposit: '보증금 낮은 순', area: '면적 넓은 순', park: '공원 가까운 순', library: '도서관 가까운 순', workplace: '직장 가까운 순' } as const;

function conditionLabels(c: ChatCriteria) {
  const labels: string[] = [];
  for (const place of [c.district, c.dong, c.type]) if (place) labels.push(place);
  if (c.maxDepositMan != null) labels.push(`보증금 ${n(c.maxDepositMan)}만원 이하`);
  if (c.maxRentMan != null) labels.push(`월세 ${n(c.maxRentMan)}만원 이하`);
  if (c.maxTotalMan != null) labels.push(`월세·관리비 합계 ${n(c.maxTotalMan)}만원 이하`);
  if (c.minAreaM2 != null) labels.push(`면적 ${n(c.minAreaM2)}㎡ 이상`);
  if (c.maxAreaM2 != null) labels.push(`면적 ${n(c.maxAreaM2)}㎡ 이하`);
  if (c.excludeBasement) labels.push('지하·반지하 제외');
  if (c.workplaceRadiusKm != null) labels.push(`설정 직장 반경 ${n(c.workplaceRadiusKm)}km`);
  if (c.parkNearby) labels.push('공원 500m 이내');
  if (c.libraryNearby) labels.push('공립 작은도서관 도보 약 10분 이내');
  if (c.lowEnergy) labels.push('동네 에너지 추정액 3만 5천원 이하');
  if (c.mildHeat) labels.push('동네 열환경 10등급 면적 10% 이하');
  if (c.avoidNightlifeRecord) labels.push('유흥주점 카드 기록이 있는 동 제외');
  if (c.sort) labels.push(sortLabels[c.sort]);
  return labels;
}

function matchReasons(home: Listing, c: ChatCriteria, workplace: Workplace) {
  const reasons: string[] = [];
  if (c.sort === 'area' && home.areaM2 !== null) reasons.push(`표시 면적 ${n(home.areaM2)}㎡`);
  if ((!c.sort || c.sort === 'rent') && c.maxRentMan != null && home.monthlyRentKrw !== null) {
    const remaining = c.maxRentMan - home.monthlyRentKrw / 10000;
    reasons.push(remaining > 0 ? `월세 상한보다 ${n(remaining)}만원 낮음` : '월세 상한에 맞음');
  }
  if (c.sort === 'deposit' && home.depositKrw !== null) reasons.push(`입주 시 보증금 ${n(home.depositKrw / 10000)}만원`);
  if (c.sort === 'rent' && c.maxRentMan == null && c.maxTotalMan == null) {
    const total = monthlyTotal(home);
    reasons.push(total === null ? '관리비 미정' : `관리비 포함 월 ${n(total / 10000)}만원`);
  }
  const km = workplaceDistanceKm(home, workplace);
  if ((c.sort === 'workplace' || c.workplaceRadiusKm != null) && km !== null)
    reasons.push(`${workplace.name}까지 직선 ${n(km)}km`);
  if ((c.parkNearby || c.sort === 'park') && home.parkDistanceM !== null) reasons.push(`공원 도보 ${walkingLabel(home.parkDistanceM)}`);
  if ((c.libraryNearby || c.sort === 'library') && home.libraryDistanceM !== null) reasons.push(`작은도서관 도보 ${walkingLabel(home.libraryDistanceM)}`);
  const metrics = home.adminDongCode ? dongByCode.get(home.adminDongCode)?.metrics : undefined;
  if (c.lowEnergy && metrics?.energy.value != null) reasons.push(`동네 33㎡ 에너지 추정액 월 ${n(metrics.energy.value)}원`);
  if (c.mildHeat && metrics) reasons.push(`동네 열환경 10등급 면적 ${n(metrics.heat.value)}%`);
  if (c.avoidNightlifeRecord) reasons.push('동네 업종 자료에 유흥주점 기록 없음');
  if (c.maxTotalMan != null) {
    const total = monthlyTotal(home);
    if (total !== null) reasons.push(`월세·관리비 합계 ${n(total / 10000)}만원`);
  }
  if (c.excludeBasement) reasons.push(home.floor);
  return reasons;
}

export function searchChatListings(raw: unknown, workplace: Workplace, offset = 0) {
  const criteria = normalizeCriteria(raw);
  const c = criteria;
  const candidates = filterListings(listings, {
    ...emptyFilters, district: c.district ?? '',
    maxPrice: c.maxDepositMan?.toString() ?? '', maxRent: c.maxRentMan?.toString() ?? '',
    maxMonthlyTotal: c.maxTotalMan?.toString() ?? '',
    minArea: c.minAreaM2?.toString() ?? '', maxArea: c.maxAreaM2?.toString() ?? '',
    workplaceRadiusKm: c.workplaceRadiusKm?.toString() ?? '', parkNearby: !!c.parkNearby,
    libraryNearby: !!c.libraryNearby, lowEnergy: !!c.lowEnergy, mildHeat: !!c.mildHeat, avoidNightlifeRecord: !!c.avoidNightlifeRecord,
  }, [], workplace).filter(home => {
    if (c.dong && home.legalDong !== c.dong && home.adminDong !== c.dong) return false;
    if (c.type === '주택·빌라' && !inCategory(home, c.type)) return false;
    if (c.type && c.type !== '주택·빌라' && home.type.split(' • ')[0] !== c.type) return false;
    if (c.excludeBasement && (!home.floor || /지하|지층|미확인|미제공/.test(home.floor))) return false;
    return true;
  });
  function sortValue(home: Listing): number | null {
    switch (c.sort) {
      case 'deposit': return home.depositKrw;
      case 'area': return home.areaM2 === null ? null : -home.areaM2;
      case 'park': return home.parkDistanceM;
      case 'library': return home.libraryDistanceM;
      case 'workplace': return workplaceDistanceKm(home, workplace);
      default: return home.monthlyRentKrw;
    }
  }
  const sorted = candidates.map(home => ({ home, value: sortValue(home) }))
    .filter((row): row is { home: Listing; value: number } => row.value !== null)
    .sort((a,b) => a.value - b.value || (a.home.monthlyRentKrw ?? Infinity) - (b.home.monthlyRentKrw ?? Infinity)
      || (a.home.depositKrw ?? Infinity) - (b.home.depositKrw ?? Infinity) || a.home.id.localeCompare(b.home.id));
  const total = sorted.length;
  const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const items = sorted.slice(start, start + chatPageSize).map(row => row.home);
  const labels = conditionLabels(c);
  const guidance = guideChatResults(items, candidates, c, workplace);
  const order = sortLabels[c.sort ?? 'rent'];
  let message = '이 조건에 맞는 매물이 없어요. 예산을 조금 높이거나 동네·생활환경 조건을 하나 풀어 보세요.';
  if (total > 0) {
    message = items.length ? `총 ${n(total)}건 중 ${order}으로 ${start ? '다음 ' : ''}${items.length}건을 골랐어요.` : `조건에 맞는 ${n(total)}건을 모두 보여드렸어요.`;
  }
  if (c.sort === 'workplace' || c.workplaceRadiusKm != null) message += ' 직장 거리는 직선 기준이고, 대중교통 시간은 매물 상세에서 확인할 수 있어요.';
  if (c.avoidNightlifeRecord) message += ' 유흥주점은 카드 기록 기준이며 실제 영업 여부는 미확인이에요.';
  if (guidance.comparison) message += ' ' + guidance.comparison;
  return { criteria, total, items, labels, message, nextQuestion:guidance.nextQuestion, suggestions:guidance.suggestions,
    reasons: Object.fromEntries(items.map(home => [home.id, matchReasons(home,c,workplace)])) };
}

type ParsedTurn = { intent: 'search' | 'more' | 'clarify'; criteria: ChatCriteria; clarification?: string; clarificationId?: string; suggestions?: string[] };
const dongNames = [...new Set([...legalDongs, ...dongs.map(dong => dong.dong)])];
const housingTypes = ['오피스텔', '쓰리룸', '투룸', '원룸'] as const;
const amount = String.raw`(?=\d)(?:[\d,.]+\s*[억천백십]\s*){0,4}[\d,.]*\s*(?:만(?:\s*원(?!룸))?|원(?!룸))?`;
const clear = /상관\s*없|무관|제한\s*없|필요\s*없|빼|해제|풀어/;
const releasePreference = /^(?:은|는|이|가|을|를)?\s*(?:조건(?:은|는|을|도)?\s*)?(?:상관\s*없|제한\s*없|필요\s*없|필요하지\s*않|무관|빼|해제|풀어)/;

// Listing budgets in Korean usually omit 만원. An explicit 원 keeps its literal value.
function budgetMan(raw: string): number {
  const token = raw.replaceAll(',', '').trim();
  const scale = token.endsWith('원') && !token.includes('만') ? 1 / 10000 : 1;
  const units: Record<string,number> = { 천: 1000, 백: 100, 십: 10 };
  return [...token.matchAll(/(\d+(?:\.\d+)?)\s*([억천백십])?/g)]
    .reduce((sum, part) => sum + Number(part[1]) * (part[2] === '억' ? 10000 : (units[part[2]] ?? 1) * scale), 0);
}

export function parseChatCriteria(input: string, previous: ChatCriteria = {}, lastClarification?: string): ParsedTurn {
  const text = input.normalize('NFKC').trim().slice(0, 1200);
  const clarify = (clarification: string, clarificationId?: string): ParsedTurn => ({ intent: 'clarify', criteria: previous, clarification, clarificationId });
  const reset = /처음부터|새로\s*찾|조건\s*초기화|모든\s*조건\s*(?:해제|빼)/.test(text);
  const c: ChatCriteria = reset ? {} : { ...previous };
  let recognized = reset;
  const priority = text.replace(/[\s.!?,]/g,'').replace(/(?:순으로|부터|가우선|이우선|우선|가중요해요?|이중요해요?|위주로|이요|요)$/,'');
  const barePriorities: Record<string, ChatCriteria['sort']> = {
    월세:'rent', 예산:'rent', 가격:'rent', 비용:'rent', 보증금:'deposit',
    면적:'area', 넓이:'area', 공간:'area', 출근:'workplace', 직장:'workplace', 회사:'workplace', 출퇴근:'workplace', 직장거리:'workplace', 직장까지의거리:'workplace',
    공원:'park', 녹지:'park', 도서관:'library',
  };
  if (Object.hasOwn(barePriorities, priority)) return { intent:'search', criteria:{ ...c,sort:barePriorities[priority] } };
  if (lastClarification && /commute|직선거리/.test(lastClarification) && /^(?:네|응|예|좋아(?:요)?|그래(?:요)?|그렇게\s*해\s*줘)(?:[, ]+그렇게\s*해\s*줘)?[.!\s]*$/.test(text))
    return { intent: 'search', criteria: { ...c, sort:'workplace' } };
  if (/^(?:(?:다음|다른|더)\s*(?:매물|추천|후보)?(?:도|을)?\s*(?:더\s*)?(?:보여\s*줘|보기|보여\s*주세요|주세요|줘)?|더\s*보기)[.!?\s]*$/.test(text))
    return { intent: 'more', criteria: c };
  if (/(?:출근|퇴근|출퇴근|대중교통|직장|회사).{0,16}\d+\s*분|\d+\s*분.{0,12}(?:출퇴근|출근|퇴근)/.test(text))
    return clarify('대중교통 시간은 매물 상세에서 확인할 수 있어요. 대신 설정한 직장까지의 직선거리가 가까운 순으로 볼까요?', 'commute');
  if (/주차|반려|애완|고양이|강아지|엘리베이터|엘베|역세권|역\s*(?:근처|주변|앞|가까)|신축|풀옵션|채광|남향|편의점|카페|치안|조용|단기|전세|매매|(?<!비)아파트/.test(text))
    return clarify('이 조건은 현재 검색 자료로 정확히 골라내기 어려워요. 동네, 월세, 보증금, 면적이나 공원 거리로 찾아볼까요?');
  if (/서울|수원|용인|광주|인천|부산|강남구|송파구|광교|강남역/.test(text))
    return clarify('성남시 수정구·중원구·분당구의 비아파트 월세에서 찾을 수 있어요. 어느 동네를 살펴볼까요?');
  if (/공원.{0,12}\d+\s*(m|미터|km|분)/i.test(text) && !/공원.{0,12}(?<!\d)500\s*(m|미터)/i.test(text))
    return clarify('공원 조건은 가까운 공원 경계까지 직선거리 500m 이내로 찾을 수 있어요. 이 기준으로 볼까요?');
  if (/도서관.{0,12}\d+\s*(m|미터|km|분)/i.test(text) && !/도서관.{0,12}(?<!\d)(?:10\s*분|750\s*(m|미터))/i.test(text))
    return clarify('작은도서관 조건은 직선거리 750m 이내, 도보 약 10분 기준이에요. 이 기준으로 볼까요?');

  const compact = text.replace(/\s/g,'');
  if (/(?:구|동|원룸|투룸|쓰리룸|오피스텔|빌라)(?:은|는|만|을|를)?\s*(?:빼|말고|제외|싫|아니)/.test(text)
    || /(?:구|동|원룸|투룸|쓰리룸|오피스텔|빌라)\s*(?:또는|아니면|혹은|이나|이랑|또는|하고|\/)/.test(text))
    return clarify('지역과 주택 유형은 원하는 조건을 하나씩 지정해 주세요. 어느 동네에서 어떤 집을 찾을까요?');
  const district = districts.find(name => compact.includes(name)) ?? (/(?:^|\s)분당(?:\s|에서|으로|쪽|$)/.test(text) ? '분당구' : undefined);
  if (district) {
    if (c.district !== district) delete c.dong;
    c.district = district; recognized = true;
  }
  const dong = dongNames.find(name => compact.includes(name)) ?? legalDongs.find(name => name !== '분당동' && name !== '성남동' &&
    new RegExp('(?:^|\\s)' + name.slice(0,-1) + '(?:\\s|에서|쪽|으로|$)').test(text));
  if (dong) {
    if (!district && c.district && !listings.some(home => home.district === c.district && (home.legalDong === dong || home.adminDong === dong))) delete c.district;
    c.dong = dong; recognized = true;
  }
  if (!dong && /[가-힣]{2,}동(?:\s|에서|으로|쪽|$)/.test(text))
    return clarify('동 이름을 확인해 주세요. 성남시에서 찾고 싶은 동네를 알려주시면 그 지역의 매물을 보여드릴게요.');
  if (/성남\s*(?:시\s*)?전체|동네\s*(?:상관\s*없|제한\s*없|무관)|지역\s*(?:무관|제한\s*없)/.test(text)) {
    delete c.district; delete c.dong; recognized = true;
  }
  const type = housingTypes.find(name => text.includes(name)) ?? (/빌라|다가구|다세대/.test(text) ? '주택·빌라' : undefined);
  if (type) { c.type = type; recognized = true; }

  const budgets = [
    { key: 'maxTotalMan', field: /(?:관리비\s*(?:까지|포함|합쳐서|합해서)|월세\s*와?\s*관리비\s*(?:합계|합쳐서))\s*(?:월세|월|합계|총)?/.source },
    { key: 'maxDepositMan', field: '(?:보증금|보증)' },
    { key: 'maxRentMan', field: '(?:월세|월(?!세))' },
  ] as const;
  if (/(?:최소|적어도)\s*(?:월세?|보증금|관리비)|(?:월세?|보증금|관리비)(?:은|는)?\s*(?:최소|적어도)/.test(text))
    return clarify('예산은 상한 금액으로 검색할 수 있어요. 원하는 월세나 보증금의 최대 금액을 알려주세요.');
  let parsedBudget = false;
  for (const { key, field } of budgets) {
    // field is an allowlisted pattern, never user input.
    const match = text.match(new RegExp(field + '(?:은|는|이|가|을|를)?\\s*(?:최대|상한|예산)?\\s*(' + amount + ')'));
    if (match) {
      const suffix = text.slice(match.index! + match[0].length).trimStart();
      if (/^(?:부터|이상|초과|대|미만|[~～-])/.test(suffix))
        return clarify('예산은 상한 금액으로 찾을 수 있어요. 원하는 보증금이나 월세의 최대 금액을 알려주세요.');
      c[key] = budgetMan(match[1]); recognized = true; parsedBudget = true;
    } else if (new RegExp(field + '(?:은|는)?\\s*(?:조건|제한)?\\s*(?:상관\\s*없|제한\\s*없|없이|무관|빼|해제|풀어)').test(text)) {
      delete c[key]; recognized = true;
    }
  }
  const shorthand = text.match(new RegExp('(' + amount + ')\\s*/\\s*(' + amount + ')'));
  if (shorthand) {
    c.maxDepositMan = budgetMan(shorthand[1]); c.maxRentMan = budgetMan(shorthand[2]); recognized = true; parsedBudget = true;
  }
  if (!parsedBudget && /[\d일이삼사오육칠팔구십백천억]\s*(?:만원|만\s*원|억\s*원)/.test(text))
    return clarify('보증금과 월세 중 어느 쪽의 상한 금액인지 알려주세요. 예를 들어 “월세 50만원 이하”처럼 입력할 수 있어요.');
  for (const area of text.matchAll(/(\d+(?:\.\d+)?)\s*(㎡|m2|m²|평|제곱미터)\s*(이상|이하|부터|까지)/gi)) {
    const value = Number(area[1]) * (area[2] === '평' ? 3.3058 : 1);
    c[area[3] === '이하' || area[3] === '까지' ? 'maxAreaM2' : 'minAreaM2'] = value; recognized = true;
  }
  const environmental = [
    { key: 'parkNearby', pattern: /공원|녹지/ }, { key: 'libraryNearby', pattern: /도서관/ },
    { key: 'lowEnergy', pattern: /에너지|전기세|가스비/ }, { key: 'mildHeat', pattern: /열환경|덜\s*더운|덥지/ },
    { key: 'avoidNightlifeRecord', pattern: /유흥/ },
  ] as const;
  for (const { key, pattern } of environmental) {
    const match = pattern.exec(text);
    if (!match) continue;
    const tail = text.slice(match.index + match[0].length).split(/[,，.]/)[0];
    if (releasePreference.test(tail)) {
      delete c[key];
      if ((key === 'parkNearby' && c.sort === 'park') || (key === 'libraryNearby' && c.sort === 'library')) delete c.sort;
    } else if (key === 'avoidNightlifeRecord' && /많은|많이|가까|있는|있어야/.test(tail)) {
      return clarify('동네 유흥업종은 카드 기록이 있는 동을 제외하는 조건으로 찾을 수 있어요. 이 조건을 적용할까요?');
    } else if (key !== 'avoidNightlifeRecord' && /^.{0,10}(?:멀[어거]|없는|없어야|높은)/.test(tail)) {
      return clarify('가까운 공원·도서관, 에너지 부담이 낮은 동네처럼 확인할 수 있는 조건으로 찾아드려요. 원하는 조건을 다시 알려주세요.');
    }
    else c[key] = true;
    recognized = true;
  }
  if (/반지하|반지층|지하층/.test(text)) {
    if (/제외|빼|말고|없는|싫|지상|피하/.test(text)) c.excludeBasement = true;
    else if (clear.test(text) || /괜찮/.test(text)) delete c.excludeBasement;
    else return clarify('반지하를 제외하고 지상층으로 찾을까요?');
    recognized = true;
  }
  const radius = text.match(/(?:직장|회사|출퇴근).{0,12}?(\d+(?:\.\d+)?)\s*(km|킬로(?:미터)?|m|미터)/i);
  if (radius) { c.workplaceRadiusKm = Number(radius[1]) / (/^(m|미터)$/i.test(radius[2]) ? 1000 : 1); recognized = true; }
  if (/(?:직장|회사|출퇴근).{0,12}(?:가깝|가까|편한|편하|거리순)|출퇴근\s*(?:편의|추천)/.test(text)) { c.sort = 'workplace'; recognized = true; }
  else if (c.parkNearby && /공원.{0,8}(?:가까|가깝|거리순)/.test(text)) { c.sort = 'park'; recognized = true; }
  else if (c.libraryNearby && /도서관.{0,8}(?:가까|가깝|거리순)/.test(text)) { c.sort = 'library'; recognized = true; }
  else if (/넓은|넓게|넓은\s*순|넓었/.test(text)) { c.sort = 'area'; recognized = true; }
  else if (/보증금.{0,6}(?:저렴|낮은|싼)/.test(text)) { c.sort = 'deposit'; recognized = true; }
  else if (/저렴|싼\s*(?:집|곳|순|걸)|월세.{0,6}(?:낮은|싼)/.test(text)) { c.sort = 'rent'; recognized = true; }
  if (!recognized || (reset && !Object.keys(c).length)) {
    if (previous.sort && !reset)
      return { ...clarify('예산이나 동네, 면적 중 더 정하고 싶은 게 있나요? 예를 들어 “월세 60만원 이하”처럼 알려주세요.'), suggestions:['다른 매물도 보여줘', '처음부터 다시 찾기'] };
    return { ...clarify('집을 고를 때 가장 먼저 챙기고 싶은 건 어떤 건가요? 월세, 넓이, 직장까지의 거리 중 하나부터 같이 볼 수 있어요.', 'priority'),
      criteria:c, suggestions:['월세가 중요해', '넓이가 중요해', '출퇴근이 중요해'] };
  }
  return { intent: 'search', criteria: normalizeCriteria(c) };
}

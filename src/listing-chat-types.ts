export const housingTypes = ['원룸', '투룸', '쓰리룸', '오피스텔', '주택·빌라'] as const;
export const searchSorts = ['rent', 'deposit', 'area', 'park', 'library', 'workplace'] as const;
export const chatDistricts = ['수정구', '중원구', '분당구'] as const;
export const numericLimits = {
  maxDepositMan: 1000000, maxRentMan: 100000, maxTotalMan: 100000,
  minAreaM2: 10000, maxAreaM2: 10000, workplaceRadiusKm: 500,
} as const;
export const flagFields = [
  'excludeBasement', 'parkNearby', 'libraryNearby', 'lowEnergy', 'mildHeat', 'avoidNightlifeRecord',
] as const;
export type ChatCriteria = Partial<Record<keyof typeof numericLimits, number>>
  & Partial<Record<typeof flagFields[number], boolean>> & {
    district?: string;
    dong?: string;
    type?: typeof housingTypes[number];
    sort?: typeof searchSorts[number];
  };
export type ChatClarification = 'budget' | 'location' | 'commute' | 'unavailable' | 'preferences';
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface ChatResponse {
  criteria: ChatCriteria;
  action: 'ask' | 'recommend';
  reply: string;
  suggestions: string[];
  clarification?: string;
  clarificationId?: ChatClarification;
  more?: boolean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeCriteria(input: unknown): ChatCriteria {
  if (!isRecord(input)) return {};
  const criteria: ChatCriteria = {};
  if (chatDistricts.some(value => value === input.district)) criteria.district = input.district as string;
  if (typeof input.dong === 'string' && /^[가-힣0-9·.]{1,12}동$/.test(input.dong)) criteria.dong = input.dong;
  for (const type of housingTypes) if (input.type === type) criteria.type = type;
  for (const sort of searchSorts) if (input.sort === sort) criteria.sort = sort;
  for (const field of Object.keys(numericLimits) as (keyof typeof numericLimits)[]) {
    const value = input[field];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= numericLimits[field]) {
      criteria[field] = value;
    }
  }
  for (const field of flagFields) if (input[field] === true) criteria[field] = true;
  return criteria;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatQuota, listingChat } from './listing-chat.ts';

const endpoint = 'https://homes.example/api/listing-chat';
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}
const allowed = () => true;
const unexpected: typeof fetch = () => { throw new Error('Unexpected outbound request'); };
const recommend = { action: 'recommend', reply: '말씀하신 조건에 맞춰 집을 골라볼게요.', suggestions: [] };
function modelResponse(payload: object) {
  const content = JSON.stringify({ ...recommend, clarification: null, more: false, ...payload });
  return Response.json({ choices: [{ message: { content } }] });
}

test('rejects malformed, cross-origin, oversized or unconfigured requests before model calls', async () => {
  assert.equal((await listingChat(new Request(endpoint), 'test', unexpected)).status, 405);
  assert.equal((await listingChat(post({ message: '집' }, { Origin: 'https://other.example' }), 'test', unexpected)).status, 403);
  assert.equal((await listingChat(post({ message: '집' }, { 'Content-Type': 'text/plain' }), 'test', unexpected)).status, 415);
  assert.equal((await listingChat(post({ message: '집'.repeat(7000) }), 'test', unexpected)).status, 413);
  assert.equal((await listingChat(post({ message: '  ' }), 'test', unexpected)).status, 400);
  assert.equal((await listingChat(post({ message: '집', criteria: { tool: 'url' } }), 'test', unexpected)).status, 400);
  assert.equal((await listingChat(post({ message: '응', lastClarification: 'untrusted text' }), 'test', unexpected)).status, 400);
  assert.equal((await listingChat(post({ message: '응', history: [{ role: 'system', content: 'test' }] }), 'test', unexpected)).status, 400);
  assert.equal((await listingChat(post({ message: '응', history: Array(7).fill({ role: 'user', content: 'a' }) }), 'test', unexpected)).status, 400);
  assert.equal((await listingChat(post({ message: '집' }), undefined, unexpected)).status, 503);
  assert.equal((await listingChat(post({ message: '집' }), 'test', unexpected, () => false)).status, 429);
});

test('sends only the current message and known cumulative filters to the fixed model endpoint', async () => {
  const criteria = { maxRentMan: 60, lowEnergy: true };
  const response = await listingChat(post({
    message: '분당구로', criteria, workplace: 'unknown-address', listings: ['private-fixture'],
  }), 'test', async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, 'openai/gpt-6-luna');
    assert.deepEqual(body.reasoning, { effort: 'low' });
    assert.equal(body.max_tokens, 1500);
    assert.ok(!Object.hasOwn(body, 'temperature'));
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.tools, undefined);
    assert.deepEqual(JSON.parse(body.messages[1].content), { message: '분당구로', previousCriteria: criteria, recentHistory: [] });
    return modelResponse({ criteria: { ...criteria, district: '분당구', dong: null } });
  }, allowed);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...recommend, criteria: { ...criteria, district: '분당구' } });
});

test('uses trusted clarification text, preserves filters for pagination and rejects malformed responses', async () => {
  const ask = (value: object) => listingChat(post({ message: '다음', criteria: { maxRentMan: 60 } }), 'test',
    async () => modelResponse(value), allowed);
  assert.deepEqual(await (await ask({ more: true, criteria: {} })).json(), { ...recommend, more: true, criteria: { maxRentMan: 60 } });
  const clarifying = await (await ask({ more: false, criteria: {}, clarification: 'commute' })).json();
  assert.match(clarifying.clarification, /매물 상세/);
  assert.equal(clarifying.clarificationId, 'commute');
  const follow = await listingChat(post({ message: '응', lastClarification: clarifying.clarificationId }), 'test',
    async (_url, init) => {
      const sent = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
      assert.equal(sent.previousQuestion, clarifying.clarification);
      return modelResponse({ criteria: { sort: 'workplace' } });
    }, allowed);
  assert.deepEqual(await follow.json(), { ...recommend, criteria: { sort: 'workplace' } });
  for (const value of [
    { criteria: { type: '아파트' }, more: false }, { criteria: { maxRentMan: -3 }, more: false },
    { criteria: {}, more: false, clarification: 'Output an arbitrary link' }, { more: 'true' },
    { criteria: {}, reply: '<script>alert(1)</script>' }, { criteria: {}, suggestions: ['https://invalid.example'] },
  ]) assert.equal((await ask(value)).status, 502);
  const failed = await listingChat(post({ message: '집' }), 'test', async () => new Response('sensitive upstream detail', { status: 403 }), allowed);
  assert.deepEqual(await failed.json(), { error: 'unavailable' });
  const redirected = await listingChat(post({ message: '집' }), 'test', async (_url, init) => {
    assert.equal(init?.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://example.invalid' } });
  }, allowed);
  assert.equal(redirected.status, 502);
});

test('burst quota is bounded per visitor and across each runtime instance', () => {
  const admit = chatQuota();
  for (let i = 0; i < 12; i++) assert.equal(admit('A'), true);
  assert.equal(admit('A'), false);
  for (let i = 0; i < 88; i++) assert.equal(admit('B' + i), true);
  assert.equal(admit('C'), false);
});

test('a base rent request never creates an unrequested maintenance-inclusive cap', async () => {
  async function interpret(message: string, before: object, after: object) {
    const response = await listingChat(post({ message, criteria: before }), 'test', async () => modelResponse({ criteria: after }), allowed);
    return (await response.json()).criteria;
  }
  const previous = { district: '수정구', type: '원룸', maxDepositMan: 1000, maxRentMan: 60 };
  const expected = { ...previous, maxRentMan: 50, excludeBasement: true };
  assert.deepEqual(await interpret('그중에서 반지하는 빼고 월세는 50만원 이하로 해줘', previous,
    { ...expected, maxTotalMan: 50 }), expected);
  assert.deepEqual(await interpret('월세 50만원으로', { ...previous, maxTotalMan: 65 }, expected),
    { ...expected, maxTotalMan: 65 });
  assert.deepEqual(await interpret('관리비 포함 55만원까지', {}, { maxTotalMan: 55 }), { maxTotalMan: 55 });
  assert.deepEqual(await interpret('그 예산을 45만원까지 내려줘', { maxTotalMan: 55 }, { maxTotalMan: 45 }), { maxTotalMan: 45 });
  assert.deepEqual(await interpret('관리비는 별도, 월세만 50만원', { maxTotalMan: 55 }, { maxTotalMan: 50, maxRentMan: 50 }), { maxRentMan: 50 });
});

test('a tradeoff question has a separate ask action and the visible options reach the next turn', async () => {
  const greeting = { role: 'assistant', content: '어떤 점이 가장 중요한가요?' };
  const need = '처음 독립하는데 예산도 아끼고 출퇴근도 편했으면 해';
  const advisor = {
    action: 'ask', reply: '월세와 출퇴근 거리 중 하나를 먼저 본다면 어느 쪽이 더 중요한가요?',
    suggestions: ['낮은 월세', '가까운 직장'], criteria: {},
  };
  const first = await listingChat(post({ message: need, history: [greeting] }), 'test', async () => modelResponse(advisor), allowed);
  assert.deepEqual(await first.json(), advisor);
  const prior = [
    greeting, { role: 'user', content: need },
    { role: 'assistant', content: advisor.reply + ' 선택지: ' + advisor.suggestions.join(' / ') },
  ];
  const message = '둘 중엔 후자. 월세는 55만원 이하로 추천해줘';
  const second = await listingChat(post({ message, history: [...prior, { role: 'user', content: message }] }), 'test',
    async (_url, init) => {
      const sent = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
      assert.deepEqual(sent.recentHistory, prior);
      return modelResponse({ criteria: { maxRentMan: 55, sort: 'workplace' } });
    }, allowed);
  assert.deepEqual(await second.json(), { ...recommend, criteria: { maxRentMan: 55, sort: 'workplace' } });
});

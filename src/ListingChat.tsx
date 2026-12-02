import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, BriefcaseBusiness, ChevronRight, House, Maximize, MessageCircle, MessageSquarePlus, Trees, Wallet, X } from 'lucide-react';
import { money, moneyUnit, type Listing } from './listings';
import { parseChatCriteria, searchChatListings, type ChatCriteria } from './listing-chat-search';
import { describeChatCandidates } from './listing-chat-detail';
import type { Workplace } from './workplace';
import './listing-chat.css';

interface Props {
  onOpenListing: (id: string) => void;
  workplace: Workplace;
  launcherHost?: HTMLElement | null;
}

type Results = ReturnType<typeof searchChatListings>;
type Answer = {
  text: string;
  lead?: string;
  nextQuestion?: string;
  suggestions?: string[];
  discussedCards?: boolean;
  criteria?: ChatCriteria;
  clarificationId?: string;
  results?: Results;
  offset?: number;
  local?: boolean;
};
type Turn = { question: string; answer?: Answer };

const welcome = '어떤 조건이 제일 중요하세요?';
const priorities = [
  { icon: Wallet, text: '월세가 저렴하면 좋겠어요' },
  { icon: BriefcaseBusiness, text: '직장이 가까우면 좋겠어요' },
  { icon: Maximize, text: '방이 넓었으면 해요' },
  { icon: Trees, text: '공원이 가까우면 좋겠어요' },
];

function conversationHistory(previous: Turn[]) {
  const history: { role: 'user' | 'assistant'; content: string }[] = [{
    role: 'assistant', content: `${welcome}\n${priorities.map(option => option.text).join(' / ')}`,
  }];
  for (const {question, answer} of previous.slice(-3)) {
    if (!answer) continue;
    history.push({ role: 'user', content: question.slice(0, 400) });
    let context = answer.text;
    if (answer.discussedCards) context = '앞서 보여드린 후보의 조건을 살펴봤어요.';
    else if (answer.results) context = answer.lead || `조건에 맞는 매물 ${answer.results.items.length}건을 안내했어요.`;
    const choices = answer.suggestions?.map((choice, index) => `${index + 1}) ${choice}`).join(' / ');
    history.push({ role: 'assistant', content: [context.slice(0, 150), answer.nextQuestion, choices].filter(Boolean).join('\n').slice(0, 400) });
  }
  return history.slice(-6);
}

function validSuggestions(value: unknown, question: string): string[] {
  if (!Array.isArray(value)) return [];
  const choices = value.filter((choice): choice is string => typeof choice === 'string')
    .map(choice => choice.trim()).filter(choice => choice && choice.length <= 80 && choice !== question);
  return [...new Set(choices)].slice(0, 3);
}

function resolveQuickReply(question: string, choices: string[]) {
  const ordinal = question.replace(/[\s.!?]/g, '').match(/^(첫번째|첫째|두번째|둘째|세번째|셋째|[1-4]번)(?:로|으로|걸로|거|요|해줘|할게요)*$/)?.[1];
  if (ordinal) {
    const index = /^[1-4]/.test(ordinal) ? Number(ordinal[0]) - 1 : ordinal.startsWith('첫') ? 0 : /^[두둘]/.test(ordinal) ? 1 : 2;
    return choices[index] || question;
  }
  if (choices.length === 1 && /^(?:네|예|응|그거|그렇게 해줘|좋아요)[.!?\s]*$/.test(question)) return choices[0];
  return question;
}

function price(value: number | null) {
  return value === null ? '미정' : money(value) + moneyUnit(value);
}

function ResultCard({ listing, position, reasons, open }: { listing: Listing; position: number; reasons: string[]; open: () => void }) {
  const thumb = listing.photos[0];
  return <button type="button" className="lc-result" title="지도에서 매물 보기" onClick={open}>
    <span className="lc-sr">{position}번 매물 </span>
    <span className="lc-result-photo" aria-hidden="true">
      <House size={19}/>
      {thumb && <img loading="lazy" src={thumb.src} alt="" onError={event => { event.currentTarget.hidden = true; }}/>}
      <b className="lc-card-number">{position}</b>
    </span>
    <span className="lc-result-info">
      <strong>월 {price(listing.monthlyRentKrw)}<small>보증금 {price(listing.depositKrw)}</small></strong>
      <span>{[listing.legalDong, listing.complex || listing.type, listing.areaM2 !== null && `${listing.areaM2}㎡`].filter(Boolean).join(' · ')}</span>
      {reasons.length > 0 && <span className="lc-result-reason">{reasons.slice(0, 2).join(' · ')}</span>}
    </span><span className="lc-sr">지도에서 보기</span><ChevronRight size={15} aria-hidden="true"/>
  </button>;
}

function searchAnswer(criteria: unknown, workplace: Workplace, offset = 0): Answer {
  const results = searchChatListings(criteria, workplace, offset);
  return { text: results.message, criteria: results.criteria, results, offset,
    nextQuestion: results.nextQuestion, suggestions: results.suggestions };
}

function moreAnswer(previous: Turn[], workplace: Workplace, criteria?: ChatCriteria): Answer {
  const last = previous.slice().reverse().find(turn => turn.answer?.results)?.answer;
  if (!last?.results) return { text: '먼저 찾고 싶은 동네나 예산을 알려주세요.', criteria };
  const next = (last.offset ?? 0) + last.results.items.length;
  if (next >= last.results.total) return { text: '이 조건에 맞는 매물을 모두 보여드렸어요. 예산이나 동네를 바꿔볼까요?', criteria };
  return searchAnswer(last.results.criteria, workplace, next);
}

export default function ListingChat({ onOpenListing, workplace, launcherHost }: Props) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const latest = useRef<HTMLDivElement>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const initial = window.matchMedia('(pointer: fine)').matches ? input.current : panel.current;
    initial?.focus({ preventScroll: true });
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog:modal')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [open]);
  useEffect(() => {
    if (open && log.current && latest.current) {
      log.current.scrollTop += latest.current.getBoundingClientRect().top - log.current.getBoundingClientRect().top - 12;
    }
  }, [open, turns]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
  }

  function startOver() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setTurns([]);
    setDraft('');
    input.current?.focus({ preventScroll: true });
  }

  async function send(question: string, action: 'ask' | 'more' | 'retry' = 'ask') {
    question = question.trim();
    if (!question || request.current) return;
    const previous = action === 'retry' ? turns.slice(0, -1) : turns;
    const criteria = previous.slice().reverse().find(turn => turn.answer?.criteria)?.answer?.criteria;
    const lastClarification = previous.at(-1)?.answer?.clarificationId;
    const finish = (answer: Answer) => {
      const askedRecently = previous.slice(-3).some(turn => turn.answer?.nextQuestion === answer.nextQuestion);
      setTurns([...previous, { question, answer: { ...answer,
        nextQuestion: askedRecently ? undefined : answer.nextQuestion,
        suggestions: validSuggestions(answer.suggestions, question),
      } }]);
    };
    if (action === 'more') {
      finish(moreAnswer(previous, workplace, criteria));
      return;
    }
    const lastResults = previous.slice().reverse().find(turn => turn.answer?.results)?.answer?.results;
    if (lastResults?.items.length) {
      const description = describeChatCandidates(question, lastResults, workplace);
      if (description) {
        setDraft('');
        finish({ text: description, criteria, discussedCards: true, suggestions: lastResults.suggestions });
        return;
      }
    }
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 25000);
    setBusy(true);
    setDraft('');
    setTurns([...previous, { question }]);
    try {
      const response = await fetch('/api/listing-chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: question, criteria, lastClarification, history: conversationHistory(previous) }), signal: controller.signal,
      });
      if (!response.ok) throw new Error('chat unavailable');
      const data = await response.json();
      if (!data || typeof data.criteria !== 'object' || !data.criteria || Array.isArray(data.criteria)) throw new Error('invalid answer');
      if (request.current !== controller) return;
      const reply = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (data.action === 'ask' || (typeof data.clarification === 'string' && data.clarification.trim())) {
        finish({ text: reply || data.clarification || welcome, criteria: data.criteria,
          suggestions: validSuggestions(data.suggestions, question),
          clarificationId: typeof data.clarificationId === 'string' ? data.clarificationId : undefined });
      } else if (data.more === true) {
        finish(moreAnswer(previous, workplace, criteria));
      } else {
        const answer = searchAnswer(data.criteria, workplace);
        finish({ ...answer, lead: reply,
          suggestions: answer.suggestions?.length ? answer.suggestions : validSuggestions(data.suggestions, question) });
      }
    } catch {
      if (request.current !== controller) return;
      const choices = previous.length ? previous.at(-1)?.answer?.suggestions ?? [] : priorities.map(option => option.text);
      const parsed = parseChatCriteria(resolveQuickReply(question, choices), criteria, lastClarification);
      const answer = parsed.intent === 'search' ? searchAnswer(parsed.criteria, workplace)
        : parsed.intent === 'more' ? moreAnswer(previous, workplace, criteria)
          : { text: parsed.clarification || welcome, criteria: parsed.criteria, suggestions: parsed.suggestions, clarificationId: parsed.clarificationId };
      finish({ ...answer, local: true });
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  if (!open) {
    const button = <button ref={launcher} type="button" className={launcherHost ? 'lc-launch-inline' : 'lc-launch'} onClick={() => setOpen(true)}
    aria-label="AI 집 찾기 상담 열기" aria-haspopup="dialog">
    <MessageCircle size={21} aria-hidden="true"/><span className="lc-launch-wide">AI 집 찾기 상담</span><span className="lc-launch-short" aria-hidden="true">상담</span>
    </button>;
    return launcherHost ? createPortal(button, launcherHost) : button;
  }

  return <section className="lc-panel" role="dialog" aria-labelledby="lc-title" tabIndex={-1} ref={panel}>
    <header className="lc-header">
      <span className="lc-mark" aria-hidden="true"><MessageCircle size={21}/></span>
      <div><h2 id="lc-title">AI 집 찾기 상담</h2><span>성남시 비아파트 월세</span></div>
      {turns.length > 0 && <button type="button" className="lc-icon-button lc-new" onClick={startOver}
        title="새 대화" aria-label="새 대화 시작"><MessageSquarePlus size={19}/></button>}
      <button type="button" className="lc-icon-button lc-close" title="닫기" aria-label="집 찾기 상담 닫기" onClick={close}><X size={21}/></button>
    </header>
    <div className="lc-log" ref={log} role="log" aria-label="집 찾기 상담 대화" aria-live="polite" aria-relevant="additions text">
      <div className="lc-start">
        <div className="lc-advisor-bubble"><p>{welcome}</p></div>
        {!turns.length && <div className="lc-examples" aria-label="중요하게 보는 조건">{priorities.map(({ icon: Icon, text }) =>
          <button type="button" key={text} onClick={() => void send(text)}><Icon size={15} aria-hidden="true"/>{text}</button>)}</div>}
      </div>
      {turns.map(({ question, answer }, index) => {
        const last = index === turns.length - 1;
        const results = answer?.results;
        const hasMore = results && (answer?.offset ?? 0) + results.items.length < results.total;
        return <div className="lc-turn" key={index} ref={last ? latest : undefined}>
          <p className="lc-question"><span className="lc-sr">나의 질문 </span>{question}</p>
          {answer ? <div className="lc-answer">
            {answer.local && <small className="lc-local">AI 연결 지연 · 기본 조건 검색</small>}
            <div className="lc-advisor-bubble">
              {answer.lead && answer.lead !== answer.text && <p>{answer.lead}</p>}
              <p>{answer.text}</p>
            </div>
            {results && <>
              {results.labels.length > 0 && <ul className="lc-tags" aria-label="검색에 적용한 조건">{results.labels.map(label => <li key={label}>{label}</li>)}</ul>}
              {results.items.length > 0 && <div className="lc-results">{results.items.map((item, position) => <ResultCard key={item.id} listing={item} position={position + 1}
                reasons={results.reasons[item.id] ?? []} open={() => { setOpen(false); onOpenListing(item.id); }}/>)}</div>}
            </>}
            {answer.nextQuestion && <p className="lc-followup">{answer.nextQuestion}</p>}
            {last && !!answer.suggestions?.length && <div className="lc-replies" aria-label="답변 선택">
              {answer.suggestions.map(choice => <button type="button" key={choice} onClick={() => void send(choice)}>{choice}</button>)}
            </div>}
            {last && <div className="lc-actions">
              {hasMore && <button type="button" onClick={() => void send('같은 조건으로 더 보여줘', 'more')}>매물 더 보기</button>}
              {answer.local && <button type="button" onClick={() => void send(question, 'retry')}>AI로 다시 찾기</button>}
            </div>}
          </div> : <p className="lc-thinking">답변을 준비하고 있어요<span aria-hidden="true">…</span></p>}
        </div>;
      })}
    </div>
    <form className="lc-compose" onSubmit={event => { event.preventDefault(); void send(draft); }}>
      <textarea ref={input} aria-label="상담 메시지" placeholder={turns.length ? '답하거나 다른 걸 물어보세요' : '중요하게 보는 걸 편하게 말해주세요'} rows={1} maxLength={500}
        value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
            event.preventDefault();
            void send(draft);
          }
        }}/>
      <button type="submit" aria-label="메시지 보내기" disabled={!draft.trim() || busy}><ArrowUp size={19} aria-hidden="true"/></button>
    </form>
  </section>;
}

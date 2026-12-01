import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { MapPin, Search } from 'lucide-react';
import { loadKakaoMaps } from './kakao-maps';
import { defaultWorkplace, searchWorkplaces, type Workplace } from './workplace';
import './workplace.css';

interface Props {
  workplace: Workplace;
  onChange: (workplace: Workplace) => void;
}

type SearchState =
  | { status: 'idle' | 'loading' | 'empty' | 'error' }
  | { status: 'results'; places: Workplace[] };

export default function WorkplacePicker({ workplace, onChange }: Props) {
  const field = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const isDefault = workplace.lat === defaultWorkplace.lat
    && workplace.lon === defaultWorkplace.lon
    && workplace.name === defaultWorkplace.name;

  useEffect(() => {
    setQuery('');
    setState({ status: 'idle' });
    return () => { generation.current++; };
  }, [workplace]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (!term) {
      searchInput.current?.focus();
      return;
    }
    const current = ++generation.current;
    setState({ status: 'loading' });
    try {
      const sdk = await loadKakaoMaps(__KAKAO_JAVASCRIPT_KEY__);
      if (generation.current !== current) return;
      const places = await searchWorkplaces(sdk, term);
      if (generation.current === current) {
        setState(places.length ? { status: 'results', places } : { status: 'empty' });
      }
    } catch {
      if (generation.current === current) setState({ status: 'error' });
    }
  }

  function choose(place: Workplace) {
    generation.current++;
    setQuery('');
    setState({ status: 'idle' });
    onChange(place);
    searchInput.current?.focus({ preventScroll: true });
  }

  return (
    <div className="workplace-picker">
      <div className="workplace-current">
        <MapPin size={17} aria-hidden="true" />
        <div aria-live="polite">
          <small>현재 목적지</small>
          <strong>{workplace.name}</strong>
          {workplace.address && workplace.address !== workplace.name && <span>{workplace.address}</span>}
        </div>
        {!isDefault && (
          <button type="button" onClick={() => choose(defaultWorkplace)}
            aria-label={`기본 목적지 ${defaultWorkplace.name}로 복원`}>
            기본값 복원
          </button>
        )}
      </div>
      <form className="workplace-search" role="search" aria-label="학교·직장 검색" onSubmit={submit}>
        <label htmlFor={field}>학교·직장 이름 또는 주소</label>
        <div>
          <input
            ref={searchInput}
            id={field}
            type="search"
            maxLength={120}
            autoComplete="off"
            placeholder="예: 가천대학교, 네이버 1784"
            value={query}
            onChange={event => {
              generation.current++;
              setQuery(event.target.value);
              setState({ status: 'idle' });
            }}
          />
          <button type="submit" disabled={!query.trim() || state.status === 'loading'}>
            <Search size={15} aria-hidden="true" />검색
          </button>
        </div>
      </form>
      <p className="workplace-status" role="status">
        {state.status === 'loading' && '목적지 위치를 찾고 있어요.'}
        {state.status === 'empty' && '일치하는 장소나 주소가 없어요. 동네 이름이나 건물 번호를 함께 입력해 보세요.'}
        {state.status === 'error' && '장소 검색에 연결하지 못했어요. 검색을 눌러 다시 시도해 주세요.'}
        {state.status === 'results' && `검색 결과 ${state.places.length}곳 · 목적지를 선택하세요.`}
      </p>
      {state.status === 'results' && (
        <ul className="workplace-results" aria-label="학교·직장 검색 결과">
          {state.places.map(place => (
            <li key={`${place.name}/${place.lat}/${place.lon}`}>
              <button type="button" onClick={() => choose(place)}>
                <MapPin size={16} aria-hidden="true" />
                <span>
                  <strong>{place.name}</strong>
                  {place.address && place.address !== place.name && <small>{place.address}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { loadKakaoMaps } from './kakao-maps';
import { liveCategories, searchNearbyPlaces, type PlaceSearchResults } from './nearby-places';
import type { Listing } from './listings';

export function useNearbyPlaces(listing: Listing | null) {
  const [state, setState] = useState<{ key: string; results: PlaceSearchResults }>({ key: '', results: {} });
  const [attempt, setAttempt] = useState(0);
  const key = listing ? `${listing.id}:${listing.lat}:${listing.lon}:${listing.dongMatchStatus}` : '';
  useEffect(() => {
    if (!listing || listing.dongMatchStatus !== 'matched') return;
    let disposed = false;
    const loading = Object.fromEntries(liveCategories.map(c => [c.id, { status: 'loading', places: [] }])) as PlaceSearchResults;
    setState({ key, results: loading });
    loadKakaoMaps(__KAKAO_JAVASCRIPT_KEY__).then(sdk => {
      if (disposed) return;
      for (const category of liveCategories) {
        void searchNearbyPlaces(sdk, listing.lat, listing.lon, category.id).then(result => {
          if (!disposed) setState(previous => previous.key === key
            ? { key, results: { ...previous.results, [category.id]: result } } : previous);
        });
      }
    }).catch(() => {
      if (!disposed) setState({ key, results: Object.fromEntries(liveCategories.map(c => [c.id, { status: 'error', places: [] }])) });
    });
    return () => { disposed = true; };
  }, [key, attempt]);
  // A route change immediately hides the previous home's response, even before the effect runs.
  const results = state.key === key && listing?.dongMatchStatus === 'matched' ? state.results : {};
  return { results, places: Object.values(results).flatMap(r => r?.places ?? []), retry: () => setAttempt(n => n + 1) };
}

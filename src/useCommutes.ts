import { useEffect, useRef, useState } from 'react';
import type { Listing } from './listings';
import { verifiedRoute, type DiscoveryRoutes } from './discovery.ts';
import { getTransitRoute, scheduleCommuteRequest, type RouteState, type TransitPoint } from './transit-routing.ts';
import type { Workplace } from './workplace';

export type CommuteRoutes = Record<string, { outbound: RouteState; inbound: RouteState }>;

interface Request {
  from: TransitPoint;
  to: TransitPoint;
  time: string;
}

const pending: RouteState = { status: 'loading' };
const unavailable: RouteState = { status: 'unavailable' };

function requestKey(from: TransitPoint, to: TransitPoint, time: string) {
  return JSON.stringify([from.lat, from.lon, to.lat, to.lon, time]);
}

export function useCommutes(entries: Listing[], workplace: Workplace, outboundTime: string, returnTime: string, discovered?: DiscoveryRoutes) {
  const requests = new Map<string, Request>();
  const [results, setResults] = useState<Record<string, RouteState>>({});
  const active = useRef(new Map<string, { cancel: () => void; retry: () => void }>());
  const [retryAt, setRetryAt] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  function requestRoute(from: TransitPoint, to: TransitPoint, time: string): RouteState {
    const key = requestKey(from, to, time);
    requests.set(key, { from, to, time });
    return results[key] ?? pending;
  }
  const routes: CommuteRoutes = {};
  for (const home of entries) {
    if (home.dongMatchStatus !== 'matched' || !Number.isFinite(home.lat) || !Number.isFinite(home.lon)) {
      routes[home.id] = { outbound: unavailable, inbound: unavailable };
      continue;
    }
    const outbound = verifiedRoute(discovered?.[home.id]) ?? requestRoute(home, workplace, outboundTime);
    routes[home.id] = { outbound, inbound: requestRoute(workplace, home, returnTime) };
  }

  // Equivalent coordinates and times share one request even across different listing IDs.
  const requestKeys = JSON.stringify([...requests.keys()].sort());
  useEffect(() => {
    const removed: string[] = [];
    for (const [key, handle] of active.current) {
      if (!requests.has(key)) {
        handle.cancel();
        active.current.delete(key);
        removed.push(key);
      }
    }
    if (removed.length) setResults(previous => {
      const next = { ...previous };
      for (const key of removed) delete next[key];
      return next;
    });

    for (const [key, request] of requests) {
      if (active.current.has(key)) continue;
      const handle = scheduleCommuteRequest(
        signal => getTransitRoute(request.from, request.to, request.time, signal),
        result => {
          if (result.status === 'error' && result.reason === 'rate-limit' && result.retryAfterSeconds) {
            const until = Date.now() + result.retryAfterSeconds * 1000;
            setRetryAt(previous => Math.max(previous, until));
          }
          setResults(previous => ({ ...previous, [key]: result }));
        },
      );
      active.current.set(key, handle);
    }
  }, [requestKeys]);

  useEffect(() => {
    const handles = active.current;
    return () => {
      for (const handle of handles.values()) handle.cancel();
      handles.clear();
    };
  }, []);
  const retryBlocked = retryAt > Date.now();
  function retry() {
    if (retryBlocked) return;
    for (const handle of active.current.values()) handle.retry();
  }
  function retryOutbound(home: Listing) {
    if (!retryBlocked) active.current.get(requestKey(home, workplace, outboundTime))?.retry();
  }
  return { routes, retry, retryOutbound, retryBlocked };
}

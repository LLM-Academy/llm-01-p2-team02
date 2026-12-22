import type { LatLng } from '@/lib/useLocation';

import type { Move } from '@/lib/mapLink';

export type { Move };
export type Route = { path: LatLng[]; legs: { m: number; s: number }[]; m: number; s: number };

export const MOVE_LABEL: Record<Move, string> = { walk: '도보', car: '차량' };

/** 길 따라 경로를 서버(/api/directions -> TMAP)에 묻는다. pts: 출발, (경유지…), 도착. 실패하면 null. */
export async function fetchRoute(mode: Move, pts: LatLng[], signal?: AbortSignal): Promise<Route | null> {
  const r = await fetch('/api/directions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, pts }),
    signal,
  }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as Route | null;
  return j && Array.isArray(j.path) && j.path.length > 1 ? j : null;
}

/** 850 -> '850m', 3090 -> '3.1km' */
export const fmtDistance = (m: number) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`);

/** 초 -> '약 3분' / '약 1시간 5분' (1분 미만도 1분) */
export function fmtDuration(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `약 ${min}분` : `약 ${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`;
}

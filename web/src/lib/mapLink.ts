/**
 * 지도 연결. 백엔드 브랜치(frontend/nextjs)의 src/lib/map-link.ts 규칙을 그대로 옮겼어요.
 * - '지도 보기'는 /api/place 로 가요. 서버가 카카오에서 매장 상세(place.map.kakao.com/…)를 찾아 보내 주고,
 *   못 찾으면 우리 좌표에 핀을 찍은 지도, 좌표도 없으면 검색 결과로 보내요.
 */

/** '대전 서구 갈마로147번길45-18, 1층 102호 (갈마동)' → '대전 서구 갈마로 147번길 45-18' */
export function cleanAddress(address: string): string {
  return address
    .split(/[,(]/)[0]
    .replace(/\s+/g, " ")
    .replace(/(로|길)(\d)/g, "$1 $2")
    .replace(/(번길)(\d)/g, "$1 $2")
    .trim();
}

/** 검색어 = 가맹점명 + 주소 */
export function buildMapQuery(name: string, address?: string): string {
  return `${name.trim()} ${address ? cleanAddress(address) : "대전"}`.trim();
}

/** 카카오맵 검색 결과 화면(매장 상세를 못 찾았을 때) */
export const kakaoSearchUrl = (name: string, address?: string) =>
  `https://map.kakao.com/link/search/${encodeURIComponent(buildMapQuery(name, address))}`;

/** 우리 좌표에 이름 핀을 찍은 카카오맵 */
export const kakaoMarkerUrl = (name: string, lat: number, lng: number) =>
  `https://map.kakao.com/link/map/${encodeURIComponent(name.trim())},${lat},${lng}`;

export type PlaceHint = { lat?: number | null; lng?: number | null; dong?: string | null };

/** '지도 보기' 버튼 주소. 서버(/api/place)가 매장 상세 → 좌표 핀 → 검색 결과 순으로 보내 줘요. */
export function placeLink(name: string, address?: string, hint: PlaceHint = {}): string {
  const q = new URLSearchParams({ name, address: address ?? "" });
  if (hint.lat != null && hint.lng != null) { q.set("lat", String(hint.lat)); q.set("lng", String(hint.lng)); }
  if (hint.dong) q.set("dong", hint.dong);
  return `/api/place?${q.toString()}`;
}

/** 내 위치 → 가게 길찾기(카카오맵) */
export const kakaoRouteUrl = (from: { lat: number; lng: number }, name: string, to: { lat: number; lng: number }) =>
  `https://map.kakao.com/link/from/${encodeURIComponent("내 위치")},${from.lat},${from.lng}/to/${encodeURIComponent(name)},${to.lat},${to.lng}`;

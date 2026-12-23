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

type LL = { lat: number; lng: number };
export type Move = "walk" | "car";
/** 길찾기(카카오맵 웹). 출발지를 알면 이동 수단(move: 도보·차량)까지 정해 열고, 모르면 도착지만 넣어 카카오맵이 지금 위치를 출발지로 잡아요 */
export function kakaoRouteUrl(name: string, to: LL, from?: LL | null, move: Move = "walk"): string {
  const dest = `${encodeURIComponent(name.trim())},${to.lat},${to.lng}`;
  return from ? `https://map.kakao.com/link/by/${move}/${encodeURIComponent("내 위치")},${from.lat},${from.lng}/${dest}` : `https://map.kakao.com/link/to/${dest}`;
}
/** 길찾기를 카카오맵 앱으로 여는 주소. 고른 이동 수단(도보 FOOT / 차량 CAR)으로 시작해요(앱 안에서 바꿀 수 있어요) */
export const kakaoRouteAppUrl = (to: LL, from?: LL | null, move: Move = "walk"): string =>
  `kakaomap://route?${from ? `sp=${from.lat},${from.lng}&` : ""}ep=${to.lat},${to.lng}&by=${move === "car" ? "CAR" : "FOOT"}`;

/** 카카오맵 웹 길찾기가 받는 장소 수(출발 + 경유 + 도착) */
const KAKAO_MAX_POINTS = 5;
/** 코스 길찾기(카카오맵 웹): 첫 장소가 출발, 마지막 장소가 도착, 사이는 경유지. 이름의 쉼표·빗금은 주소를 깨뜨려서 빈칸으로 바꿔요 */
export function kakaoCourseUrl(stops: (LL & { name: string })[], move: Move = "walk"): string {
  const clean = (s: string) => encodeURIComponent(s.replace(/[,/]/g, " ").trim() || "장소");
  const pts = stops.length > KAKAO_MAX_POINTS ? [...stops.slice(0, KAKAO_MAX_POINTS - 1), stops[stops.length - 1]] : stops;
  return `https://map.kakao.com/link/by/${move}/` + pts.map((p) => `${clean(p.name)},${p.lat},${p.lng}`).join("/");
}

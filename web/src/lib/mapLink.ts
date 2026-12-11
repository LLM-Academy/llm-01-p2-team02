/**
 * 지도 연결. 백엔드 브랜치(backend/merchant-data)의 src/lib/map-link.ts 규칙을 웹으로 옮겼어요.
 * - 검색어 = 가맹점명 + 정리한 주소 (이름만 쓰면 같은 이름 가게가 섞여요)
 * - 팀 결정(2026-12-11)에 따라 카카오맵만 써요. 휴대폰에 카카오맵 앱이 있으면 앱으로, 없으면 웹 지도로 열려요.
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

export function buildMapQuery(name: string, address?: string): string {
  return `${name.trim()} ${address ? cleanAddress(address) : "대전"}`.trim();
}

export const kakaoMapUrl = (name: string, address?: string) =>
  `https://map.kakao.com/link/search/${encodeURIComponent(buildMapQuery(name, address))}`;

/** 새 탭(휴대폰에서는 카카오맵 앱)으로 열어요. 팝업이 막히면 false */
export function openKakaoMap(name: string, address?: string): boolean {
  if (typeof window === "undefined") return false;
  return !!window.open(kakaoMapUrl(name, address), "_blank", "noopener");
}

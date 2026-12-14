/** 가맹점 주소에서 지도 검색에 방해되는 동·호수 꼬리를 떼고, 도로명과 번지 사이에 공백을 넣는다.
 *  '대전 서구 갈마로147번길45-18, 1층 102호 (갈마동)' -> '대전 서구 갈마로 147번길 45-18' */
export function cleanAddress(address: string): string {
  return address
    .split(/[,(]/)[0]
    .replace(/\s+/g, ' ')
    .replace(/(로|길)(\d)/g, '$1 $2')
    .replace(/(번길)(\d)/g, '$1 $2')
    .trim();
}

/** 검색어 = 가맹점명 + 주소. 이름만으로는 동명 업체가 섞이므로 주소를 함께 넣는다. */
export function buildMapQuery(name: string, address: string): string {
  return `${name.trim()} ${cleanAddress(address)}`.trim();
}

/** 카카오맵 검색 결과 화면. 매장 상세를 못 찾았을 때 쓰는 대체 주소. */
export function kakaoSearchUrl(name: string, address: string): string {
  return `https://map.kakao.com/link/search/${encodeURIComponent(buildMapQuery(name, address))}`;
}

/** 우리 데이터의 좌표에 이름 핀을 찍은 카카오맵. 카카오에 매장 상세가 없을 때 검색 결과 대신 쓴다. */
export function kakaoMarkerUrl(name: string, lat: number, lng: number): string {
  return `https://map.kakao.com/link/map/${encodeURIComponent(name.trim())},${lat},${lng}`;
}

export type PlaceHint = { lat?: number | null; lng?: number | null; dong?: string | null };

/** '지도 보기' 버튼이 여는 주소. 서버(/api/place)가 카카오에서 매장 상세 페이지를 찾아 그리로 보내 준다.
 *  좌표(lat,lng)를 같이 주면 번지만 다른 같은 가게도 찾고, 상세가 없을 땐 그 좌표에 핀을 찍은 지도로 보낸다. */
export function placeLink(name: string, address: string, hint: PlaceHint = {}): string {
  const q = new URLSearchParams({ name, address });
  if (hint.lat != null && hint.lng != null) {
    q.set('lat', String(hint.lat));
    q.set('lng', String(hint.lng));
  }
  if (hint.dong) q.set('dong', hint.dong);
  return `/api/place?${q.toString()}`;
}

/** 길찾기: '내 위치 -> 가게'.
 *  - 출발 위치(from: 현재 위치 또는 시연용 고정 위치)를 알면 그 좌표를 출발지로 넣는다.
 *  - 모르면 도착지만 넣는다. 카카오맵(앱·웹)이 사용자의 현재 위치를 출발지로 잡는다.
 *  - 가게 좌표가 없으면 길찾기 주소를 만들 수 없으므로 null (화면은 '지도 보기' 로 대신 안내). */
export function kakaoRouteUrl(
  name: string,
  to: { lat?: number | null; lng?: number | null },
  from?: { lat: number; lng: number } | null,
): string | null {
  if (to.lat == null || to.lng == null) return null;
  const dest = `${encodeURIComponent(name.trim())},${to.lat},${to.lng}`;
  if (from) return `https://map.kakao.com/link/from/${encodeURIComponent('내 위치')},${from.lat},${from.lng}/to/${dest}`;
  return `https://map.kakao.com/link/to/${dest}`;
}

/** 길찾기를 카카오맵 앱으로 바로 여는 주소. 출발지(from)가 없으면 앱이 현재 위치를 출발지로 잡는다.
 *  이동 수단은 도보(FOOT)로 시작한다(앱 안에서 자동차·대중교통으로 바꿀 수 있다). 가게 좌표가 없으면 null. */
export function kakaoRouteAppUrl(
  to: { lat?: number | null; lng?: number | null },
  from?: { lat: number; lng: number } | null,
): string | null {
  if (to.lat == null || to.lng == null) return null;
  const sp = from ? `sp=${from.lat},${from.lng}&` : '';
  return `kakaomap://route?${sp}ep=${to.lat},${to.lng}&by=FOOT`;
}

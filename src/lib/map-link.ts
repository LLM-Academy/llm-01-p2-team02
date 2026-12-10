import * as Linking from 'expo-linking';

export type MapProvider = 'naver' | 'kakao';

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

/** 웹 URL을 쓴다: 앱이 설치돼 있으면 OS가 앱으로 넘기고, 없으면 브라우저 지도로 열린다. */
export function buildMapUrl(provider: MapProvider, query: string): string {
  const q = encodeURIComponent(query);
  return provider === 'naver'
    ? `https://map.naver.com/p/search/${q}`
    : `https://map.kakao.com/link/search/${q}`;
}

/** 네이버 지도로 열고, 실패하면 카카오맵으로 대신 연다. 둘 다 실패하면 false. */
export async function openInMap(name: string, address: string): Promise<boolean> {
  const query = buildMapQuery(name, address);
  for (const provider of ['naver', 'kakao'] as const) {
    try {
      await Linking.openURL(buildMapUrl(provider, query));
      return true;
    } catch {
      // 다음 지도로 시도
    }
  }
  return false;
}

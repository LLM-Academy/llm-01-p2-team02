import { cleanAddress, kakaoMarkerUrl, kakaoSearchUrl } from '@/lib/map-link';

type KakaoDoc = { id: string; place_name: string; place_url: string; address_name: string; road_address_name: string; x: string; y: string };
export type Hint = { lat?: number; lng?: number; dong?: string };

/** 두 좌표 사이 거리(미터, 대전 근처에서 충분히 정확한 근사) */
const meters = (lat1: number, lng1: number, lat2: number, lng2: number) =>
  Math.hypot((lng1 - lng2) * 89000, (lat1 - lat2) * 111000);

const NEAR_M = 150;   // 이 거리 안이고 이름이 비슷하면 번지가 달라도 같은 가게로 본다

const norm = (s: string) => s.replace(/\([^)]*\)/g, '').replace(/[^0-9a-zA-Z가-힣]/g, '').toLowerCase();

/** 이름이 같거나, 한쪽이 다른 쪽에 들어 있고 비슷한 길이일 때만 같은 가게로 본다(엉뚱한 지점 방지). */
function similarName(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 2 && l.includes(s) && s.length / l.length >= 0.6;
}

/** 도로명 주소가 정확히 같을 때만 쓰는 느슨한 비교: 앞 두 글자가 같거나, 한쪽이 다른 쪽에 들어 있거나, 두 글자 단위 겹침이 40% 이상이면 같은 가게로 본다.
 *  ('처갓집도마점' ↔ '처갓집양념치킨 도마점', '톱머리' ↔ '톱머리소머리국밥') */
function looseSimilarName(a: string, b: string): boolean {
  const x = norm(a), y = norm(b);
  if (x.length < 2 || y.length < 2) return false;
  if (x.slice(0, 2) === y.slice(0, 2) || x.includes(y) || y.includes(x)) return true;
  const grams = (t: string) => new Set(Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2)));
  const gx = grams(x), gy = grams(y);
  let common = 0;
  gx.forEach((g) => { if (gy.has(g)) common++; });
  return (2 * common) / (gx.size + gy.size) >= 0.4;
}

const cache = new Map<string, string>();   // 같은 가게를 또 누르면 카카오를 다시 부르지 않는다(서버가 켜져 있는 동안)

async function searchKeyword(query: string, key: string): Promise<KakaoDoc[]> {
  const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${new URLSearchParams({ query, size: '5' })}`, {
    headers: { Authorization: `KakaoAK ${key}` },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return [];
  return ((await res.json()) as { documents?: KakaoDoc[] }).documents ?? [];
}

/** 가맹점의 카카오맵 매장 상세 주소(https://place.map.kakao.com/…)를 찾는다. 못 찾으면 null. */
export async function findPlaceUrl(name: string, address: string, hint: Hint = {}): Promise<string | null> {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return null;
  const ck = `${name}|${address}|${hint.lat ?? ''}|${hint.lng ?? ''}`;
  if (cache.has(ck)) return cache.get(ck) || null;

  const gu = /대전\S*\s+(\S+구)/.exec(address)?.[1] ?? '';
  const road = /([가-힣]+(?:\d+번)?(?:로|길))\s?(\d+(?:-\d+)?)/.exec(address);
  const roadKey = road ? `${road[1]} ${road[2]}`.replace(/\s/g, '') : '';
  const queries = [`${name} ${cleanAddress(address)}`, gu ? `대전 ${gu} ${name}` : name];
  if (hint.dong) queries.push(`대전 ${gu} ${hint.dong} ${name}`);
  const hasPt = hint.lat != null && hint.lng != null;

  let found: string | null = null;
  try {
    outer: for (const q of queries) {
      for (const d of await searchKeyword(q, key)) {
        if (gu && !d.address_name.includes(`대전 ${gu}`)) continue;
        const sameRoad = !!roadKey && d.road_address_name.replace(/\s/g, '').includes(roadKey);
        // 이름과 주소가 둘 다 맞을 때만: 이름이 거의 같으면 주소 조건을 건너뛰고(주소가 없는 경우), 주소가 정확히 같으면 이름은 느슨하게
        const near = hasPt && meters(hint.lat!, hint.lng!, Number(d.y), Number(d.x)) <= NEAR_M;   // 우리 좌표와 150m 이내
        const ok =
          (similarName(name, d.place_name) && (sameRoad || !roadKey)) ||
          ((sameRoad || near) && looseSimilarName(name, d.place_name));
        if (ok) {
          found = `https://place.map.kakao.com/${d.id}`;
          break outer;
        }
      }
    }
  } catch {
    return null;       // 카카오가 느리거나 실패하면 대체 주소(검색 결과)로
  }
  if (cache.size > 5000) cache.clear();
  cache.set(ck, found ?? '');
  return found;
}

export { kakaoMarkerUrl, kakaoSearchUrl };

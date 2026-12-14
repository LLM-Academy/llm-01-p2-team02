// 일반 장소(학원·건물·역 등) 찾기: 카카오 로컬 키워드 검색.
// 챗봇 DB(merchants)에는 온통대전 가맹점만 있어서, 가맹점이 아닌 장소의 위치는 여기서 찾는다.
// - 키: Supabase secret KAKAO_REST_API_KEY (카카오 디벨로퍼스 앱의 'REST API 키'). 없으면 null 을 돌려준다.
// - 좌표는 요청할 때만 쓰고 저장하지 않는다.

export interface FoundPlace {
  name: string;
  address: string | null; // 도로명 주소(없으면 지번)
  category: string | null; // 카카오 분류 마지막 단계 (예: 컴퓨터학원)
  gu: string | null; // 지번 주소에서 꺼낸 구 (예: 서구)
  dong: string | null; // 지번 주소에서 꺼낸 법정동 (예: 둔산동)
  lat: number;
  lng: number;
}

const DAEJEON = { lat: 36.3504, lng: 127.3845 }; // 대전시청. 검색을 대전 쪽으로 기울인다

/** 대전 안의 장소만 최대 3곳. 키가 없으면 null, 결과가 없으면 [] */
export async function searchPlace(query: string): Promise<FoundPlace[] | null> {
  const key = Deno.env.get("KAKAO_REST_API_KEY");
  if (!key) return null;
  const q = query.includes("대전") ? query : `대전 ${query}`;
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", q);
  url.searchParams.set("x", String(DAEJEON.lng));
  url.searchParams.set("y", String(DAEJEON.lat));
  url.searchParams.set("radius", "20000");
  url.searchParams.set("size", "10");
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`카카오 장소 검색 실패: HTTP ${res.status}`);
  const body = await res.json() as { documents?: Record<string, string>[] };
  return (body.documents ?? [])
    .filter((d) => (d.address_name ?? "").startsWith("대전"))
    .slice(0, 3)
    .map((d) => {
      // 지번 주소 예: '대전 서구 둔산동 1234' → 구 '서구', 동 '둔산동'
      const parts = (d.address_name ?? "").split(/\s+/);
      return {
      name: d.place_name,
      address: d.road_address_name || d.address_name || null,
      category: (d.category_name ?? "").split(">").pop()?.trim() || null,
      gu: parts.find((x) => /구$/.test(x)) ?? null,
      dong: parts.find((x) => /(동|가)$/.test(x) && !/구$/.test(x)) ?? null,
      lat: Number(d.y),
      lng: Number(d.x),
      };
    });
}

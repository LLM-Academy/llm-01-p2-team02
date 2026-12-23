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

/**
 * 카카오가 하루 한도 초과(HTTP 429 등)로 막히면 10분 동안 부르지 않는다.
 * 막힌 동안 질문마다 요청을 보내 기다리지 않게 하고, 한도를 더 쓰지 않게 한다.
 */
const KAKAO_PAUSE_MS = 10 * 60 * 1000;
let kakaoPausedUntil = 0;
export const kakaoPaused = () => Date.now() < kakaoPausedUntil;
function noteKakaoStatus(status: number): void {
  if (status === 429 || status === 401 || status === 403) {
    if (!kakaoPaused()) console.error(`카카오 요청 막힘(HTTP ${status}) → ${KAKAO_PAUSE_MS / 60000}분 동안 쉼`);
    kakaoPausedUntil = Date.now() + KAKAO_PAUSE_MS;
  }
}

const DAEJEON = { lat: 36.3504, lng: 127.3845 }; // 대전시청. 검색을 대전 쪽으로 기울인다

/** 대전 안의 장소만 최대 3곳. 키가 없으면 null, 결과가 없으면 [] */
export async function searchPlace(query: string): Promise<FoundPlace[] | null> {
  const key = Deno.env.get("KAKAO_REST_API_KEY");
  if (!key) return null;
  if (kakaoPaused()) throw new Error("카카오 장소 검색 쉬는 중(한도 초과)");
  const q = query.includes("대전") ? query : `대전 ${query}`;
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", q);
  url.searchParams.set("x", String(DAEJEON.lng));
  url.searchParams.set("y", String(DAEJEON.lat));
  url.searchParams.set("radius", "20000");
  url.searchParams.set("size", "10");
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    noteKakaoStatus(res.status);
    throw new Error(`카카오 장소 검색 실패: HTTP ${res.status}`);
  }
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

// ---------------------------------------------------------------------
// 가맹점의 카카오 음식 분류 (예: "음식점 > 한식 > 국수 > 칼국수"). 가게 이름에 음식명이 없을 때만 질문 시점에 확인한다.
// 결과는 DB·GitHub에 저장하지 않고 함수 인스턴스 메모리에만 잠깐 둔다(팀 규칙: 카카오 자료는 약관 확인 전 저장·공개하지 않음).
// ---------------------------------------------------------------------
const categoryMemo = new Map<string, string | null>();
const squash = (s: string) => s.replace(/[\s()\[\].,·\-]/g, "").replace(/(본점|직영점|[가-힣A-Za-z0-9]+점)$/, "");

/** 가게 이름(+좌표)으로 카카오 음식점 분류를 찾는다. 같은 가게로 보이는 결과가 없거나 키가 없으면 null. */
export async function kakaoFoodCategory(name: string, at: { lat: number; lng: number } | null): Promise<string | null> {
  const key = Deno.env.get("KAKAO_REST_API_KEY");
  if (!key) return null;
  const memoKey = `${name}|${at?.lat?.toFixed(4) ?? ""}`;
  if (categoryMemo.has(memoKey)) return categoryMemo.get(memoKey)!;
  if (kakaoPaused()) return null;
  const p = new URLSearchParams({ query: name, category_group_code: "FD6", size: "5" });
  if (at) { p.set("x", String(at.lng)); p.set("y", String(at.lat)); p.set("radius", "500"); }
  else { p.set("x", "127.3845"); p.set("y", "36.3504"); p.set("radius", "20000"); }
  try {
    const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${p}`, {
      headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) { noteKakaoStatus(res.status); return null; }
    const j = await res.json();
    const me = squash(name);
    // deno-lint-ignore no-explicit-any
    const doc = (j.documents ?? []).find((d: any) => {
      if (!String(d.address_name ?? "").startsWith("대전")) return false;
      const them = squash(String(d.place_name));
      return them.includes(me) || me.includes(them) || (me.length >= 3 && them.slice(0, 3) === me.slice(0, 3));
    });
    const cat = doc ? String(doc.category_name) : null;
    categoryMemo.set(memoKey, cat);
    if (categoryMemo.size > 3000) categoryMemo.delete(categoryMemo.keys().next().value!);
    return cat;
  } catch {
    return null;
  }
}

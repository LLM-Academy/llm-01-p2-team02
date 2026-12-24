// 가맹점 조회. 챗봇 도구와 (나중에) 다른 기능·MCP 서버가 함께 쓰도록 화면·모델과 무관하게 둔다.
// 사용자 좌표는 저장하지 않고 호출 인자로만 쓴다.

import type { SupabaseClient } from "@supabase/supabase-js";
import { categoryLabel, type CategoryKey, type Gu } from "./categories.ts";
import { kakaoFoodCategory } from "./places.ts";

export interface Merchant {
  id: number;
  name: string;
  address: string | null;
  gu: string | null;
  dong: string | null;
  category_key: string | null;
  category_label: string | null;
  sub_type: string | null;
  is_franchise: boolean;
  is_good_price: boolean;
  is_location_approx: boolean;
  distance_m: number | null;
  lat: number | null; // 가게 좌표(지도 보기용). 함수가 주지 않으면 null
  lng: number | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * 같은 가게가 중복 등록된 경우를 하나로 합친다. 먼저 나온 행을 남긴다.
 * ① 이름·주소가 띄어쓰기·쉼표만 다름 ② 이름(띄어쓰기·괄호·기호 무시)과 동이 같음
 *    (예: '동큐 (Q) 칼국수 3000원'과 '동큐(Q)칼국수3000원', 주소만 옛 등록으로 다른 '커피광장' 두 건)
 */
export function dedupeMerchants<T extends Pick<Merchant, "name" | "address"> & { dong?: string | null }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const norm = (s: string | null) => (s ?? "").replace(/[\s,]/g, "");
  const nameKey = (s: string) => s.toLowerCase().replace(/[\s,.()\[\]·\-_&㈜]|\(주\)|주식회사/g, "");
  return rows.filter((r) => {
    const keys = [`a|${norm(r.name)}|${norm(r.address)}`];
    if (r.dong) keys.push(`d|${nameKey(r.name)}|${r.dong}`);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

/**
 * 손님이 찾아갈 가게로 보기 어려운 곳: 기관 구내식당·위탁급식 업체, 법인 사무실 이름만 있는 곳.
 * (예: '삼주외식산업(주)국가보안기', '(주)케이티에스테이트', '학교법인 대전기독학원')
 * 이름으로 가맹점 여부를 확인할 때는 빼지 않고, 추천 목록에서만 뺀다.
 */
const NOT_A_SHOP = /의료법인|사회복지법인|학교법인|재단법인|에스테이트|건설기계|외식산업|위탁급식|구내식당|직원식당|기숙사/;
/** 놀거리(레저)에 섞인 놀거리가 아닌 업체(유통·제조·농업 법인 등) */
const NOT_LEISURE_BUSINESS = /유통|산업|건설|상사|물류|영농|농산물|농업회사/;

/**
 * 놀거리(레저)로 볼 수 없는 곳. 팀 분류의 '기타 레저'에 스터디카페(108곳)와
 * 운동 시설(필라테스 256 · 요가 114 · 헬스/짐 · PT · 테니스 · 복싱 등)이 섞여 있어 놀거리 추천에서 뺀다.
 * 운동 시설은 원래 스포츠 업종(헬스·피트니스, 필라테스·요가 그룹)이 따로 있다.
 * 친구와 같이 노는 곳(볼링, 스크린골프·스크린야구, 클라이밍, 당구, PC방, 노래방 등)은 남긴다.
 */
const STUDY_PLACE = /스터디|독서실|공부|자습|study/i;
const EXERCISE_PLACE = new RegExp(
  [
    "필라테스", "요가", "헬스", "휘트니스", "피트니스", "퍼스널", "피티", "크로스핏", "보디빌딩", "체형교정",
    "복싱", "무에타이", "주짓수", "태권도", "합기도", "검도", "체육관", "발레", "댄스", "무용", "수영",
    "테니스", "탁구", "배드민턴", "스쿼시", "풋살", "축구", "농구", "승마", "fitness", "gym",
    "(^|[^a-z])pt([^a-z]|$)",
    "(?<!스크린)골프",
    "(?<!클라이밍)짐",
  ].join("|"),
  "i",
);
export function isNotPlayPlace(name: string): boolean {
  return STUDY_PLACE.test(name) || EXERCISE_PLACE.test(name);
}
/** 추천에서 뺄 곳을 거른다: 모든 업종에서 회사·기관(NOT_A_SHOP), 놀거리에서는 공부·운동 시설과 놀거리가 아닌 업체. */
export function dropNonPlayPlaces<T extends Pick<Merchant, "name">>(rows: T[], category?: string | null): T[] {
  return rows.filter((r) =>
    !NOT_A_SHOP.test(r.name) &&
    !(category === "leisure" && (isNotPlayPlace(r.name) || NOT_LEISURE_BUSINESS.test(r.name)))
  );
}

// deno-lint-ignore no-explicit-any
function toMerchant(row: any): Merchant {
  return {
    id: Number(row.id),
    name: row.name,
    address: row.address ?? null,
    gu: row.gu ?? null,
    dong: row.dong ?? null,
    category_key: row.category_key ?? null,
    category_label: row.category_label ?? categoryLabel(row.category_key),
    sub_type: row.sub_type ?? null,
    is_franchise: Boolean(row.is_franchise),
    is_good_price: Boolean(row.is_good_price),
    is_location_approx: Boolean(row.is_location_approx),
    distance_m: row.distance_m ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
  };
}

/** 내 주변 가맹점 (DB 함수 nearby_merchants). 업종을 비우면 전체. */
export async function findNearbyMerchants(
  db: SupabaseClient,
  at: LatLng,
  opts: { category?: CategoryKey | null; maxDistanceM?: number; limit?: number; preferBenefit?: boolean } = {},
): Promise<Merchant[]> {
  const limit = opts.limit ?? 10;
  const { data, error } = await db.rpc("nearby_merchants", {
    p_lat: at.lat,
    p_lng: at.lng,
    p_category: opts.category ?? null,
    p_max_distance_m: opts.maxDistanceM ?? 1000,
    // 중복을 걸러 낸 뒤에도 개수가 모자라지 않게 넉넉히 받는다.
    // 놀거리는 스터디카페·운동 시설을 빼고도 모자라지 않게 더 받는다.
    p_limit: Math.min(limit * (opts.category === "leisure" ? 4 : 2), 60),
    p_prefer_benefit: opts.preferBenefit ?? false,
  });
  if (error) throw new Error(`nearby_merchants 실패: ${error.message}`);
  return dropNonPlayPlaces(dedupeMerchants<Merchant>((data ?? []).map(toMerchant)), opts.category).slice(0, limit);
}

// ---------------------------------------------------------------------
// 대체 가맹점 추천: 세부 그룹(merchant_groups, 예: noodle 면요리 · coffee 커피·카페)을 도구가 스스로 알아낸 뒤
// DB 함수 recommend_alternatives(p_group …)를 부른다. 같은 그룹만 쓰고(비슷한 그룹으로 넓히지 않음),
// 칼국수·짜장면처럼 음식까지 말하면 이름에 그 음식이 든 가게를 먼저, 다른 음식 이름이 든 가게는 빼고 추천한다.
// 그룹을 모르거나 함수가 바뀌어 실패하면 오류 대신 같은 업종으로 근처·동네에서 찾는다.
// ---------------------------------------------------------------------

export interface MerchantGroup {
  key: string;
  label_ko: string;
  category_key: string;
  family: string | null;
  broad_family: string | null;
}

/** 사용자 말 → 그룹 키. 그룹 이름(label_ko)에 없는 흔한 말만 둔다. */
const GROUP_WORDS: Record<string, string> = {
  칼국수: "noodle", 국수: "noodle", 냉면: "noodle", 밀면: "noodle", 막국수: "noodle", 수제비: "noodle", 콩국수: "noodle",
  라멘: "japanese", 우동: "japanese", 초밥: "japanese", 스시: "japanese", 돈까스: "japanese", 돈가스: "japanese", 덮밥: "japanese",
  짜장: "chinese", 짬뽕: "chinese", 탕수육: "chinese", 마라: "chinese", 중국집: "chinese",
  피자: "western", 파스타: "western", 스테이크: "western", 브런치: "western",
  햄버거: "fastfood", 버거: "fastfood", 샌드위치: "fastfood",
  삼겹살: "bbq", 고깃집: "bbq", 갈비: "bbq", 곱창: "bbq", 막창: "bbq", 고기: "bbq",
  차돌: "bbq", 한우: "bbq", 소고기: "bbq", 돼지: "bbq", 목살: "bbq", 대패: "bbq", 오겹살: "bbq", 갈매기살: "bbq", 등심: "bbq",
  회: "raw_fish", 횟집: "raw_fish", 해산물: "raw_fish", 조개: "raw_fish",
  국밥: "gukbap", 해장국: "gukbap", 설렁탕: "gukbap", 감자탕: "gukbap", 순대국: "gukbap",
  백반: "korean", 찌개: "korean", 한식: "korean", 김치찌개: "korean", 밥집: "korean",
  술집: "pub", 호프: "pub", 맥주: "pub", 이자카야: "pub", 포차: "pub",
  떡볶이: "snack", 김밥: "snack", 라면: "snack",
  카페: "coffee", 커피: "coffee", 빵집: "bakery", 빵: "bakery", 케이크: "bakery", 디저트: "dessert_other",
  쌀국수: "pho", 베트남: "pho", 태국: "pho", 인도: "pho",
  헬스: "gym", 헬스장: "gym", 요가: "pilates_yoga", 필라테스: "pilates_yoga",
  미용실: "hair", 이발: "hair", 네일: "nail", 목욕탕: "bath", 찜질방: "bath",
  병원: "internal", 내과: "internal", 마트: "supermarket", 슈퍼: "supermarket", 반찬: "sidedish",
  영화: "cinema", 노래방: "karaoke", 피시방: "arcade", PC방: "arcade", 주유: "gas_station", 정비: "car_repair",
};

let groupCache: { at: number; rows: MerchantGroup[] } | null = null;

/** 세부 그룹 표(139개). 함수 인스턴스 안에서 10분 동안 재사용한다. 표가 없으면 빈 배열. */
export async function loadGroups(db: SupabaseClient): Promise<MerchantGroup[]> {
  if (groupCache && Date.now() - groupCache.at < 10 * 60_000) return groupCache.rows;
  const { data, error } = await db.from("merchant_groups").select("key,label_ko,category_key,family,broad_family");
  if (error) {
    console.error(`merchant_groups 읽기 실패: ${error.message}`);
    return groupCache?.rows ?? [];
  }
  groupCache = { at: Date.now(), rows: (data ?? []) as MerchantGroup[] };
  return groupCache.rows;
}

export type GroupSource = "reference_merchant" | "words" | "group_name" | "same_sub_type_merchants";

/**
 * 찾을 세부 그룹을 알아낸다. 순서: ① 사용자 말(칼국수 → 면요리) ② 그룹 이름 ③ 기준 가게(원래 가던 곳)의 그룹 ④ 같은 세부 종류 가게들이 가장 많이 속한 그룹.
 * 업종을 알면 그 업종 안의 그룹만 고른다. 못 찾으면 null.
 */
export async function resolveGroup(
  db: SupabaseClient,
  opts: { category?: string | null; kind?: string | null; referenceMerchantId?: number | null },
): Promise<{ group: MerchantGroup; source: GroupSource } | null> {
  const groups = await loadGroups(db);
  if (!groups.length) return null;
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const inCategory = (g: MerchantGroup | undefined) => g && (!opts.category || g.category_key === opts.category) ? g : undefined;

  const kind = (opts.kind ?? "").replace(/\s+/g, "");
  if (kind) {
    const direct = inCategory(byKey.get(kind));
    if (direct) return { group: direct, source: "group_name" };
    // 사용자 말: 긴 낱말부터 (김치찌개가 찌개보다 먼저)
    for (const w of Object.keys(GROUP_WORDS).sort((a, b) => b.length - a.length)) {
      // 한 글자 말(회·빵)은 끝에 올 때만: 모듬회·소금빵 O, 회식 X
      if (w.length === 1 ? !(kind === w || kind.endsWith(w)) : !kind.includes(w)) continue;
      const g = inCategory(byKey.get(GROUP_WORDS[w]));
      if (g) return { group: g, source: "words" };
    }
    // 그룹 이름: "커피·카페" → 커피, 카페 / "한식(백반·찌개)" → 한식, 백반, 찌개
    let best: { g: MerchantGroup; len: number } | null = null;
    for (const g of groups) {
      if (!inCategory(g)) continue;
      for (const part of g.label_ko.split(/[·()\s]/).filter((p) => p.length >= 1 && p !== "기타")) {
        const hit = kind === part || (part.length >= 2 && kind.includes(part)) || (kind.length >= 2 && part.includes(kind));
        if (hit && (!best || part.length > best.len)) best = { g, len: part.length };
      }
    }
    if (best) return { group: best.g, source: "group_name" };
  }
  // 사용자 말로 못 정하면 기준 가게(원래 가던 곳)의 그룹
  if (opts.referenceMerchantId != null) {
    const { data } = await db.from("merchants").select("rec_group").eq("id", opts.referenceMerchantId).maybeSingle();
    const g = inCategory(byKey.get(data?.rec_group ?? "")); // 업종이 다른 가게면 쓰지 않는다
    if (g) return { group: g, source: "reference_merchant" };
  }
  if (kind) {
    // 예전 세부 종류 글자(예: 면요리)를 받은 경우: 그 종류 가게들이 가장 많이 속한 그룹
    if (opts.category) {
      const { data } = await db.from("merchants").select("rec_group")
        .eq("category_key", opts.category).eq("sub_type", opts.kind!.trim()).not("rec_group", "is", null).limit(500);
      const counts = new Map<string, number>();
      for (const r of data ?? []) counts.set(r.rec_group as string, (counts.get(r.rec_group as string) ?? 0) + 1);
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const g = byKey.get(top ?? "");
      if (g) return { group: g, source: "same_sub_type_merchants" };
    }
  }
  return null;
}

/**
 * 한 그룹 안에 여러 음식이 섞여 있는 경우(면요리 = 칼국수·냉면·라면 …) 음식별로 가게 이름에 쓰이는 낱말.
 * 칼국수를 찾으면 칼국수집만, 짜장면을 찾으면 중국집만 추천하고 다른 음식 가게로 넓히지 않는다.
 */
const DISHES: Record<string, Record<string, string[]>> = {
  noodle: {
    칼국수: ["칼국수", "칼국시", "칼제비"], 수제비: ["수제비", "칼제비"], 냉면: ["냉면", "면옥", "밀면"], 막국수: ["막국수"],
    콩국수: ["콩국수"], 잔치국수: ["잔치국수", "멸치국수"], 라면: ["라면"],
  },
  japanese: { 라멘: ["라멘"], 우동: ["우동"], 초밥: ["초밥", "스시"], 돈까스: ["돈까스", "돈가스", "카츠"], 덮밥: ["덮밥", "돈부리"] },
  chinese: { 짜장면: ["짜장", "자장", "짬뽕", "반점", "중화요리", "중국집"], 마라탕: ["마라"], 양꼬치: ["양꼬치"], 훠궈: ["훠궈"] },
  bbq: {
    삼겹살: ["삼겹", "오겹", "돼지", "돈육", "목살", "항정", "갈매기", "대패", "뒷고기", "쪽갈비", "등갈비", "흑돼지", "생고기"],
    곱창: ["곱창", "막창", "대창"], 갈비: ["갈비"],
    // 차돌을 소고기보다 앞에 둔다: "차돌"은 두 음식에 다 있어 먼저 나온 쪽으로 정해진다
    차돌: ["차돌"], 소고기: ["한우", "소고기", "소갈비", "갈비살", "차돌", "등심", "안창", "우설", "정육식당"], 오리: ["오리"],
    장어: ["장어"], 닭갈비: ["닭갈비"],
  },
  gukbap: { 국밥: ["국밥"], 감자탕: ["감자탕", "뼈해장"], 설렁탕: ["설렁탕", "곰탕"], 해장국: ["해장국"], 순대국: ["순대"], 삼계탕: ["삼계탕"] },
  western: { 피자: ["피자"], 파스타: ["파스타"], 스테이크: ["스테이크"] },
  fastfood: { 햄버거: ["버거"], 샌드위치: ["샌드위치", "서브웨이"] },
  raw_fish: { 회: ["횟집", "회센터", "활어", "수산", "사시미"], 조개: ["조개"], 대게: ["대게", "킹크랩"] },
  snack: { 떡볶이: ["떡볶이", "떡볶기", "떡볶", "엽기떡", "엽떡", "배떡", "신전"], 김밥: ["김밥"], 순대: ["순대"], 튀김: ["튀김"], 토스트: ["토스트"] },
};

/** 카카오 분류(예: "음식점 > 한식 > 국수 > 칼국수")에서 음식을 알아볼 낱말. 없으면 음식 이름·가게 낱말을 쓴다. */
const KAKAO_WORDS: Record<string, string[]> = {
  짜장면: ["중국요리", "중식"], 라멘: ["일본식라면", "라멘"], 돈까스: ["돈까스"], 파스타: ["이탈리안", "파스타"],
  소고기: ["소고기", "한우"], 차돌: ["소고기", "한우"], 삼겹살: ["삼겹살", "돼지고기", "돼지"], 회: ["회", "횟집"], 순대국: ["순대", "순대국"], 설렁탕: ["설렁탕", "곰탕"],
};
/** 음식 이름과 다르게 부르는 말 */
const DISH_ALIAS: Record<string, string> = { 탕수육: "짜장면", 중국집: "짜장면", 스시: "초밥", 돈가스: "돈까스", 막창: "곱창", 한우: "소고기", 돼지고기: "삼겹살", 차돌박이: "차돌", 버거: "햄버거", 횟집: "회", 모듬회: "회" };

/**
 * 고깃집(bbq) 묶음에는 보쌈·족발·칼국수·쭈꾸미·닭갈비·생선구이처럼 돼지·소고기를 구워 먹는 곳이 아닌 가게도 섞여 있다.
 * "고기 먹을래", "고깃집"이면 이런 가게는 빼고, 돼지·소고기 낱말이 이름에 든 가게를 먼저 보여 준다.
 * 사용자가 그 음식을 직접 말했으면(예: 곱창, 닭갈비, 오리) 그 음식은 빼지 않는다.
 */
const NOT_GRILL_MEAT = /보쌈|족발|칼국|국수|면옥|냉면|쭈꾸미|주꾸미|낙지|닭|오리|생선|동태|해물|아구|염소|제육|김치찜|찜|장어|양꼬치|램|탕|국밥|순대|곱창|막창|대창|곱도리|양곱|꼼장어/;
const GRILL_MEAT = /한우|소고기|소갈비|갈비살|차돌|등심|안창|우설|정육|삼겹|오겹|돼지|돈|목살|항정|갈매기|대패|뒷고기|쪽갈비|등갈비|포크|숯불|석쇠|화로|연탄|생고기|구이|갈비|육/;
export function isGrillMeatShop(name: string, dish?: DishMatch | null): boolean {
  if (dish && dish.words.some((w) => name.includes(w))) return true;
  return !NOT_GRILL_MEAT.test(name);
}
export const looksGrillMeat = (name: string) => GRILL_MEAT.test(name) && !NOT_GRILL_MEAT.test(name);

/** 사용자 말에서 음식(그룹 안의 한 가지)을 찾는다. 예: noodle + "칼국수 맛집" → 칼국수 */
export interface DishMatch {
  dish: string;
  words: string[];
  otherWords: string[];
  foreignWords: string[];
  kakaoWords: string[];
  otherKakaoWords: string[];
}

/** 이름에 든 음식 낱말 중 맨 뒤의 것이 찾는 음식이면 true. 순대국밥(국밥) O, 돼지국밥을 삼겹살로 X. 음식 낱말이 없으면 null. */
export function nameShowsDish(name: string, d: DishMatch): boolean | null {
  let best: { end: number; len: number; ours: boolean } | null = null;
  for (const [list, ours] of [[d.words, true], [[...d.otherWords, ...d.foreignWords], false]] as const) {
    for (const w of list) {
      const i = name.lastIndexOf(w);
      if (i < 0) continue;
      const end = i + w.length;
      if (!best || end > best.end || (end === best.end && w.length > best.len)) best = { end, len: w.length, ours };
    }
  }
  return best ? best.ours : null;
}

/** 카카오 분류에 찾는 음식이 있으면 true, 다른 음식이 있으면 false, 음식까지 안 나와 있으면 null. */
function kakaoShowsDish(category: string, d: DishMatch): boolean | null {
  // "음식점 > 한식 > 육류,고기 > 곱창,막창" → 큰 분류 [한식], 음식 단계 [육류, 고기, 곱창, 막창]
  const levels = category.split(/\s*>\s*/).slice(1);
  const top = levels[0] ?? "";
  const leaf = levels.slice(1).flatMap((t) => t.split(",")).map((t) => t.trim()).filter(Boolean);
  // 한 글자(회)는 정확히 같을 때만, 두 글자 이상은 포함되면
  const has = (words: string[]) => leaf.some((t) => words.some((w) => t === w || (w.length >= 2 && t.includes(w))));
  if (d.kakaoWords.includes(top) || has(d.kakaoWords)) return true;
  if (has(d.otherKakaoWords)) return false;
  return null;
}

export function findDish(groupKey: string, kind: string | null | undefined): DishMatch | null {
  const dishes = DISHES[groupKey];
  const k = (kind ?? "").replace(/\s+/g, "");
  if (!dishes || !k) return null;
  let found: string | null = null;
  for (const [alias, dish] of Object.entries(DISH_ALIAS)) if (dishes[dish] && k.includes(alias)) found = dish;
  if (k === "회" || k.endsWith("회")) found = dishes["회"] ? "회" : found;
  let bestLen = 0;
  for (const [dish, words] of Object.entries(dishes)) {
    for (const w of [dish, ...words]) if (w.length >= 2 && k.includes(w) && w.length > bestLen) { found = dish; bestLen = w.length; }
  }
  if (!found) return null;
  const words = dishes[found];
  const otherWords = Object.entries(dishes).filter(([d]) => d !== found).flatMap(([, ws]) => ws).filter((w) => !words.includes(w));
  // 다른 그룹의 음식 낱말(예: 삼겹살을 찾을 때 국밥·반점) — 이름에 같이 있으면 다른 음식 가게로 본다
  const foreignWords = Object.entries(DISHES).filter(([g]) => g !== groupKey)
    .flatMap(([, ds]) => Object.values(ds).flat()).filter((w) => !words.some((x) => x.includes(w) || w.includes(x)));
  const kw = (dish: string) => KAKAO_WORDS[dish] ?? [dish, ...dishes[dish].filter((w) => w.length >= 2)];
  const kakaoWords = kw(found);
  const otherKakaoWords = Object.keys(dishes).filter((x) => x !== found).flatMap(kw).filter((w) => !kakaoWords.includes(w));
  return { dish: found, words, otherWords, foreignWords, kakaoWords, otherKakaoWords };
}

/** 이름에 음식 낱말이 든 가맹점을 기준점 반경(좌표가 있을 때) 또는 동 → 구에서 찾는다. 가까운 순. */
async function searchDishByName(
  db: SupabaseClient,
  opts: { categoryKey: string; dish: DishMatch; gu: Gu; dong?: string | null; at?: LatLng | null; maxDistanceM: number; excludeId?: number | null; limit: number },
): Promise<Merchant[]> {
  const cats = opts.categoryKey === "restaurant" || opts.categoryKey === "snack" ? ["restaurant", "snack"] : [opts.categoryKey];
  const or = opts.dish.words.map((w) => `name.ilike.*${w}*`).join(",");
  const base = () => {
    let q = db.from("merchant_places").select("*").in("category_key", cats).or(or);
    if (opts.excludeId != null) q = q.neq("id", opts.excludeId);
    return q;
  };
  if (opts.at) {
    const dLat = opts.maxDistanceM / 111_000;
    const dLng = opts.maxDistanceM / (111_000 * Math.cos((opts.at.lat * Math.PI) / 180));
    const { data, error } = await base()
      .gte("lat", opts.at.lat - dLat).lte("lat", opts.at.lat + dLat)
      .gte("lng", opts.at.lng - dLng).lte("lng", opts.at.lng + dLng).limit(300);
    if (error) throw new Error(`음식 이름으로 찾기 실패: ${error.message}`);
    const rows = (data ?? []).filter((r) => nameShowsDish(String(r.name), opts.dish) === true).map((r) => toMerchant({ ...r, distance_m: Math.round(meters(opts.at!, { lat: r.lat, lng: r.lng })) }))
      .filter((m) => m.distance_m! <= opts.maxDistanceM)
      .sort((a, b) => a.distance_m! - b.distance_m!);
    return dedupeMerchants(rows).slice(0, opts.limit);
  }
  const pick = async (dong: string | null) => {
    let q = base().eq("gu", opts.gu);
    if (dong) q = q.eq("dong", dong);
    const { data, error } = await q.order("is_franchise").order("is_good_price", { ascending: false }).limit(150);
    if (error) throw new Error(`음식 이름으로 찾기 실패: ${error.message}`);
    return (data ?? []).filter((r) => nameShowsDish(String(r.name), opts.dish) === true).map(toMerchant);
  };
  let rows = opts.dong ? await pick(opts.dong) : [];
  if (rows.length < opts.limit) rows = [...rows, ...(await pick(null))];
  return dedupeMerchants(rows).slice(0, opts.limit);
}

function meters(a: LatLng, b: LatLng): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * dish: 이름에 찾는 음식이 있음(같은 음식) · same: 같은 세부 그룹(음식을 따로 말하지 않았을 때)
 * same_unsure: 음식을 말했지만 이름으로는 확인 안 되는 같은 그룹 가게(다른 음식 이름이 든 가게는 뺌) · category: 같은 업종으로 대신 찾음
 */
export type MatchLevel = "dish" | "same" | "same_unsure" | "category";

export interface Recommendation extends Merchant {
  rec_group: string | null;
  match_level: MatchLevel;
  /** 같은 음식으로 본 근거: 가게 이름 또는 카카오 지도 분류 */
  dish_source?: "name" | "kakao";
}

export interface RecommendResult {
  merchants: Recommendation[];
  group: { key: string; label: string; source: GroupSource } | null;
  /** 사용자가 말한 음식(예: 칼국수). 그룹 안에서 음식까지 맞췄을 때만 */
  dish: string | null;
  /** 그룹 추천을 못 써서 같은 업종으로 대신 찾았으면 그 이유 */
  fallback: string | null;
}

/** 가게 번호로 지도용 좌표·세부 종류·폐업 의심 여부를 붙인다. (새 추천 함수는 이 값을 돌려주지 않는다) */
async function enrich(db: SupabaseClient, ids: number[]) {
  if (!ids.length) return { place: new Map<number, Record<string, unknown>>(), closed: new Set<number>() };
  const [p, c] = await Promise.all([
    db.from("merchant_places").select("id,sub_type,category_label,lat,lng").in("id", ids),
    db.from("merchants").select("id,closure_suspect").in("id", ids),
  ]);
  const place = new Map<number, Record<string, unknown>>((p.data ?? []).map((r) => [Number(r.id), r]));
  const closed = new Set<number>((c.data ?? []).filter((r) => r.closure_suspect).map((r) => Number(r.id)));
  return { place, closed };
}

/** 같은 업종으로 대신 찾기: 좌표가 있으면 주변, 없으면 같은 동 → 같은 구. 프랜차이즈는 뒤, 착한가격업소는 앞. */
async function categoryFallback(
  db: SupabaseClient,
  opts: { category: CategoryKey; gu: Gu; dong?: string | null; at?: LatLng | null; excludeId?: number | null; maxDistanceM?: number; limit: number },
): Promise<Recommendation[]> {
  if (opts.at) {
    // 놀거리는 헬스장·스터디카페 같은 곳을 거르면 줄어들어 넉넉히 받는다
    const more = opts.category === "leisure" ? 4 : 1;
    const rows = await findNearbyMerchants(db, opts.at, { category: opts.category, maxDistanceM: opts.maxDistanceM ?? 2000, limit: opts.limit * more + 1 });
    return dropNonPlayPlaces(rows, opts.category).filter((m) => m.id !== opts.excludeId).slice(0, opts.limit).map((m) => ({ ...m, rec_group: null, match_level: "category" }));
  }
  const pick = async (dong: string | null) => {
    let q = db.from("merchant_places").select("*").eq("category_key", opts.category).eq("gu", opts.gu);
    if (dong) q = q.eq("dong", dong);
    if (opts.excludeId != null) q = q.neq("id", opts.excludeId);
    const { data, error } = await q.order("is_franchise").order("is_good_price", { ascending: false }).limit(Math.min(opts.limit * (opts.category === "leisure" ? 4 : 2), 120));
    if (error) throw new Error(`가맹점 찾기 실패: ${error.message}`);
    return dropNonPlayPlaces((data ?? []).map(toMerchant), opts.category);
  };
  let rows = opts.dong ? await pick(opts.dong) : [];
  if (rows.length < opts.limit) rows = [...rows, ...(await pick(null))];
  return dedupeMerchants(rows).slice(0, opts.limit).map((m) => ({ ...m, rec_group: null, match_level: "category" }));
}

/**
 * 대체 가맹점. kind(사용자 말, 예: 칼국수·커피) 또는 기준 가게(excludeId)로 세부 그룹을 알아내 추천 함수를 부른다.
 * 같은 음식(이름 확인) → 같은 종류(메뉴 확인 필요) 순이며, 다른 음식 가게로 넓히지 않는다. 폐업 의심 가게는 맨 뒤로 보낸다.
 */
/**
 * 이름으로 음식을 모르는 가게 중 카카오 분류를 확인할 최대 수(질문 하나당).
 * 카카오 키는 하루 한도가 있어 아껴 쓴다: 이름으로 이미 충분히 찾았으면 아예 부르지 않고,
 * 모자란 만큼(+2)만, 많아도 8곳까지만 확인한다. 보여 주는 개수는 많아야 10곳이라 그 이상은 확인하지 않는다.
 */
const KAKAO_CHECK_MAX = 8;
const KAKAO_SHOWN_MAX = 10;

export async function recommendAlternatives(
  db: SupabaseClient,
  opts: {
    category: CategoryKey;
    gu: Gu;
    dong?: string | null;
    kind?: string | null;
    at?: LatLng | null;
    excludeId?: number | null;
    maxDistanceM?: number;
    limit?: number;
  },
): Promise<RecommendResult> {
  const limit = opts.limit ?? 10;
  const resolved = await resolveGroup(db, { category: opts.category, kind: opts.kind, referenceMerchantId: opts.excludeId });
  const group = resolved ? { key: resolved.group.key, label: resolved.group.label_ko, source: resolved.source } : null;
  const fallback = async (reason: string): Promise<RecommendResult> => ({
    merchants: await categoryFallback(db, { ...opts, limit }),
    group,
    dish: null,
    fallback: reason,
  });
  if (!resolved) return fallback(opts.kind ? `'${opts.kind}'에 맞는 세부 그룹을 찾지 못해 같은 업종으로 찾음` : "종류를 몰라 같은 업종으로 찾음");

  // 음식까지 말했으면(칼국수·짜장면 …) 이름에 그 음식이 든 가게를 먼저 찾는다
  const dish = findDish(resolved.group.key, opts.kind);
  const maxDistanceM = opts.maxDistanceM ?? 2000;
  const [byName, rpc] = await Promise.all([
    dish
      ? searchDishByName(db, { categoryKey: resolved.group.category_key, dish, gu: opts.gu, dong: opts.dong, at: opts.at, maxDistanceM, excludeId: opts.excludeId, limit })
        .catch((e) => { console.error(e); return [] as Merchant[]; })
      : Promise.resolve([] as Merchant[]),
    db.rpc("recommend_alternatives", {
      p_group: resolved.group.key,
      p_gu: opts.gu,
      p_dong: opts.dong ?? null,
      p_lat: opts.at?.lat ?? null,
      p_lng: opts.at?.lng ?? null,
      p_exclude_id: opts.excludeId ?? null,
      p_max_distance_m: maxDistanceM,
      p_limit: Math.min(limit * 3, 120),
    }),
  ]);
  if (rpc.error && !byName.length) {
    console.error(`recommend_alternatives 실패: ${rpc.error.message}`);
    return fallback("세부 그룹 추천이 잠시 안 돼 같은 업종으로 찾음");
  }
  // 같은 그룹만 쓴다(비슷한 그룹·넓은 같은 류로 넓히지 않음).
  // 음식을 말했으면: ① 가게 이름 ② 이름에 음식명이 없으면 카카오 지도 분류 ③ 그래도 모르면 '메뉴 확인 필요'. 다른 음식 가게는 뺀다.
  // deno-lint-ignore no-explicit-any
  const sameGroup = ((rpc.data ?? []) as any[]).filter((r) => r.match_level === "same");
  const nameIds = new Set(byName.map((m) => m.id));
  const { place, closed } = await enrich(db, [...byName.map((m) => m.id), ...sameGroup.map((r) => Number(r.id))]);
  const rows: Recommendation[] = byName.map((m) => ({ ...m, rec_group: resolved.group.key, match_level: "dish" as MatchLevel, dish_source: "name" as const }));
  const unknown: Recommendation[] = [];
  for (const r of sameGroup) {
    if (nameIds.has(Number(r.id))) continue;
    const m: Recommendation = { ...toMerchant({ ...r, ...(place.get(Number(r.id)) ?? {}) }), rec_group: r.rec_group ?? null, match_level: dish ? "same_unsure" : "same" };
    if (!dish) { rows.push(m); continue; }
    const byNameWord = nameShowsDish(m.name, dish);
    if (byNameWord === true) rows.push({ ...m, match_level: "dish", dish_source: "name" });
    else if (byNameWord === null) unknown.push(m); // 이름에 음식 낱말이 없음 → 카카오로 확인
    // false: 다른 음식 가게 → 뺀다
  }
  if (dish && unknown.length) {
    const confirmed = rows.filter((m) => m.match_level === "dish" && !closed.has(m.id)).length;
    const need = Math.min(limit, KAKAO_SHOWN_MAX) - confirmed;
    const checks = need > 0 ? unknown.slice(0, Math.min(KAKAO_CHECK_MAX, need + 2)) : [];
    const cats = await Promise.all(checks.map((m) => kakaoFoodCategory(m.name, m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : null)));
    checks.forEach((m, i) => {
      const verdict = cats[i] ? kakaoShowsDish(cats[i]!, dish) : null;
      if (verdict === true) rows.push({ ...m, match_level: "dish", dish_source: "kakao" });
      else if (verdict === null) rows.push(m); // 메뉴 확인 필요
    });
    rows.push(...unknown.slice(checks.length));
  }
  // 같은 음식 먼저, 폐업 의심은 맨 뒤로
  const rank = (m: Recommendation) => (closed.has(m.id) ? 10 : 0) + (m.match_level === "same_unsure" ? 1 : 0);
  const ordered = rows.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m);
  let kept = dropNonPlayPlaces(dedupeMerchants(ordered), resolved.group.category_key);
  if (resolved.group.key === "bbq") {
    // 곱창·막창은 직접 말했을 때만(돼지·소고기를 구워 먹는 집을 찾는 말과 다르다)
    kept = kept.filter((m) => isGrillMeatShop(m.name, dish));
    if (!dish) kept = kept.map((m, i) => ({ m, i })).sort((a, b) => Number(!looksGrillMeat(a.m.name)) - Number(!looksGrillMeat(b.m.name)) || a.i - b.i).map((x) => x.m);
  }
  return { merchants: kept.slice(0, limit), group, dish: dish?.dish ?? null, fallback: null };
}

/**
 * 동 이름 → 구. 가맹점이 가장 많은 구를 고른다.
 * 대동(동구·유성구)처럼 두 구에 같은 이름이 있으면 ambiguous 에 다른 구를 담는다. 모르는 동이면 null.
 */
export async function guOfDong(db: SupabaseClient, dong: string): Promise<{ gu: Gu; dong: string; ambiguous: Gu[] } | null> {
  const name = dong.trim().replace(/\s+/g, "");
  const candidates = name.endsWith("동") || name.endsWith("가") ? [name] : [name, `${name}동`];
  for (const d of candidates) {
    const { data, error } = await db.from("merchant_places").select("gu").eq("dong", d).limit(2000);
    if (error) throw new Error(`동 찾기 실패: ${error.message}`);
    if (!data?.length) continue;
    const counts = new Map<string, number>();
    for (const r of data) counts.set(r.gu as string, (counts.get(r.gu as string) ?? 0) + 1);
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g as Gu);
    return { gu: sorted[0], dong: d, ambiguous: sorted.slice(1) };
  }
  return null;
}

const PLACE_COLUMNS = "id, name, address, gu, dong, category_key, category_label, sub_type, is_franchise, is_good_price, is_location_approx, lat, lng";

/** 번호로 가맹점을 읽는다(지금 코스를 고칠 때). 순서는 보장하지 않는다 */
export async function merchantsByIds(db: SupabaseClient, ids: number[]): Promise<Merchant[]> {
  const { data, error } = await db.from("merchant_places").select(PLACE_COLUMNS).in("id", ids);
  if (error) throw new Error(`가맹점 읽기 실패: ${error.message}`);
  return (data ?? []).map(toMerchant);
}

/** 가게 이름으로 온통대전 가맹점 찾기. 띄어쓰기가 달라도 찾도록 한 번 더 시도한다. */
export async function searchMerchantsByName(
  db: SupabaseClient,
  name: string,
  opts: { gu?: Gu | null; limit?: number } = {},
): Promise<Merchant[]> {
  const limit = opts.limit ?? 8;
  const escape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
  const run = async (pattern: string) => {
    // merchant_places: 온통대전 가맹점(영업 중)만 담은 팀 뷰. 좌표(lat, lng)도 숫자로 준다
    let q = db
      .from("merchant_places")
      .select(PLACE_COLUMNS)
      .ilike("name", pattern)
      .limit(limit * 2);
    if (opts.gu) q = q.eq("gu", opts.gu);
    const { data, error } = await q;
    if (error) throw new Error(`가맹점 이름 검색 실패: ${error.message}`);
    return (data ?? []).map(toMerchant);
  };
  const trimmed = name.trim();
  let rows = await run(`%${escape(trimmed)}%`);
  const compact = trimmed.replace(/\s+/g, "");
  if (rows.length === 0 && compact !== trimmed) rows = await run(`%${escape(compact)}%`);
  return dedupeMerchants(rows).slice(0, limit);
}

/** 지도 검색어용 주소 정리: '대전 서구 갈마로147번길45-18, 1층 (갈마동)' → '대전 서구 갈마로 147번길 45-18' */
export function cleanAddress(address: string): string {
  return address
    .split(/[,(]/)[0]
    .replace(/\s+/g, " ")
    .replace(/(로|길)(\d)/g, "$1 $2")
    .replace(/(번길)(\d)/g, "$1 $2")
    .trim();
}

/** 네이버 지도 검색 링크 (이름 + 주소). 좌표는 내보내지 않는다. */
export function naverMapUrl(name: string, address: string | null): string {
  const q = `${name.trim()} ${address ? cleanAddress(address) : ""}`.trim();
  return `https://map.naver.com/p/search/${encodeURIComponent(q)}`;
}

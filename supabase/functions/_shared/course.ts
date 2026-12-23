// 코스 짜기: "데이트할 건데 점심부터 저녁까지" 같은 질문에 장소 여러 곳을 순서대로 잇는다.
// - 순서와 장소 종류는 사용자가 말하면 그대로, 말하지 않으면 결제 내역(평소 점심에 먹는 음식, 카페, 놀러 가는 곳, 저녁)으로 정한다.
// - 다음 장소는 앞 장소에서 가까운 가맹점으로 고른다(같은 종류 → 걸어갈 거리 → 착한가격업소 → 평소 취향 → 동네 가게 → 거리).
// - 장소마다 예상 금액과 캐시백, 하루 합계, 이번 달 남은 한도를 계산한다(숫자는 코드가 낸다).

import type { SupabaseClient } from "@supabase/supabase-js";

import { rateFor, ruleFor, type UserType } from "./cashback.ts";
import { categoryLabel, GU_LIST, type CategoryKey, type Gu } from "./categories.ts";
import { findNearbyMerchants, guOfDong, recommendAlternatives, type LatLng, type Recommendation } from "./merchants.ts";
import { searchPlace } from "./places.ts";
import type { SpendingAnalysis, SpendingPreferences } from "./spending.ts";

export interface StopWish {
  /** 사용자에게 보일 이름 (예: 점심, 카페, 놀거리, 저녁) */
  slot: string;
  category: CategoryKey;
  /** 찾는 종류를 사용자 말 그대로 (예: 파스타, 커피, 영화관). 비우면 업종 전체 */
  kind?: string | null;
  /** 근처에 없을 때 차례로 찾아볼 다른 종류(결제 내역의 다음 취향 → 아무 놀거리). 사용자가 말한 장소에는 쓰지 않는다 */
  alts?: { category: CategoryKey; kind: string | null; why: string }[];
}

export interface CourseStop {
  order: number;
  slot: string;
  merchant: Recommendation;
  kind: string | null;
  distance_from_prev_m: number;
  est_amount_krw: number;
  amount_basis: string;
  cashback_rate_percent: number;
  est_cashback_krw: number;
  reasons: string[];
}

export interface CoursePlan {
  start: { name: string; lat: number; lng: number; gu: Gu; dong: string | null };
  stops: CourseStop[];
  skipped: { slot: string; why: string }[];
  stops_from: "user" | "history" | "default";
  total_amount_krw: number;
  total_cashback_krw: number;
  remaining_limit_krw: number | null;
  notes: string[];
}

export type CourseError = { error: "AREA_UNKNOWN" | "NO_STOPS"; message: string };

/** 결제 내역이 없을 때 쓰는 기본 순서와 한 번 결제 금액(2명 기준, 가정) */
const DEFAULT_STOPS: StopWish[] = [
  { slot: "점심", category: "restaurant" },
  { slot: "카페", category: "cafe", kind: "커피" },
  { slot: "저녁", category: "restaurant" },
];
const DEFAULT_AMOUNT: Partial<Record<CategoryKey, number>> = { restaurant: 30_000, snack: 15_000, cafe: 12_000, leisure: 30_000, culture: 30_000 };
const WALK_M = 1500; // 다음 장소까지 이 거리 안을 먼저 본다

function meters(a: LatLng, b: LatLng): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}

const isGu = (g: string | null | undefined): g is Gu => (GU_LIST as readonly string[]).includes(g ?? "");

/** 출발점: 말한 동네(동 가맹점들의 가운데) → 말한 장소(카카오) → 내 위치(가장 가까운 가맹점의 구·동) */
async function resolveStart(db: SupabaseClient, start: string | null, location: LatLng | null): Promise<CoursePlan["start"] | null> {
  const q = start?.trim();
  if (q) {
    if (/(동|가)$/.test(q.replace(/\s+/g, "")) && !/역|점|관|원|교$/.test(q)) {
      const found = await guOfDong(db, q);
      if (found) {
        const { data } = await db.from("merchant_places").select("lat,lng").eq("dong", found.dong).eq("gu", found.gu).not("lat", "is", null).limit(1000);
        const pts = (data ?? []).filter((r) => r.lat != null && r.lng != null);
        if (pts.length) {
          const lat = pts.reduce((s, r) => s + Number(r.lat), 0) / pts.length;
          const lng = pts.reduce((s, r) => s + Number(r.lng), 0) / pts.length;
          return { name: found.dong, lat, lng, gu: found.gu, dong: found.dong };
        }
      }
    }
    const places = await searchPlace(q).catch(() => undefined);
    const p = places?.[0];
    if (p && isGu(p.gu)) return { name: p.name, lat: p.lat, lng: p.lng, gu: p.gu, dong: p.dong };
  }
  if (location) {
    const near = await findNearbyMerchants(db, location, { maxDistanceM: 2000, limit: 1 }).catch(() => []);
    const m = near[0];
    if (m && isGu(m.gu)) return { name: "내 위치", lat: location.lat, lng: location.lng, gu: m.gu, dong: m.dong };
  }
  return null;
}

/** 결제 내역으로 코스 순서를 정한다: 점심(평소 점심 음식) → 카페 → 놀거리(자주 간 영화관·놀거리) → 저녁 */
function stopsFromHistory(p: SpendingPreferences | null): { stops: StopWish[]; why: Map<string, string> } | null {
  if (!p?.has_data) return null;
  const why = new Map<string, string>();
  const kinds = p.favorite_kinds ?? [];
  const places = (p.favorite_places ?? []).filter((f) => !f.via_delivery_app);
  const meals = kinds.filter((k) => (k.category_key === "restaurant" || k.category_key === "snack") && k.sub_type)
    .sort((a, b) => b.visits_per_month - a.visits_per_month);
  const stops: StopWish[] = [];
  const lunch = meals.find((k) => k.usual_time === "점심") ?? meals[0];
  if (lunch) {
    stops.push({ slot: "점심", category: lunch.category_key as CategoryKey, kind: lunch.sub_type });
    why.set("점심", `평소 ${lunch.usual_time}에 ${lunch.sub_type}을(를) 한 달 ${lunch.visits_per_month}번 먹어요`);
  }
  const cafe = kinds.find((k) => k.category_key === "cafe");
  if (cafe) {
    stops.push({ slot: "카페", category: "cafe", kind: cafe.sub_type ?? "커피" });
    why.set("카페", `카페(${cafe.sub_type ?? "커피"})를 한 달 ${cafe.visits_per_month}번 가요`);
  }
  // 놀거리: 자주 간 놀거리 종류를 취향 순서대로 모아, 가까이에 없으면 다음 취향 → 근처 아무 놀거리 순으로 찾는다.
  // (예: 영화관이 근처에 없으면 볼링장, 그것도 없으면 근처 놀거리 가맹점)
  const isPlay = (c: string | null | undefined) => c === "culture" || c === "leisure";
  const playPrefs: { category: CategoryKey; kind: string | null; why: string }[] = [];
  const addPlay = (category: CategoryKey, kind: string | null, why: string) => {
    if (!playPrefs.some((x) => x.category === category && x.kind === kind)) playPrefs.push({ category, kind, why });
  };
  for (const f of places.filter((f) => isPlay(f.category_key))) {
    addPlay(f.category_key as CategoryKey, f.sub_type ?? null, `평소 ${f.sub_type ?? categoryLabel(f.category_key as CategoryKey)}에 자주 가요`);
  }
  for (const k of kinds.filter((k) => isPlay(k.category_key)).sort((a, b) => b.visits_per_month - a.visits_per_month)) {
    addPlay(k.category_key as CategoryKey, k.sub_type ?? null, `평소 ${k.sub_type ?? categoryLabel(k.category_key as CategoryKey)}도 즐겨요`);
  }
  if (playPrefs.length) {
    addPlay("leisure", null, "근처에서 즐길 만한 곳이에요");
    addPlay("culture", null, "근처에서 즐길 만한 곳이에요");
    const [first, ...alts] = playPrefs;
    stops.push({ slot: "놀거리", category: first.category, kind: first.kind, alts });
    why.set("놀거리", first.why);
  }
  // 저녁: 저녁에 자주 먹는 음식(배달 포함 단골), 없으면 점심과 다른 음식
  const eveningPlace = (p.favorite_places ?? []).find((f) => f.category_key === "restaurant" && f.usual_time === "저녁" && f.sub_type && f.sub_type !== lunch?.sub_type);
  const eveningKind = meals.find((k) => k.usual_time === "저녁" && k.sub_type !== lunch?.sub_type);
  const dinner = eveningPlace
    ? { category: "restaurant" as CategoryKey, kind: eveningPlace.sub_type, why: `저녁에 ${eveningPlace.sub_type}(${eveningPlace.merchant_name})을(를) 자주 먹어요` }
    : eveningKind
    ? { category: eveningKind.category_key as CategoryKey, kind: eveningKind.sub_type, why: `평소 저녁에 ${eveningKind.sub_type}을(를) 먹어요` }
    : meals.find((k) => k.sub_type !== lunch?.sub_type)
    ? { category: "restaurant" as CategoryKey, kind: meals.find((k) => k.sub_type !== lunch?.sub_type)!.sub_type, why: `${meals.find((k) => k.sub_type !== lunch?.sub_type)!.sub_type}도 자주 먹어요` }
    : null;
  if (dinner) {
    stops.push({ slot: "저녁", category: dinner.category, kind: dinner.kind });
    why.set("저녁", dinner.why);
  }
  return stops.length >= 2 ? { stops, why } : null;
}

const MATCH = { dish: 0, same: 0, same_unsure: 1, category: 2 } as const;

/** 평소 한 번 결제 금액(같은 종류) → 없으면 기본값 */
function amountFor(p: SpendingPreferences | null, w: StopWish): { amount: number; basis: string } {
  const k = (p?.favorite_kinds ?? []).find((x) => x.category_key === w.category && x.sub_type && x.sub_type === w.kind);
  const f = (p?.favorite_places ?? []).find((x) => x.category_key === w.category && x.sub_type && x.sub_type === w.kind);
  const avg = k?.avg_amount_krw ?? f?.avg_amount_krw;
  if (avg && avg > 0) return { amount: Math.round(avg / 100) * 100, basis: "평소 한 번 결제 금액" };
  return { amount: DEFAULT_AMOUNT[w.category] ?? 20_000, basis: "2명 기준 어림값" };
}

export async function planCourse(
  db: SupabaseClient,
  opts: {
    start: string | null;
    location: LatLng | null;
    stops: StopWish[] | null;
    userType: UserType;
    loadPreferences: () => Promise<SpendingPreferences | null>;
    loadSpending: () => Promise<SpendingAnalysis | null>;
  },
): Promise<CoursePlan | CourseError> {
  const [start, prefs, spending] = await Promise.all([
    resolveStart(db, opts.start, opts.location),
    opts.loadPreferences().catch(() => null),
    opts.loadSpending().catch(() => null),
  ]);
  if (!start) return { error: "AREA_UNKNOWN", message: "출발할 곳을 알 수 없음. 어느 동네나 장소에서 시작할지 한 번만 물어볼 것." };

  const history = opts.stops?.length ? null : stopsFromHistory(prefs);
  const wishes = opts.stops?.length ? opts.stops : history?.stops ?? DEFAULT_STOPS;
  const stopsFrom: CoursePlan["stops_from"] = opts.stops?.length ? "user" : history ? "history" : "default";
  const liked = new Set((prefs?.favorite_kinds ?? []).map((k) => k.sub_type).filter(Boolean) as string[]);
  const { rule } = ruleFor();

  const stops: CourseStop[] = [];
  const skipped: CoursePlan["skipped"] = [];
  let anchor: LatLng = { lat: start.lat, lng: start.lng };
  let gu = start.gu, dong = start.dong;
  for (const wish of wishes) {
    const chosenIds = new Set(stops.map((s) => s.merchant.id));
    const find = async (t: { category: CategoryKey; kind?: string | null }, knownKindOnly = false) => {
      const result = await recommendAlternatives(db, {
        category: t.category, gu, dong, kind: t.kind ?? null, at: anchor, maxDistanceM: WALK_M, limit: 30,
      }).catch(() => null);
      return (result?.merchants ?? [])
        .filter((m) => m.lat != null && m.lng != null && !m.is_location_approx && !chosenIds.has(m.id))
        // '근처 아무 놀거리'는 세부 종류를 아는 곳만(이름만으로는 필라테스·학원인지 알 수 없어서)
        .filter((m) => !knownKindOnly || Boolean(m.sub_type))
        .map((m) => ({ m, d: meters(anchor, { lat: m.lat!, lng: m.lng! }) }))
        .filter((x) => x.d <= 3000);
    };
    // 처음 바란 종류 → (결제 내역으로 정한 곳이면) 다음 취향 → 근처 아무 놀거리
    let w: StopWish = wish;
    let altWhy: string | null = null;
    let cands = await find(wish);
    for (const alt of wish.alts ?? []) {
      if (cands.length) break;
      cands = await find(alt, alt.kind == null);
      if (cands.length) { w = { slot: wish.slot, category: alt.category, kind: alt.kind }; altWhy = alt.why; }
    }
    if (!cands.length) {
      skipped.push({ slot: wish.slot, why: wish.alts?.length ? "가까운 곳에 놀거리 가맹점이 없음" : `${wish.kind ?? categoryLabel(wish.category)} 가맹점을 가까이에서 찾지 못함` });
      continue;
    }
    const score = (x: { m: Recommendation; d: number }) => [
      MATCH[x.m.match_level], x.d <= WALK_M ? 0 : 1, x.m.is_good_price ? 0 : 1,
      x.m.sub_type && liked.has(x.m.sub_type) ? 0 : 1, x.m.is_franchise ? 1 : 0, x.d,
    ];
    cands.sort((a, b) => {
      const s = score(a), t = score(b);
      for (let i = 0; i < s.length; i++) if (s[i] !== t[i]) return s[i] - t[i];
      return 0;
    });
    const { m, d } = cands[0];
    const { amount, basis } = amountFor(prefs, w);
    const rate = rateFor(rule, opts.userType, m.is_good_price);
    const reasons = [
      altWhy ?? history?.why.get(w.slot),
      m.match_level === "dish" || m.match_level === "same" ? `같은 종류(${w.kind ?? m.sub_type ?? categoryLabel(w.category)})` : null,
      m.is_good_price ? "착한가격업소" : null,
      !m.is_franchise ? "동네 가게" : null,
    ].filter(Boolean) as string[];
    stops.push({
      order: stops.length + 1, slot: w.slot, merchant: m, kind: w.kind ?? null, distance_from_prev_m: d,
      est_amount_krw: amount, amount_basis: basis, cashback_rate_percent: Math.round(rate * 1000) / 10,
      est_cashback_krw: Math.floor(amount * rate), reasons,
    });
    anchor = { lat: m.lat!, lng: m.lng! };
    if (isGu(m.gu)) gu = m.gu;
    dong = m.dong ?? dong;
  }
  if (!stops.length) return { error: "NO_STOPS", message: "코스로 이을 가맹점을 찾지 못함. 다른 동네를 물어볼 것." };

  const totalAmount = stops.reduce((s, x) => s + x.est_amount_krw, 0);
  let totalCashback = stops.reduce((s, x) => s + x.est_cashback_krw, 0);
  const remaining = spending?.has_data ? spending.cashback?.remaining_limit_krw ?? null : null;
  const notes: string[] = [];
  if (remaining != null && totalAmount > remaining) {
    // 한도를 넘는 금액에는 캐시백이 없다: 앞 장소부터 남은 한도 안에서만 센다
    let room = remaining;
    totalCashback = 0;
    for (const s of stops) {
      const used = Math.min(s.est_amount_krw, room);
      room -= used;
      s.est_cashback_krw = Math.floor(used * s.cashback_rate_percent / 100);
      totalCashback += s.est_cashback_krw;
    }
    notes.push(`이번 달 남은 한도 ${remaining.toLocaleString("ko-KR")}원을 넘는 금액은 캐시백이 없어 그만큼 뺌`);
  }
  return {
    start, stops, skipped, stops_from: stopsFrom,
    total_amount_krw: totalAmount, total_cashback_krw: totalCashback, remaining_limit_krw: remaining, notes,
  };
}

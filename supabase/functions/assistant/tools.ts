// AI 비서가 쓰는 도구 4개. 실제 조회·계산은 _shared 모듈이 하고, 여기서는 모델용 설명과 결과 모양만 정한다.
// 사용자 위치·유형은 앱이 보낸 값을 쓰고 모델이 지어내지 못하게 도구 입력에 넣지 않는다.

import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { currentRules, estimateCashback, kstDate, ruleFor, rateFor, type UserType } from "../_shared/cashback.ts";
import { CATEGORY_KEYS, GU_LIST, type CategoryKey, type Gu } from "../_shared/categories.ts";
import {
  findNearbyMerchants,
  guOfDong,
  naverMapUrl,
  recommendAlternatives,
  searchMerchantsByName,
  type LatLng,
  type Merchant,
  type Recommendation,
  type RecommendResult,
} from "../_shared/merchants.ts";
import type { SpendingAnalysis, SpendingPreferences } from "../_shared/spending.ts";
import { searchPlace } from "../_shared/places.ts";
import {
  courseFromShops, courseStopOptions, editCourse, planCourse, type CourseError, type CoursePlan, type CurrentCourse,
} from "../_shared/course.ts";
import { mayEditCourse } from "./course_intent.ts";

/** 앱 화면의 가게 카드에 쓰는 정보. */
export interface PlaceCard {
  id: number;
  name: string;
  category_key: string | null; // 팀의 19개 업종 키
  category_label: string | null;
  sub_type: string | null;
  address: string | null;
  gu: string | null;
  dong: string | null;
  distance_m: number | null;
  is_location_approx: boolean;
  is_good_price: boolean;
  is_franchise: boolean;
  cashback_rate_percent: number;
  map_url: string;
  lat: number | null;
  lng: number | null;
}

/** 코스(데이트·나들이): 앱이 지도에 순서대로 핀과 이동 선을 그린다 */
export interface CourseCard {
  start: { name: string; lat: number; lng: number };
  stops: {
    order: number; slot: string; place_id: number; distance_from_prev_m: number;
    est_amount_krw: number; cashback_rate_percent: number; est_cashback_krw: number;
  }[];
  total_amount_krw: number;
  total_cashback_krw: number;
  remaining_limit_krw: number | null;
}

/** 답변 근거: 어떤 도구를 어떤 조건으로 불러 몇 건을 얻었는지. */
export interface Evidence {
  tool: string;
  summary: string;
}

export interface ToolContext {
  db: SupabaseClient;
  location: LatLng | null;
  userType: UserType;
  places: Map<number, PlaceCard>;
  evidence: Evidence[];
  /** 사용자 소비 분석(DB 함수 spending_analysis). month 는 YYYY-MM, 없으면 기본 달. 못 불러오면 null */
  loadSpending: (month?: string | null) => Promise<SpendingAnalysis | null>;
  /** 사용자 소비 취향 요약(DB 함수 my_spending_preferences). 못 불러오면 null */
  loadPreferences: () => Promise<SpendingPreferences | null>;
  /** 코스를 짰으면 앱에 보낼 코스를 넘긴다 */
  setCourse?: (course: CourseCard) => void;
  /** 이번 질문. 코스를 고쳐도 되는지 볼 때 쓴다 */
  message: string;
  /** 동선을 원한 질문인지(course_intent.ts). 아니면 코스를 짜지 않는다 */
  courseAllowed: boolean;
  /** 지금 화면에 있는 코스. 없으면 null */
  currentCourse: CurrentCourse | null;
  /** 코스 한 곳의 후보를 보여 줬으면 그 자리 이름(점심·카페 등)을 넘긴다 */
  setCourseOptions?: (slot: string) => void;
}

const categoryEnum = z.enum(CATEGORY_KEYS);
const guEnum = z.enum(GU_LIST);

function remember(ctx: ToolContext, rows: Merchant[]) {
  const { rule } = ruleFor();
  for (const m of rows) {
    if (ctx.places.has(m.id)) continue;
    ctx.places.set(m.id, {
      id: m.id,
      name: m.name,
      category_key: m.category_key,
      category_label: m.category_label,
      sub_type: m.sub_type,
      address: m.address,
      gu: m.gu,
      dong: m.dong,
      distance_m: m.distance_m,
      is_location_approx: m.is_location_approx,
      is_good_price: m.is_good_price,
      is_franchise: m.is_franchise,
      cashback_rate_percent: Math.round(rateFor(rule, ctx.userType, m.is_good_price) * 1000) / 10,
      map_url: naverMapUrl(m.name, m.address),
      lat: m.lat,
      lng: m.lng,
    });
  }
}

/** 모델에게 돌려줄 가게 목록. 주소·좌표 대신 구·동과 거리만 준다. */
function forModel(ctx: ToolContext, rows: Merchant[]) {
  const { rule } = ruleFor();
  return rows.map((m) => ({
    id: m.id,
    name: m.name,
    category: m.category_label,
    sub_type: m.sub_type,
    area: [m.gu, m.dong].filter(Boolean).join(" "),
    distance_m: m.distance_m,
    distance_is_approx: m.is_location_approx,
    good_price_store: m.is_good_price,
    franchise: m.is_franchise,
    cashback_rate_percent: Math.round(rateFor(rule, ctx.userType, m.is_good_price) * 1000) / 10,
  }));
}

const json = (v: unknown) => JSON.stringify(v);
const NO_COURSE = { error: "NO_COURSE", message: "지금 코스가 없음. 추천 도구로 가게를 찾거나, 동선을 원하면 plan_course 를 쓸 것." };

/** 두 좌표 사이 거리(m) */
function metersBetween(a: LatLng, b: { lat: number; lng: number }): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}

/** '놀 곳'처럼 놀거리를 종류 없이 찾으면, 세부 종류를 아는 곳만 남긴다(이름만으로는 필라테스·운동 스튜디오인지 알 수 없어서). 다 빠지면 그대로 */
function knownPlayOnly<T extends { sub_type: string | null }>(rows: T[], category: string, kind: string | null | undefined): T[] {
  if (category !== "leisure" || kind) return rows;
  const known = rows.filter((m) => Boolean(m.sub_type));
  return known.length ? known : rows;
}

const MATCH_TEXT = { dish: "같은 음식", same: "같은 종류", same_unsure: "같은 종류(메뉴 확인 필요)", category: "같은 업종" } as const;
const MATCH_RANK = { dish: 0, same: 0, same_unsure: 1, category: 1 } as const;

/** 추천 결과에 '얼마나 같은 종류인지'를 붙여 모델에게 준다. */
function recForModel(ctx: ToolContext, rows: Recommendation[]) {
  return forModel(ctx, rows).map((m, i) => ({
    ...m,
    kind_match: MATCH_TEXT[rows[i].match_level] + (rows[i].dish_source === "kakao" ? "(카카오 지도 분류로 확인)" : ""),
  }));
}

/** 그룹을 어떻게 정했는지, 같은 종류가 모자라 넓혔는지 모델과 근거에 알려 줄 요약. */
function groupInfo(r: RecommendResult) {
  const sameCount = r.merchants.filter((m) => m.match_level === "dish" || m.match_level === "same").length;
  const unsure = r.merchants.length - sameCount;
  return {
    searched_kind: r.dish ?? r.group?.label ?? null,
    searched_dish: r.dish,
    kind_found_by: r.group ? { words: "사용자 말", group_name: "종류 이름", reference_merchant: "원래 가게 종류", same_sub_type_merchants: "같은 세부 종류 가게" }[r.group.source] : null,
    same_kind_count: sameCount,
    widened: r.fallback
      ? r.fallback
      : r.merchants.length === 0
      ? `근처에 ${r.dish ?? r.group?.label ?? "같은 종류"} 가맹점이 없음. 다른 음식으로 바꿔 추천하지 말고 없다고 말할 것`
      : r.dish && unsure > 0
      ? `이름·카카오 지도 분류로 '${r.dish}' 가게로 확인된 곳이 ${sameCount}곳뿐이라 같은 ${r.group?.label ?? "종류"} 가게(${r.dish}를 파는지 메뉴 확인 필요) ${unsure}곳을 뒤에 붙임`
      : null,
  };
}

export function createTools(ctx: ToolContext) {
  const findNearby = betaZodTool({
    name: "find_nearby_merchants",
    description:
      "사용자 현재 위치 주변의 온통대전 가맹점을 가까운 순으로 찾는다. 업종을 비우면 모든 업종에서 찾는다. " +
      "'캐시백 많이 주는 곳'처럼 혜택을 물으면 prefer_benefit=true 로 부른다(착한가격업소 먼저, 프랜차이즈 뒤로). " +
      "사용자 위치가 없으면 오류를 돌려주므로, 그때는 사용자에게 동네를 묻고 recommend_alternative_merchants 를 쓴다. " +
      "find_place 로 찾은 장소(학원·건물 등) 근처를 찾을 때는 around_lat/around_lng 에 그 좌표를 넣는다.",
    inputSchema: z.object({
      around_lat: z.number().min(36).max(37).optional().describe("기준 장소 위도. find_place 로 찾은 장소 기준으로 찾을 때"),
      around_lng: z.number().min(127).max(128).optional().describe("기준 장소 경도. around_lat 과 함께"),
      category: categoryEnum.optional().describe("업종 키. 비우면 전체 업종"),
      max_distance_m: z.number().int().min(100).max(5000).optional().describe("찾을 반경(m). 기본 1000"),
      limit: z.number().int().min(1).max(20).optional().describe("최대 개수. 기본 10"),
      prefer_benefit: z.boolean().optional().describe("혜택 우선 정렬 여부. 기본 false(거리순)"),
    }),
    run: async (input) => {
      const origin = input.around_lat != null && input.around_lng != null
        ? { lat: input.around_lat, lng: input.around_lng }
        : ctx.location;
      if (!origin) {
        return json({ error: "NO_LOCATION", message: "사용자 위치를 알 수 없음. 동네(구·동)를 물어볼 것." });
      }
      const maxDistanceM = input.max_distance_m ?? 1000;
      const rows = await findNearbyMerchants(ctx.db, origin, {
        category: input.category ?? null,
        maxDistanceM,
        limit: input.limit ?? 10,
        preferBenefit: input.prefer_benefit ?? false,
      });
      remember(ctx, rows);
      ctx.evidence.push({
        tool: "주변 가맹점 찾기",
        summary: `${origin === ctx.location ? "내 위치" : "찾은 장소"} 기준 반경 ${maxDistanceM}m, ${input.category ? `업종 ${rows[0]?.category_label ?? input.category}` : "전체 업종"}` +
          `${input.prefer_benefit ? ", 혜택 우선" : ""} → ${rows.length}곳`,
      });
      return json({ radius_m: maxDistanceM, count: rows.length, merchants: forModel(ctx, rows) });
    },
  });

  const recommend = betaZodTool({
    name: "recommend_alternative_merchants",
    description:
      "대체 온통대전 가맹점을 찾는다. kind(사용자 말, 예: 칼국수)나 원래 가게(exclude_merchant_id)로 세부 그룹(예: 면요리)을 도구가 스스로 알아내 " +
      "칼국수·짜장면처럼 음식을 말하면 이름에 그 음식이 든 가게(같은 음식)를 먼저 주고, 다른 음식 가게(예: 칼국수 대신 짜장면·쌀국수)로는 넓히지 않는다. 사용자 위치가 있으면 반경 안을 가까운 순으로, " +
      "없으면 같은 동 → 같은 구 순서로 넓혀 찾는다. 프랜차이즈는 뒤로 보낸다. " +
      "사용자가 '대흥동 카페'처럼 동네를 말하면 dong 에 그 동을 넣고 near_me=false 로 부른다(지금 위치가 아니라 그 동네에서 찾음). " +
      "구를 모르면 gu 를 비워도 된다(동으로 찾음). " +
      "특정 가게 대신 갈 곳을 찾을 때는 먼저 search_merchants_by_name 으로 업종·구·동·id 를 확인한 뒤 넣는다.",
    inputSchema: z.object({
      category: categoryEnum.describe("업종 키"),
      gu: guEnum.optional().describe("기준 구. 모르면 비우고 dong 만 넣어도 된다"),
      dong: z.string().max(20).optional().describe("기준 법정동 이름 (예: 궁동, 대흥동). 모르면 비움"),
      near_me: z.boolean().optional().describe("사용자 현재 위치 기준으로 찾을지. 사용자가 다른 동네를 말했으면 false. 기본 true"),
      around_lat: z.number().min(36).max(37).optional().describe("기준 장소 위도. find_place 로 찾은 장소 기준으로 찾을 때"),
      around_lng: z.number().min(127).max(128).optional().describe("기준 장소 경도. around_lat 과 함께"),

      kind: z.string().max(30).optional().describe("찾는 종류를 사용자 말 그대로 (예: 칼국수, 커피, 삼겹살, 빵집). 도구가 세부 그룹을 스스로 찾는다. 모르면 비움"),
      exclude_merchant_id: z.number().int().optional().describe("결과에서 뺄 가게 id (원래 가게)"),
      max_distance_m: z.number().int().min(100).max(5000).optional().describe("위치가 있을 때 반경(m). 기본 2000"),
      limit: z.number().int().min(1).max(20).optional().describe("최대 개수. 기본 10"),
    }),
    run: async (input) => {
      let gu = input.gu ?? null;
      let dong = input.dong?.trim() || null;
      let areaNote: string | null = null;
      if (dong) {
        const found = await guOfDong(ctx.db, dong);
        if (found) {
          dong = found.dong;
          if (!gu || found.ambiguous.length === 0) gu = gu && found.ambiguous.includes(gu) ? gu : found.gu;
          if (found.ambiguous.length && !input.gu) areaNote = `${found.dong}은 ${[found.gu, ...found.ambiguous].join("·")}에 모두 있어 ${found.gu}로 찾음`;
        } else {
          areaNote = `'${dong}'이라는 동의 가맹점을 찾지 못함`;
        }
      }
      // 찾은 장소 좌표(around)가 있으면 그 기준, 사용자가 다른 동네를 말했으면(near_me=false) 지금 위치를 쓰지 않는다
      const at = input.around_lat != null && input.around_lng != null
        ? { lat: input.around_lat, lng: input.around_lng }
        : input.near_me === false ? null : ctx.location;
      // 구·동을 말하지 않았어도 위치가 있으면 가장 가까운 가맹점의 구·동을 쓴다
      // (전에는 "위치를 확인하지 못했다"며 동네를 되물었다. 2026-12-24 실제 대화 "내 근처로 소고기 먹을래")
      if (!gu && at) {
        const near = await findNearbyMerchants(ctx.db, at, { maxDistanceM: 3000, limit: 1 }).catch(() => []);
        if (near[0]?.gu && (GU_LIST as readonly string[]).includes(near[0].gu)) { gu = near[0].gu as Gu; dong = dong ?? near[0].dong ?? null; }
      }
      if (!gu) {
        return json({ error: "AREA_UNKNOWN", message: areaNote ?? "구나 동을 알 수 없음. 사용자에게 동네를 물어볼 것." });
      }
      const result = await recommendAlternatives(ctx.db, {
        category: input.category,
        gu,
        dong,
        kind: input.kind ?? null,
        at,
        excludeId: input.exclude_merchant_id ?? null,
        maxDistanceM: input.max_distance_m ?? 2000,
        limit: input.limit ?? 10,
      });
      const rows = knownPlayOnly(result.merchants, input.category, input.kind);
      remember(ctx, rows);
      const usedLocation = Boolean(at);
      const info = groupInfo(result);
      ctx.evidence.push({
        tool: "대체 가맹점 추천",
        summary: `${gu}${dong ? ` ${dong}` : ""}, ${info.searched_kind ? `종류 ${info.searched_kind}(${info.kind_found_by})` : `업종 ${rows[0]?.category_label ?? input.category}`}, ` +
          `${input.around_lat != null ? "찾은 장소 기준" : usedLocation ? "내 위치 기준" : "동·구 기준"} → ${rows.length}곳${info.widened ? ` · ${info.widened}` : ""}`,
      });
      return json({ area: { gu, dong }, area_note: areaNote, used_location: usedLocation, ...info, count: rows.length, merchants: recForModel(ctx, rows) });
    },
  });

  const searchByName = betaZodTool({
    name: "search_merchants_by_name",
    description:
      "가게 이름(일부도 가능)으로 온통대전 가맹점을 찾는다. 가맹점인지 확인하거나, 대체 가맹점 추천 전에 업종·세부 종류·위치를 알아낼 때 쓴다. " +
      "결과가 없으면 가맹점 목록에 없는 것이다(이름 표기가 다를 수도 있음). " +
      "'차돌집', '차돌구이 파는 곳', '삼겹살집', '한우집', '고깃집'처럼 음식·고기 종류를 말한 것은 가게 이름이 아니므로 이 도구를 쓰지 말고, 추천 도구의 kind 에 그 말(차돌, 삼겹살, 한우)을 넣는다.",
    inputSchema: z.object({
      name: z.string().min(1).max(40).describe("가게 이름"),
      gu: guEnum.optional().describe("구로 좁히기. 모르면 비움"),
    }),
    run: async (input) => {
      let rows = await searchMerchantsByName(ctx.db, input.name, { gu: input.gu ?? null, limit: 8 });
      // 내 위치를 알면 거리를 붙이고 가까운 지점부터(같은 이름의 지점이 여럿일 때 가까운 곳이 먼저)
      const here = ctx.location;
      if (here) {
        rows = rows.map((m) => ({ ...m, distance_m: m.lat != null && m.lng != null ? metersBetween(here, { lat: m.lat, lng: m.lng }) : m.distance_m }))
          .sort((a, b) => (a.distance_m ?? 9e9) - (b.distance_m ?? 9e9));
      }
      ctx.evidence.push({
        tool: "가맹점 이름 검색",
        summary: `'${input.name}'${input.gu ? ` (${input.gu})` : ""} → ${rows.length}곳${here && rows.length ? " (내 위치에서 가까운 순)" : ""}`,
      });
      remember(ctx, rows);
      // 가맹점 목록에 없으면 카카오 지도에서 위치만 찾아 알려 준다(저장하지 않음)
      let notMerchant: Record<string, unknown> | null = null;
      if (rows.length === 0) {
        const found = await searchPlace(input.name).catch(() => null);
        const p = found?.[0];
        if (p) {
          notMerchant = { name: p.name, address: p.address, area: [p.gu, p.dong].filter(Boolean).join(" "), category: p.category,
            distance_m: here ? metersBetween(here, p) : null };
          ctx.evidence.push({ tool: "지도 장소 검색", summary: `'${input.name}' → ${p.name}(${p.gu ?? ""} ${p.dong ?? ""}), 온통대전 가맹점 목록에는 없음` });
        }
      }
      return json({
        count: rows.length,
        used_location: Boolean(here),
        merchants: rows.map((m) => ({ ...forModel(ctx, [m])[0], dong: m.dong, gu: m.gu, address: m.address })),
        ...(notMerchant ? { not_merchant_place: notMerchant, note: "지도에는 있지만 온통대전 가맹점 목록에는 없는 곳" } : {}),
      });
    },
  });

  const cashback = betaZodTool({
    name: "estimate_cashback",
    description:
      "결제 금액의 예상 캐시백을 계산한다. 사용자 유형은 앱 설정값을 쓰므로 넣지 않는다. 착한가격업소면 is_good_price_store=true, " +
      "땡겨요(대전 공공배달앱)에서 온통대전으로 주문하면 is_delivery_app=true(15%). 배달의민족·쿠팡이츠 같은 다른 배달앱은 온통대전으로 결제할 수 없어 캐시백이 없으니 이 도구 대신 그렇다고 말하고 땡겨요를 안내한다.",
    inputSchema: z.object({
      amount_krw: z.number().int().min(1).max(100_000_000).describe("결제 금액(원)"),
      is_good_price_store: z.boolean().optional().describe("착한가격업소 여부. 모르면 false"),
      is_delivery_app: z.boolean().optional().describe("땡겨요에서 온통대전으로 주문했는지. 모르면 false"),
    }),
    run: (input) => {
      const result = estimateCashback(
        input.amount_krw, ctx.userType, input.is_good_price_store ?? false, new Date(), input.is_delivery_app ?? false,
      );
      ctx.evidence.push({
        tool: "캐시백 계산",
        summary: `${input.amount_krw.toLocaleString("ko-KR")}원 × ${result.rate_percent}% (${result.applied}) = ` +
          `${result.estimated_cashback_krw.toLocaleString("ko-KR")}원`,
      });
      return json({ user_type: ctx.userType, ...result });
    },
  });

  const spending = betaZodTool({
    name: "get_my_spending_summary",
    description:
      "사용자의 한 달 소비 분석을 가져온다(소비 분석 화면과 같은 숫자): 총 지출, 업종별 지출·비중, 자주 간 가게(3번 이상), " +
      "온통대전 결제 비율, 받은 캐시백, 놓친 캐시백(다른 카드로 온통대전 가맹점에서 낸 돈, 남은 월 한도 안에서), 남은 한도, 비가맹점 지출. " +
      "캐시백 금액은 결제 날짜의 공식 요율과 월 충전한도로 계산된 값이니 그대로 말하고 다시 계산하지 않는다. " +
      "소비 패턴, 놓친 캐시백, '자주 가던 가게 대신 갈 곳' 질문에 쓴다. 자주 간 가게의 대체 가맹점을 찾을 때는 " +
      "repeats 의 가게 이름으로 search_merchants_by_name 을 부른 뒤 recommend_alternative_merchants 를 쓴다.",
    inputSchema: z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/).nullish().describe("YYYY-MM. 사용자가 특정 달을 물을 때만. 없으면 결제가 충분한 최근 달"),
    }),
    run: async ({ month }) => {
      const a = await ctx.loadSpending(month);
      if (!a) {
        ctx.evidence.push({ tool: "내 소비 분석", summary: "불러오지 못함" });
        return json({ error: "LOAD_FAILED", message: "소비 분석을 불러오지 못함. 잠시 후 다시 물어봐 달라고 안내할 것." });
      }
      if (!a.has_data) {
        ctx.evidence.push({ tool: "내 소비 분석", summary: "결제 내역 없음" });
        return json({
          error: "NO_TRANSACTIONS",
          message: "분석할 결제 내역을 찾지 못함. 잠시 뒤 다시 물어봐 달라고만 안내할 것. 카드·계좌 연결이나 파일 올리기는 아직 없는 기능이므로 권하지 말 것.",
        });
      }
      ctx.evidence.push({
        tool: "내 소비 분석",
        summary: `${a.month}${a.is_sample ? "(예시 데이터)" : ""}, ${a.payment_count}건 · ${(a.total_krw ?? 0).toLocaleString("ko-KR")}원, ` +
          `놓친 캐시백 ${(a.cashback?.missed_krw ?? 0).toLocaleString("ko-KR")}원`,
      });
      return json(a);
    },
  });

  const rules = betaZodTool({
    name: "get_cashback_rules",
    description:
      "온통대전 캐시백 규칙(기간별 사용자 유형 요율, 착한가격업소 요율, 월 한도, 출처 신뢰도)을 DB에서 읽은 그대로 돌려준다. " +
      "요율·한도·기간을 묻거나 '언제부터 바뀌었어?' 같은 질문에는 기억이나 참고 문서 대신 이 도구 결과로 답한다.",
    inputSchema: z.object({}),
    run: async () => {
      const today = kstDate();
      const { rule, isKnownPeriod } = ruleFor();
      ctx.evidence.push({ tool: "get_cashback_rules", summary: `오늘 규칙 ${rule.from}~${rule.to}` });
      return json({
        today,
        today_rule_registered: isKnownPeriod,
        today_rule_id: rule.id,
        user_type: ctx.userType,
        rules: currentRules().map((x) => ({
          id: x.id,
          period: `${x.from} ~ ${x.to}`,
          rate_percent: Object.fromEntries(Object.entries(x.baseRate).map(([k, v]) => [k, Math.round(v * 1000) / 10])),
          good_price_store_percent: Math.round(x.goodPriceRate * 1000) / 10,
          delivery_app_percent: Math.round(x.deliveryAppRate * 1000) / 10,
          monthly_limit_krw: x.monthlyLimit,
          limit_basis: x.limitBasis === "charge" ? "충전 한도" : "결제 금액 한도",
          confidence: { official: "공식 글 확인", news: "기사로만 확인", plan: "팀 기획서만(원문 미확인)" }[x.confidence],
          note: x.note,
        })),
        notes: [
          "추가 캐시백은 겹쳐 받을 수 없어 가장 높은 요율 하나만 적용함(기사로 확인)",
          "공식 확인이 안 된 기간은 그렇다고 밝히고, 정확한 조건은 온통대전 앱·고객센터(1661-9645)로 안내",
        ],
      });
    },
  });

  const findPlace = betaZodTool({
    name: "find_place",
    description:
      "가맹점이 아닌 일반 장소(학원·건물·역·병원·학교·백화점 등)의 위치를 카카오 지도에서 찾는다(대전 안만). " +
      "사용자가 '○○ 학원 근처', '○○역 앞'처럼 장소를 기준으로 물으면 먼저 이 도구로 좌표를 찾고, " +
      "그 좌표를 recommend_alternative_merchants 또는 find_nearby_merchants 의 around_lat/around_lng 에 넣어 가까운 가맹점을 찾는다. " +
      "동네 이름(예: 둔산동)만 말했으면 이 도구 없이 dong 으로 찾는다.",
    inputSchema: z.object({
      query: z.string().trim().min(2).max(40).describe("장소 이름. 동네를 알면 같이 (예: 둔산동 그린컴퓨터아트학원)"),
    }),
    run: async ({ query }) => {
      let found;
      try {
        found = await searchPlace(query);
      } catch (e) {
        console.error(e);
        found = undefined;
      }
      if (found === null) {
        ctx.evidence.push({ tool: "장소 찾기", summary: `'${query}' → 지도 검색 설정 없음` });
        return json({ error: "PLACE_SEARCH_OFF", message: "장소 검색을 쓸 수 없음. 사용자가 말한 동네 기준으로 찾고, 정확한 위치는 확인하지 못했다고 한 줄만 말할 것." });
      }
      if (!found) {
        ctx.evidence.push({ tool: "장소 찾기", summary: `'${query}' → 검색 오류` });
        return json({ error: "PLACE_SEARCH_FAILED", message: "장소 검색이 잠시 안 됨. 동네 기준으로 찾을 것." });
      }
      ctx.evidence.push({ tool: "장소 찾기", summary: `'${query}' → ${found.length ? found.map((p) => p.name).join(", ") : "없음"}` });
      if (!found.length) {
        return json({ count: 0, message: "대전에서 그 장소를 찾지 못함. 동네 기준으로 찾고 그렇게 말할 것." });
      }
      return json({ count: found.length, places: found });
    },
  });

  const nearPlace = betaZodTool({
    name: "recommend_near_place",
    description:
      "'월드컵경기장역 근처 카페', '그린컴퓨터아트학원 근처 칼국수'처럼 장소(역·건물·학원·백화점 등)를 기준으로 가맹점을 물을 때 쓰는 한 번에 끝나는 도구. " +
      "카카오 지도에서 장소를 찾고, 그 장소에서 가까운 같은 종류 가맹점을 찾아 순위(같은 종류 → 착한가격업소 → 평소 취향 → 동네 가게 → 거리)대로 정렬해 돌려준다. " +
      "이 도구를 쓰면 find_place, recommend_for_me, recommend_alternative_merchants 를 따로 부르지 않는다. " +
      "동네 이름(예: 둔산동)만 말했으면 이 도구 대신 recommend_alternative_merchants 에 dong 을 넣는다.",
    inputSchema: z.object({
      place: z.string().trim().min(2).max(40).describe("기준 장소 이름. 사용자가 말한 동네도 같이 (예: 둔산동 그린컴퓨터아트학원)"),
      category: categoryEnum.describe("업종 키 (예: restaurant, cafe)"),
      kind: z.string().max(30).optional().describe("찾는 종류를 사용자 말 그대로 (예: 칼국수, 커피). 도구가 세부 그룹을 스스로 찾는다"),
      limit: z.number().int().min(1).max(10).optional().describe("추천 개수. 기본 3. 사용자가 더 많이 원하면 10까지"),
    }),
    run: async (input) => {
      const limit = input.limit ?? 3;
      // 장소 찾기와 취향 불러오기를 같이
      const [found, prefs] = await Promise.all([
        searchPlace(input.place).catch((e) => { console.error(e); return undefined; }),
        ctx.loadPreferences().catch(() => null),
      ]);
      const place = found?.[0] ?? null;
      if (!place) {
        ctx.evidence.push({ tool: "장소 기준 추천", summary: `'${input.place}' → 장소를 찾지 못함` });
        return json({
          error: found === null ? "PLACE_SEARCH_OFF" : "PLACE_NOT_FOUND",
          message: "장소를 찾지 못함. 사용자가 말한 동네가 있으면 recommend_alternative_merchants 에 dong 을 넣어 찾고, 정확한 위치는 확인하지 못했다고 한 줄만 말할 것.",
        });
      }
      const gu = (GU_LIST as readonly string[]).includes(place.gu ?? "") ? place.gu as Gu : null;
      const base = {
        category: input.category,
        gu: gu ?? "서구" as Gu,
        dong: place.dong,
        at: { lat: place.lat, lng: place.lng },
        maxDistanceM: 1500,
        limit: 60, // 반경 안 같은 종류를 넉넉히 받아 아래에서 순위를 정한다(착한가격업소가 멀어도 빠지지 않게)
      };
      const result = await recommendAlternatives(ctx.db, { ...base, kind: input.kind ?? null });
      const rows = knownPlayOnly(result.merchants, input.category, input.kind);
      const info = groupInfo(result);
      // 평소 취향: 결제 내역에서 자주 가는 세부 종류, 그 종류의 프랜차이즈 비율
      const kinds = (prefs?.has_data ? prefs.favorite_kinds ?? [] : []).filter((k) => k.category_key === input.category);
      const likedSub = new Set(kinds.map((k) => k.sub_type).filter(Boolean) as string[]);
      const near = rows.filter((m) => m.distance_m != null); // 장소 기준 거리가 있는 곳만
      const pool = near.length >= limit ? near : rows;
      // 음식을 말하지 않았으면(예: '점심 먹을 곳') 평소 자주 가는 종류를 착한가격업소보다 먼저 본다
      const tasteFirst = !input.kind?.trim() && likedSub.size > 0;
      const goodPrice = (m: Recommendation) => m.is_good_price ? 0 : 1;
      const taste = (m: Recommendation) => m.sub_type && likedSub.has(m.sub_type) ? 0 : 1;
      const score = (m: Recommendation) => [
        MATCH_RANK[m.match_level],                                // 같은 종류 먼저
        tasteFirst ? taste(m) : goodPrice(m),                     // 착한가격업소 (음식 미지정이면 평소 취향)
        tasteFirst ? goodPrice(m) : taste(m),                     // 평소 취향 (음식 미지정이면 착한가격업소)
        m.is_franchise ? 1 : 0,                                   // 동네 가게
        m.distance_m ?? 99_999,                                   // 가까운 순
      ];
      const ranking = tasteFirst
        ? ["같은 종류", "평소 취향", "착한가격업소", "동네 가게", "거리"]
        : ["같은 종류", "착한가격업소", "평소 취향", "동네 가게", "거리"];
      const ranked = [...pool].sort((a, b) => {
        const x = score(a), y = score(b);
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
        return 0;
      }).slice(0, limit);
      remember(ctx, ranked);
      ctx.evidence.push({
        tool: "장소 기준 추천",
        summary: `'${input.place}' → ${place.name}(${place.gu ?? ""} ${place.dong ?? ""}), ` +
          `${info.searched_kind ?? rows[0]?.category_label ?? input.category} ${ranked.length}곳${info.widened ? ` · ${info.widened}` : ""}`,
      });
      return json({
        place: { name: place.name, address: place.address, gu: place.gu, dong: place.dong },
        other_candidates: (found ?? []).slice(1).map((p) => p.name),
        ranking,
        ...info,
        same_kind_found: ranked.some((m) => m.match_level === "dish" || m.match_level === "same"),
        taste: kinds.length ? kinds.slice(0, 2).map((k) => ({ sub_type: k.sub_type, visits_per_month: k.visits_per_month, avg_amount_krw: k.avg_amount_krw })) : null,
        merchants: recForModel(ctx, ranked).map((m, i) => ({
          rank: i + 1,
          ...m,
          matches_taste: Boolean(ranked[i].sub_type && likedSub.has(ranked[i].sub_type!)),
        })),
      });
    },
  });

  const forMe = betaZodTool({
    name: "recommend_for_me",
    description:
      "사용자의 소비 취향(주 생활 동네, 자주 가는 세부 종류, 한 번 평균 금액, 프랜차이즈 선호, 자주 가는 시간대)에 맞춰 " +
      "캐시백을 더 챙길 방법을 추천한다. 자주 가지만 온통대전으로 내지 않은 곳마다: 온통대전 가맹점이면 '같은 가게에서 온통대전으로 결제', " +
      "가맹점이 아니면 같은 세부 종류·비슷한 프랜차이즈 여부의 근처 가맹점을 찾고, 한 달 예상 추가 캐시백을 계산해 준다. " +
      "'나한테 맞는 곳', '어디서 쓰면 좋아', '내 소비에 맞춰 추천해 줘'처럼 가게 이름 없이 묻는 추천 질문에 쓴다.",
    inputSchema: z.object({
      category: categoryEnum.optional().describe("특정 업종만 볼 때(예: cafe). 없으면 전체"),
      max_places: z.number().int().min(1).max(5).optional().describe("추천할 자주 가는 곳 수. 기본 3"),
    }),
    run: async (input) => {
      const p = await ctx.loadPreferences();
      if (!p) return json({ error: "LOAD_FAILED", message: "소비 취향을 불러오지 못함. 잠시 후 다시 물어봐 달라고 안내할 것." });
      if (!p.has_data) {
        ctx.evidence.push({ tool: "내 취향 맞춤 추천", summary: "결제 내역 없음" });
        return json({ error: "NO_TRANSACTIONS", message: "분석할 결제 내역을 찾지 못함. 잠시 뒤 다시 물어봐 달라고만 안내할 것. 카드·계좌 연결이나 파일 올리기는 아직 없는 기능이므로 권하지 말 것." });
      }
      const { rule } = ruleFor();
      const home = p.home_area?.[0] ?? null;
      const targets = (p.favorite_places ?? [])
        .filter((f) => f.monthly_not_ontong_krw > 0 && !f.via_delivery_app && f.category_key)
        .filter((f) => !input.category || f.category_key === input.category)
        .sort((a, b) => b.monthly_not_ontong_krw - a.monthly_not_ontong_krw)
        .slice(0, input.max_places ?? 3);

      const pct = (r: number) => Math.round(r * 1000) / 10;
      const suggestions = [];
      for (const f of targets) {
        const habit = {
          place: f.merchant_name,
          category: f.category_label,
          sub_type: f.sub_type,
          visits_per_month: f.visits_per_month,
          avg_amount_krw: f.avg_amount_krw,
          monthly_not_ontong_krw: f.monthly_not_ontong_krw,
          usual_time: f.usual_time,
          franchise: f.is_franchise,
        };
        if (f.is_ontong_merchant) {
          const rate = rateFor(rule, ctx.userType, f.is_good_price);
          suggestions.push({
            habit,
            action: "same_place_pay_with_ontong",
            action_text: "이미 온통대전 가맹점이라 가게를 바꿀 필요 없이 온통대전 카드로 결제하면 됨",
            cashback_rate_percent: pct(rate),
            est_monthly_extra_cashback_krw: Math.floor(f.monthly_not_ontong_krw * rate),
          });
          continue;
        }
        const gu = (f.likely_gu ?? home?.gu ?? null) as Gu | null;
        if (!gu) continue;
        const base = {
          category: f.category_key as CategoryKey,
          gu,
          dong: f.likely_dong ?? home?.dong ?? null,
          at: ctx.location,
          maxDistanceM: 2000,
          limit: 15,
        };
        // 가게 이름(예: ○○칼국수)과 세부 종류를 같이 넘겨 같은 음식까지 맞춘다
        const result = await recommendAlternatives(ctx.db, { ...base, kind: [f.merchant_name, f.sub_type].filter(Boolean).join(" ") });
        let rows = result.merchants;
        const sameKind = rows.some((m) => m.match_level === "dish" || m.match_level === "same");
        // 평소 프랜차이즈를 가면 프랜차이즈 가맹점을, 동네 가게를 가면 동네 가게를 먼저
        rows = [...rows].sort((a, b) =>
          MATCH_RANK[a.match_level] - MATCH_RANK[b.match_level] ||
          Number(b.is_franchise === f.is_franchise) - Number(a.is_franchise === f.is_franchise)
        ).slice(0, 3);
        const franchiseMatched = rows.some((m) => m.is_franchise === f.is_franchise);
        remember(ctx, rows);
        suggestions.push({
          habit,
          action: "switch_to_member",
          action_text: "온통대전 가맹점이 아니라서 비슷한 가맹점으로 바꾸면 캐시백을 받음",
          matched_by: [
            sameKind ? `같은 ${result.dish ? "음식" : "종류"}(${result.dish ?? result.group?.label ?? f.sub_type ?? f.category_label})` : result.fallback ? "같은 업종" : "같은 종류(메뉴 확인 필요)",
            f.is_franchise ? (franchiseMatched ? "평소처럼 프랜차이즈" : "프랜차이즈 가맹점이 없어 동네 가게") : "평소처럼 동네 가게",
            ctx.location ? "내 위치 근처" : `${base.dong ?? gu} 근처(${f.dong ? "그 가게 동네" : `주로 ${f.usual_time}에 가는 동네`})`,
          ],
          alternatives: recForModel(ctx, rows).map((m) => ({
            ...m,
            est_monthly_extra_cashback_krw: Math.floor(f.monthly_not_ontong_krw * m.cashback_rate_percent / 100),
          })),
        });
      }

      ctx.evidence.push({
        tool: "내 취향 맞춤 추천",
        summary: `최근 ${p.period?.days ?? 90}일, 주 생활 ${home ? `${home.gu} ${home.dong}` : "동네 미상"}, ` +
          `자주 가는 곳 ${targets.length}곳 → ${suggestions.map((s) => s.habit.place).join(", ") || "추천 없음"}`,
      });
      return json({
        profile: {
          period: p.period,
          home_area: p.home_area,
          franchise_share_percent: p.franchise_share_percent,
          top_times: (p.time_pattern ?? []).slice(0, 2).map((t) => t.slot),
          area_by_time: p.area_by_time,
          favorite_kinds: (p.favorite_kinds ?? []).slice(0, 4).map((k) => ({
            category: k.category_label, sub_type: k.sub_type, visits_per_month: k.visits_per_month,
            avg_amount_krw: k.avg_amount_krw, usual_time: k.usual_time, franchise_percent: k.franchise_percent,
          })),
        },
        suggestions,
        notes: [
          "예상 추가 캐시백은 최근 한 달 평균 결제액 × 지금 요율이며, 월 충전한도 안에서만 받음(한도를 이미 다 쓰면 더 받지 못함)",
          "취향은 최근 결제 내역으로 추정한 것",
        ],
      });
    },
  });

  /** 짠 코스를 앱에 넘기고 모델에게 요약을 준다(새로 짜기·가게 잇기·고치기 공통) */
  const showCourse = (plan: CoursePlan | CourseError, tool = "코스 짜기") => {
    if ("error" in plan) {
      ctx.evidence.push({ tool, summary: plan.message });
      return json(plan);
    }
    remember(ctx, plan.stops.map((s) => s.merchant));
    ctx.setCourse?.({
      start: { name: plan.start.name, lat: plan.start.lat, lng: plan.start.lng },
      stops: plan.stops.map((s) => ({
        order: s.order, slot: s.slot, place_id: s.merchant.id, distance_from_prev_m: s.distance_from_prev_m,
        est_amount_krw: s.est_amount_krw, cashback_rate_percent: s.cashback_rate_percent, est_cashback_krw: s.est_cashback_krw,
      })),
      total_amount_krw: plan.total_amount_krw, total_cashback_krw: plan.total_cashback_krw, remaining_limit_krw: plan.remaining_limit_krw,
    });
    ctx.evidence.push({
      tool,
      summary: `${plan.start.name} 출발, ${plan.stops.map((s) => `${s.slot} ${s.merchant.name}`).join(" → ")} · 예상 ${plan.total_amount_krw.toLocaleString("ko-KR")}원, 캐시백 ${plan.total_cashback_krw.toLocaleString("ko-KR")}원` +
        `${plan.stops_from === "history" ? " (결제 내역으로 순서를 정함)" : plan.stops_from === "user" ? " (말한 순서대로)" : ""}`,
    });
    return json({
      start: plan.start.name,
      stops_from: { history: "사용자의 결제 내역으로 순서와 종류를 정함", user: "사용자가 말한 순서대로", default: "결제 내역이 없어 기본 순서(점심→카페→저녁)" }[plan.stops_from],
      stops: plan.stops.map((s) => ({
        order: s.order, slot: s.slot, name: s.merchant.name, kind: s.merchant.sub_type ?? s.kind,
        area: [s.merchant.gu, s.merchant.dong].filter(Boolean).join(" "),
        distance_from_prev_m: s.distance_from_prev_m, est_amount_krw: s.est_amount_krw, amount_basis: s.amount_basis,
        cashback_rate_percent: s.cashback_rate_percent, est_cashback_krw: s.est_cashback_krw, reasons: s.reasons,
      })),
      // 사용자가 직접 말한 장소를 못 찾았을 때만 알린다(결제 내역으로 정한 장소가 빠진 것은 말하지 않게)
      skipped: plan.stops_from === "user" ? plan.skipped : [],
      total_amount_krw: plan.total_amount_krw,
      total_cashback_krw: plan.total_cashback_krw,
      remaining_limit_krw: plan.remaining_limit_krw,
      notes: plan.notes,
    });
  };

  const course = betaZodTool({
    name: "plan_course",
    description:
      "사용자가 동선을 원할 때만 여러 장소를 순서대로 잇는 코스를 짜는 도구. 부르는 때: 코스·동선·루트를 말함, 데이트, '친구랑 놀 건데 추천해 줘', '점심부터 저녁까지 놀 거야'. " +
      "부르지 않는 때(추천 도구로 가게만 추천): 한 종류만 찾음('둔산동 카페', '밥 먹고 갈 만한 근처 카페'), '아이랑 나들이 갈 만한 곳', '오늘 둔산동에서 뭐 하지', '점심 먹고 카페 갈 건데 추천해 줘', '밥집이랑 카페 추천해 줘', 그 밖에 애매한 질문. " +
      "다음 장소는 앞 장소에서 가까운 온통대전 가맹점으로 고르고, 장소마다 예상 금액·캐시백과 하루 합계, 이번 달 남은 한도를 계산해 준다. " +
      "코스 질문에는 이 도구 하나만 부른다. stops 를 비우면 사용자의 결제 내역(평소 점심 음식, 자주 가는 카페, 놀러 가는 곳, 저녁)으로 순서와 종류를 정한다. " +
      "사용자가 순서나 종류를 말했으면(예: '카페 갔다가 저녁') 그대로 stops 에 넣는다. " +
      "start 에는 사용자가 말한 동네·장소(예: 둔산동, 대전역)를 넣고, 말하지 않았으면 비운다(지금 위치에서 시작). " +
      "'이 가게들로 동선 짜 줘'면 앞에서 추천한 가게 이름을 shops 에 그대로 넣는다. 이미 짠 코스에서 한 곳만 고칠 때는 edit_course 를 쓴다.",
    inputSchema: z.object({
      start: z.string().trim().max(40).optional().describe("출발할 동네나 장소. 말하지 않았으면 비움"),
      stops: z.array(z.object({
        slot: z.string().max(10).describe("사용자에게 보일 이름 (예: 점심, 카페, 놀거리, 저녁)"),
        category: categoryEnum.describe("업종 키"),
        kind: z.string().max(30).optional().describe("찾는 종류를 사용자 말 그대로 (예: 파스타, 커피, 영화관)"),
      })).max(5).optional().describe("사용자가 순서나 종류를 말했을 때만. 아니면 비움"),
      shops: z.array(z.string().max(60)).max(5).optional().describe("앞에서 추천한 가게들을 그대로 이을 때만 그 가게 이름들"),
    }),
    run: async (input) => {
      if (!ctx.courseAllowed) {
        return json({
          error: "ROUTE_NOT_ASKED",
          message: "사용자가 동선을 원한다고 하지 않음. 코스·동선이라는 말 없이 추천 도구(recommend_alternative_merchants, recommend_near_place 등)로 가게만 추천할 것.",
        });
      }
      if (input.shops?.length) return showCourse(await courseFromShops(ctx.db, input.shops, ctx.location, ctx));
      const plan = await planCourse(ctx.db, {
        start: input.start ?? null, location: ctx.location, stops: input.stops ?? null, userType: ctx.userType,
        loadPreferences: ctx.loadPreferences, loadSpending: () => ctx.loadSpending(null),
      });
      return showCourse(plan);
    },
  });

  const suggestStop = betaZodTool({
    name: "suggest_course_options",
    description:
      "지금 코스의 한 곳을 대신할 후보 가게를 찾는다. 코스는 바꾸지 않는다. " +
      "코스를 본 사용자가 '근처에 다른 카페도 있어?', '저녁은 고깃집이 좋겠어'처럼 다른 곳을 궁금해하거나 바라는 종류만 말하면 이 도구를 부른다. " +
      "사용자가 후보 가운데 하나를 고르면 그때 edit_course 로 바꾼다.",
    inputSchema: z.object({
      order: z.number().int().min(1).max(7).describe("[앱 정보]의 지금 코스에서 바꿀 순서 번호"),
      category: categoryEnum.optional().describe("다른 업종을 바랄 때만. 비우면 지금 가게와 같은 업종"),
      kind: z.string().max(30).optional().describe("사용자가 말한 종류 그대로 (예: 고깃집, 디저트). 말하지 않았으면 비움"),
    }),
    run: async (input) => {
      if (!ctx.currentCourse) return json(NO_COURSE);
      const found = await courseStopOptions(ctx.db, ctx.currentCourse, input, ctx.loadPreferences);
      if ("error" in found) {
        ctx.evidence.push({ tool: "코스 후보 찾기", summary: found.message });
        return json(found);
      }
      remember(ctx, found.merchants);
      ctx.setCourseOptions?.(found.slot);
      ctx.evidence.push({ tool: "코스 후보 찾기", summary: `${found.slot} 자리 근처 → ${found.merchants.length}곳 (지금 코스는 그대로)` });
      return json({ slot: found.slot, distance_from: "지금 코스의 그 장소", merchants: recForModel(ctx, found.merchants) });
    },
  });

  const editStop = betaZodTool({
    name: "edit_course",
    description:
      "지금 코스에서 한 곳만 바꾸거나 뺀다. 나머지 가게와 순서는 그대로 둔다. " +
      "'카페만 다른 데로 바꿔 줘'(replace, shop_name 비움), '저녁을 ○○로 바꿔 줘'(replace, shop_name=○○), '카페 빼고 다시 짜 줘'(remove). " +
      "사용자가 바꾸라고 하지 않았거나 후보를 고르지 않았으면 부르지 말고 suggest_course_options 를 쓴다.",
    inputSchema: z.object({
      order: z.number().int().min(1).max(7).describe("[앱 정보]의 지금 코스에서 고칠 순서 번호"),
      action: z.enum(["replace", "remove"]),
      shop_name: z.string().max(60).optional().describe("사용자가 고른 가게 이름 그대로. 고르지 않았으면 비움"),
      category: categoryEnum.optional().describe("다른 업종으로 바꿀 때만"),
      kind: z.string().max(30).optional().describe("바라는 종류를 말했을 때만 (예: 노래방)"),
    }),
    run: async (input) => {
      if (!ctx.currentCourse) return json(NO_COURSE);
      if (!mayEditCourse(ctx.message, input.shop_name)) {
        return json({ error: "NOT_CHOSEN", message: "사용자가 아직 고르지 않음. 코스를 바꾸지 말고 suggest_course_options 로 후보를 보여 줄 것." });
      }
      return showCourse(await editCourse(ctx.db, ctx.currentCourse, {
        order: input.order, action: input.action, shopName: input.shop_name?.trim() || null, category: input.category, kind: input.kind,
      }, ctx), "코스 고치기");
    },
  });

  return [findNearby, recommend, searchByName, cashback, spending, rules, forMe, findPlace, nearPlace, course, suggestStop, editStop];
}

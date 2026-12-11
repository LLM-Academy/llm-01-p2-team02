// AI 비서가 쓰는 도구 4개. 실제 조회·계산은 _shared 모듈이 하고, 여기서는 모델용 설명과 결과 모양만 정한다.
// 사용자 위치·유형은 앱이 보낸 값을 쓰고 모델이 지어내지 못하게 도구 입력에 넣지 않는다.

import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { currentRules, estimateCashback, kstDate, ruleFor, rateFor, type UserType } from "../_shared/cashback.ts";
import { CATEGORY_KEYS, GU_LIST } from "../_shared/categories.ts";
import {
  findNearbyMerchants,
  naverMapUrl,
  recommendAlternatives,
  searchMerchantsByName,
  type LatLng,
  type Merchant,
} from "../_shared/merchants.ts";
import type { SpendingAnalysis } from "../_shared/spending.ts";

/** 앱 화면의 가게 카드에 쓰는 정보. */
export interface PlaceCard {
  id: number;
  name: string;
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

export function createTools(ctx: ToolContext) {
  const findNearby = betaZodTool({
    name: "find_nearby_merchants",
    description:
      "사용자 현재 위치 주변의 온통대전 가맹점을 가까운 순으로 찾는다. 업종을 비우면 모든 업종에서 찾는다. " +
      "'캐시백 많이 주는 곳'처럼 혜택을 물으면 prefer_benefit=true 로 부른다(착한가격업소 먼저, 프랜차이즈 뒤로). " +
      "사용자 위치가 없으면 오류를 돌려주므로, 그때는 사용자에게 동네를 묻고 recommend_alternative_merchants 를 쓴다.",
    inputSchema: z.object({
      category: categoryEnum.optional().describe("업종 키. 비우면 전체 업종"),
      max_distance_m: z.number().int().min(100).max(5000).optional().describe("찾을 반경(m). 기본 1000"),
      limit: z.number().int().min(1).max(20).optional().describe("최대 개수. 기본 10"),
      prefer_benefit: z.boolean().optional().describe("혜택 우선 정렬 여부. 기본 false(거리순)"),
    }),
    run: async (input) => {
      if (!ctx.location) {
        return json({ error: "NO_LOCATION", message: "사용자 위치를 알 수 없음. 동네(구·동)를 물어볼 것." });
      }
      const maxDistanceM = input.max_distance_m ?? 1000;
      const rows = await findNearbyMerchants(ctx.db, ctx.location, {
        category: input.category ?? null,
        maxDistanceM,
        limit: input.limit ?? 10,
        preferBenefit: input.prefer_benefit ?? false,
      });
      remember(ctx, rows);
      ctx.evidence.push({
        tool: "주변 가맹점 찾기",
        summary: `반경 ${maxDistanceM}m, ${input.category ? `업종 ${rows[0]?.category_label ?? input.category}` : "전체 업종"}` +
          `${input.prefer_benefit ? ", 혜택 우선" : ""} → ${rows.length}곳`,
      });
      return json({ radius_m: maxDistanceM, count: rows.length, merchants: forModel(ctx, rows) });
    },
  });

  const recommend = betaZodTool({
    name: "recommend_alternative_merchants",
    description:
      "같은 업종(세부 종류를 주면 그 종류만)의 대체 온통대전 가맹점을 찾는다. 사용자 위치가 있으면 반경 안을 가까운 순으로, " +
      "없으면 같은 동 → 같은 구 순서로 넓혀 찾는다. 프랜차이즈는 뒤로 보낸다. " +
      "특정 가게 대신 갈 곳을 찾을 때는 먼저 search_merchants_by_name 으로 업종·세부 종류·구·동·id 를 확인한 뒤 넣는다.",
    inputSchema: z.object({
      category: categoryEnum.describe("업종 키"),
      gu: guEnum.describe("기준 구. 위치가 없을 때 이 구 안에서 찾는다"),
      dong: z.string().max(20).optional().describe("기준 법정동 이름 (예: 궁동). 모르면 비움"),
      sub_type: z.string().max(30).optional().describe("세부 종류 (예: 커피, 치킨). 모르면 비움"),
      exclude_merchant_id: z.number().int().optional().describe("결과에서 뺄 가게 id (원래 가게)"),
      max_distance_m: z.number().int().min(100).max(5000).optional().describe("위치가 있을 때 반경(m). 기본 2000"),
      limit: z.number().int().min(1).max(20).optional().describe("최대 개수. 기본 10"),
    }),
    run: async (input) => {
      const rows = await recommendAlternatives(ctx.db, {
        category: input.category,
        gu: input.gu,
        dong: input.dong ?? null,
        subType: input.sub_type ?? null,
        at: ctx.location,
        excludeId: input.exclude_merchant_id ?? null,
        maxDistanceM: input.max_distance_m ?? 2000,
        limit: input.limit ?? 10,
      });
      remember(ctx, rows);
      ctx.evidence.push({
        tool: "대체 가맹점 추천",
        summary: `${input.gu}${input.dong ? ` ${input.dong}` : ""}, 업종 ${rows[0]?.category_label ?? input.category}` +
          `${input.sub_type ? `(${input.sub_type})` : ""}, ${ctx.location ? "내 위치 기준" : "동·구 기준"} → ${rows.length}곳`,
      });
      return json({ used_location: Boolean(ctx.location), count: rows.length, merchants: forModel(ctx, rows) });
    },
  });

  const searchByName = betaZodTool({
    name: "search_merchants_by_name",
    description:
      "가게 이름(일부도 가능)으로 온통대전 가맹점을 찾는다. 가맹점인지 확인하거나, 대체 가맹점 추천 전에 업종·세부 종류·위치를 알아낼 때 쓴다. " +
      "결과가 없으면 가맹점 목록에 없는 것이다(이름 표기가 다를 수도 있음).",
    inputSchema: z.object({
      name: z.string().min(1).max(40).describe("가게 이름"),
      gu: guEnum.optional().describe("구로 좁히기. 모르면 비움"),
    }),
    run: async (input) => {
      const rows = await searchMerchantsByName(ctx.db, input.name, { gu: input.gu ?? null, limit: 8 });
      ctx.evidence.push({
        tool: "가맹점 이름 검색",
        summary: `'${input.name}'${input.gu ? ` (${input.gu})` : ""} → ${rows.length}곳`,
      });
      remember(ctx, rows);
      return json({
        count: rows.length,
        merchants: rows.map((m) => ({ ...forModel(ctx, [m])[0], dong: m.dong, gu: m.gu })),
      });
    },
  });

  const cashback = betaZodTool({
    name: "estimate_cashback",
    description:
      "결제 금액의 예상 캐시백을 계산한다. 사용자 유형은 앱 설정값을 쓰므로 넣지 않는다. 착한가격업소면 is_good_price_store=true, " +
      "배달앱(배달의민족·땡겨요 등) 주문이면 is_delivery_app=true.",
    inputSchema: z.object({
      amount_krw: z.number().int().min(1).max(100_000_000).describe("결제 금액(원)"),
      is_good_price_store: z.boolean().optional().describe("착한가격업소 여부. 모르면 false"),
      is_delivery_app: z.boolean().optional().describe("배달앱 주문 여부. 모르면 false"),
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
          message: "결제 내역이 없음. 소비 분석 화면에서 '예시 데이터로 체험하기'를 누르거나 카드·계좌를 연결하면 분석할 수 있다고 안내할 것.",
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

  return [findNearby, recommend, searchByName, cashback, spending, rules];
}

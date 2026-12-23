// 온통대전 캐시백 규칙.
// 원본은 DB 표 public.cashback_rules (supabase/migrations/20261211000000_spending_analysis.sql).
// 요청마다 loadCashbackRules(db)로 DB에서 읽고, 읽지 못하면 아래 FALLBACK_RULES(같은 값)를 쓴다.
// 우대 요율이 겹치면 가장 높은 요율 하나만 적용한다(추가 캐시백 중복 불가: 헤럴드경제 2026-09-29 보도).
import type { SupabaseClient } from "@supabase/supabase-js";

export const USER_TYPES = ["일반 시민", "청년", "복지대상자"] as const;
export type UserType = (typeof USER_TYPES)[number];

export type RuleConfidence = "official" | "news" | "plan";

export interface CashbackRule {
  id: string;
  from: string; // YYYY-MM-DD (한국 시간 기준)
  to: string;
  monthlyLimit: number; // 월 한도(원). limitBasis 가 charge 면 충전 한도
  limitBasis: "charge" | "payment";
  baseRate: Record<UserType, number>; // 0.13 = 13%
  goodPriceRate: number; // 착한가격업소
  deliveryAppRate: number; // 땡겨요(대전 공공배달앱)에서 온통대전으로 결제한 주문. 9월부터 15%(2026-12-22 앱 표기로 팀 확인)
  confidence: RuleConfidence; // official: 공식 글, news: 기사, plan: 팀 기획서만
  note: string;
  sources: string[];
}

const CITY = "https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=";

const r = (
  id: string, to: string, citizen: number, youth: number, welfare: number, goodPrice: number,
  monthlyLimit: number, confidence: RuleConfidence, note: string, sources: string[],
  deliveryApp = 15,
): CashbackRule => ({
  id, from: id, to, monthlyLimit, limitBasis: "charge",
  baseRate: { "일반 시민": citizen / 100, 청년: youth / 100, 복지대상자: welfare / 100 },
  goodPriceRate: goodPrice / 100, deliveryAppRate: deliveryApp / 100, confidence, note, sources,
});

/** DB를 읽지 못할 때 쓰는 예비 값. DB 표와 같은 값이어야 한다(최신 기간이 맨 앞). */
export const FALLBACK_RULES: CashbackRule[] = [
  r("2026-11-16", "2026-12-31", 13, 13, 16, 15, 700_000, "official",
    "대전시 2026-11-02 글: 11월 16일부터 일반 13%, 복지대상자 16%", [`${CITY}1525737698`, `${CITY}1524952642`]),
  r("2026-11-01", "2026-11-15", 15, 15, 18, 15, 700_000, "official",
    "대전시 2026-11-02 글: 10월 29일~11월 15일 15%, 복지대상자 최대 18%, 11~12월 월 충전한도 70만 원", [`${CITY}1525737698`]),
  r("2026-10-29", "2026-10-31", 15, 15, 18, 15, 500_000, "official",
    "대전시 2026-11-02 글 그림: 10월 29일~11월 15일 캐시백 15%(복지대상자 최대 18%). 10월 충전한도 50만 원", [`${CITY}1525737698`, `${CITY}1524952642`]),
  r("2026-10-20", "2026-10-28", 10, 10, 13, 15, 500_000, "official",
    "대전시 2026-10-20 글: 10월 20일부터 월 충전한도 50만 원, 캐시백 10%", [`${CITY}1524952642`, `${CITY}1524207925`]),
  r("2026-10-01", "2026-10-19", 10, 10, 13, 15, 300_000, "official",
    "대전시 2026-10-08 글: 일반 10%, 복지대상자 등 최대 13%, 착한가격업소 최대 15%", [`${CITY}1524207925`]),
  r("2026-09-01", "2026-09-30", 15, 15, 15, 15, 300_000, "official",
    "대전시 2026-09-21 글: 기본 월 충전한도 30만 원 10%, 9월 한 달 15%", [`${CITY}1523074468`]),
  r("2026-07-01", "2026-08-31", 0, 0, 0, 0, 300_000, "plan",
    "재정 문제로 캐시백 일시 중단(팀 기획서 기준, 공식 글 미확인)", ["docs/ontong-assistant/02_planning_doc.md"], 0),
];

let activeRules: CashbackRule[] = FALLBACK_RULES;
let loadedAt = 0;
const CACHE_MS = 10 * 60 * 1000;

interface RuleRow {
  id: string; valid_from: string; valid_to: string;
  rate_citizen: number | string; rate_youth: number | string; rate_welfare: number | string;
  rate_good_price: number | string; rate_delivery_app: number | string | null; monthly_limit_krw: number; limit_basis: "charge" | "payment";
  confidence: RuleConfidence; note: string | null; sources: string[] | null;
}

/** DB의 적용 중인 규칙을 읽어 둔다(10분 캐시). 실패하면 예비 값을 그대로 쓴다. */
export async function loadCashbackRules(db: SupabaseClient): Promise<"db" | "fallback"> {
  if (Date.now() - loadedAt < CACHE_MS && activeRules !== FALLBACK_RULES) return "db";
  const { data, error } = await db
    .from("cashback_rules")
    .select("id, valid_from, valid_to, rate_citizen, rate_youth, rate_welfare, rate_good_price, rate_delivery_app, monthly_limit_krw, limit_basis, confidence, note, sources")
    .eq("status", "active")
    .order("valid_from", { ascending: false });
  if (error || !data?.length) {
    console.warn("cashback_rules 를 읽지 못해 예비 규칙을 씁니다:", error?.message ?? "행 없음");
    activeRules = FALLBACK_RULES;
    return "fallback";
  }
  activeRules = (data as RuleRow[]).map((row) => ({
    id: row.id,
    from: row.valid_from,
    to: row.valid_to,
    monthlyLimit: row.monthly_limit_krw,
    limitBasis: row.limit_basis,
    baseRate: {
      "일반 시민": Number(row.rate_citizen) / 100,
      청년: Number(row.rate_youth) / 100,
      복지대상자: Number(row.rate_welfare) / 100,
    },
    goodPriceRate: Number(row.rate_good_price) / 100,
    deliveryAppRate: Number(row.rate_delivery_app ?? 15) / 100,
    confidence: row.confidence,
    note: row.note ?? "",
    sources: row.sources ?? [],
  }));
  loadedAt = Date.now();
  return "db";
}

/** 지금 쓰는 규칙 목록(최신 기간이 맨 앞). */
export function currentRules(): CashbackRule[] {
  return activeRules;
}

/** 한국 시간 기준 날짜 문자열 (YYYY-MM-DD). */
export function kstDate(date: Date = new Date()): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 날짜에 맞는 규칙. 표에 없는 날짜면 가장 최근 규칙을 쓰고 isKnownPeriod=false 로 알린다. */
export function ruleFor(date: Date = new Date()): { rule: CashbackRule; isKnownPeriod: boolean } {
  const d = kstDate(date);
  const found = activeRules.find((x) => x.from <= d && d <= x.to);
  const latest = [...activeRules].sort((a, b) => b.from.localeCompare(a.from))[0];
  return { rule: found ?? latest, isKnownPeriod: Boolean(found) };
}

/** 땡겨요 주문은 땡겨요 요율 하나(15%). 그 밖에는 우대가 겹치면 높은 쪽 하나 */
export function rateFor(rule: CashbackRule, userType: UserType, isGoodPrice: boolean, isDeliveryApp = false): number {
  if (isDeliveryApp) return rule.deliveryAppRate;
  return Math.max(rule.baseRate[userType], isGoodPrice ? rule.goodPriceRate : 0);
}

export interface CashbackEstimate {
  amount_krw: number;
  rate_percent: number;
  estimated_cashback_krw: number;
  applied: string;
  monthly_limit_krw: number;
  rule_period: string;
  rule_is_current: boolean;
  rule_confidence: RuleConfidence;
  notes: string[];
}

export function estimateCashback(
  amountKrw: number,
  userType: UserType,
  isGoodPrice: boolean,
  date: Date = new Date(),
  isDeliveryApp = false,
): CashbackEstimate {
  const { rule, isKnownPeriod } = ruleFor(date);
  const rate = rateFor(rule, userType, isGoodPrice, isDeliveryApp);
  const capped = Math.min(amountKrw, rule.monthlyLimit);
  const notes = [
    "예상 금액이며 실제 지급액과 다를 수 있음",
    "온통대전 가맹점에서 온통대전 카드로 결제해야 캐시백이 붙음",
  ];
  if (rule.limitBasis === "charge") notes.push("월 한도는 충전 한도이며, 충전한 돈을 그달에 쓴다고 보고 계산함");
  if (rule.confidence !== "official") notes.push(`이 기간 규칙은 ${rule.confidence === "news" ? "기사" : "팀 기획서"} 기준이라 공식 확인이 안 됨`);
  if (amountKrw > rule.monthlyLimit) {
    notes.push(`월 한도 ${rule.monthlyLimit.toLocaleString("ko-KR")}원을 넘는 금액은 캐시백 없음`);
  }
  if (!isKnownPeriod) notes.push("오늘 날짜의 정책이 등록되지 않아 가장 최근 규칙으로 계산함");
  if (rate === 0) notes.push("이 기간은 캐시백이 중단된 기간");
  const applied = isDeliveryApp
    ? "땡겨요 주문"
    : isGoodPrice && rule.goodPriceRate >= rule.baseRate[userType]
    ? "착한가격업소 우대"
    : `${userType} 기본`;
  return {
    amount_krw: amountKrw,
    rate_percent: Math.round(rate * 1000) / 10,
    estimated_cashback_krw: Math.floor(capped * rate),
    applied,
    monthly_limit_krw: rule.monthlyLimit,
    rule_period: `${rule.from} ~ ${rule.to}`,
    rule_is_current: isKnownPeriod,
    rule_confidence: rule.confidence,
    notes,
  };
}

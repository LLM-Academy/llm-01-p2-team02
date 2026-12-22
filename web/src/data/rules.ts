import type { UserType } from "@/lib/types";

/**
 * 캐시백 규칙.
 * - 원본은 Supabase 표 cashback_rules 예요(챗봇도 같은 표를 읽어요). 앱을 열 때 읽어서 setRules로 바꿔 넣어요.
 * - 아래 값은 표를 못 읽을 때 쓰는 예비 값이에요. 2026-12-14에 표와 같은 것을 확인했어요.
 * - 우대는 겹치지 않고 가장 높은 요율 하나만, 땡겨요 주문은 땡겨요 요율(15%)만 적용해요.
 */
export interface CashbackRule {
  from: string; // YYYY-MM-DD (한국 시간)
  to: string;
  monthlyLimit: number;
  /** 사용자 유형별 요율(%) */
  base: Record<UserType, number>;
  /** 착한가격업소 요율(%) */
  good: number;
  /** 배달앱 주문 요율(%) */
  delivery: number;
}

const r = (from: string, to: string, citizen: number, youth: number, welfare: number, good: number, delivery: number, monthlyLimit: number): CashbackRule =>
  ({ from, to, monthlyLimit, base: { "일반 시민": citizen, 청년: youth, 복지대상자: welfare }, good, delivery });

/** 최신 기간이 맨 앞 */
let RULES: CashbackRule[] = [
  r("2026-11-16", "2026-12-31", 13, 13, 16, 15, 15, 700_000),
  r("2026-11-01", "2026-11-15", 15, 15, 18, 15, 15, 700_000),
  r("2026-10-29", "2026-10-31", 15, 15, 18, 15, 15, 500_000),
  r("2026-10-20", "2026-10-28", 10, 10, 13, 15, 15, 500_000),
  r("2026-10-01", "2026-10-19", 10, 10, 13, 15, 15, 300_000),
  r("2026-09-01", "2026-09-30", 15, 15, 15, 15, 15, 300_000),
  r("2026-07-01", "2026-08-31", 0, 0, 0, 0, 0, 300_000),
];
let TODAY = "";

/** Supabase에서 읽은 규칙으로 바꿔요 */
export const setRules = (L: CashbackRule[]) => { if (L.length) RULES = [...L].sort((a, b) => b.from.localeCompare(a.from)); };
/** 오늘(한국 시간, YYYY-MM-DD). 데이터를 불러올 때 한 번 정해요 */
export const setToday = (d: string) => { TODAY = d; };

/** 그날의 규칙. 표에 없는 날이면 가장 최근 규칙 */
export const ruleOn = (ymd: string): CashbackRule => RULES.find((x) => x.from <= ymd && ymd <= x.to) ?? RULES[0];
/** 지금 적용 중인 규칙 */
export const ruleNow = () => (TODAY ? ruleOn(TODAY) : RULES[0]);
/** 그달의 규칙(말일 기준). 월 한도는 이걸로 봐요 */
export const ruleOfMonth = (y: number, m: number) => ruleOn(ymdOf(y, m, new Date(y, m, 0).getDate()));
export const ymdOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** 앱의 사용자 유형 이름 → 규칙의 사용자 유형 */
export const toUserType = (u: string): UserType => (u === "복지대상자" || u === "청년" ? u : "일반 시민");

/** 결제 한 건에 적용되는 요율(%) */
export const rateOn = (rule: CashbackRule, utype: string, good?: boolean, delivery?: boolean) =>
  delivery ? rule.delivery : Math.max(rule.base[toUserType(utype)], good ? rule.good : 0);

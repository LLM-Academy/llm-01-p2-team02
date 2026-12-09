import type { MerchantType, UserType } from "@/lib/types";

/**
 * 캐시백 규칙 데이터.
 * 출처: docs/ontong-assistant/02_planning_doc.md (2026.11.16~12.31 기준)
 * 규칙이 바뀌면 이 표만 고치면 된다. 우대 요율 중복 적용 여부는 대전시 확인 필요 → 현재는 "가장 높은 요율 1개" 적용.
 */
export interface CashbackRule {
  id: string;
  from: string; // YYYY-MM-DD
  to: string;
  monthlyLimit: number;
  baseRate: Record<UserType, number>;
  merchantTypeRate: Partial<Record<MerchantType, number>>;
  source: string;
}

export const CASHBACK_RULES: CashbackRule[] = [
  {
    id: "2026-11-16",
    from: "2026-11-16",
    to: "2026-12-31",
    monthlyLimit: 700_000,
    baseRate: { "일반 시민": 0.13, 청년: 0.13, 복지대상자: 0.16 },
    merchantTypeRate: { 착한가격업소: 0.15 },
    source: "https://ontongdaejeoncard.kr/",
  },
  {
    id: "2026-10-29",
    from: "2026-10-29",
    to: "2026-11-15",
    monthlyLimit: 700_000,
    baseRate: { "일반 시민": 0.15, 청년: 0.15, 복지대상자: 0.18 },
    merchantTypeRate: { 착한가격업소: 0.15 },
    source: "https://ontongdaejeoncard.kr/",
  },
];

export function ruleFor(date: Date): CashbackRule {
  const d = date.toISOString().slice(0, 10);
  return CASHBACK_RULES.find((r) => r.from <= d && d <= r.to) ?? CASHBACK_RULES[0];
}

export function rateFor(rule: CashbackRule, userType: UserType, merchantType: MerchantType): number {
  return Math.max(rule.baseRate[userType], rule.merchantTypeRate[merchantType] ?? 0);
}

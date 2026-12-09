import { DONGS, MERCHANTS } from "@/data/merchants";
import { rateFor, ruleFor } from "@/data/rules";
import type { Analysis } from "./analysis";
import type { Category, Merchant, MerchantType, UserType } from "./types";

export interface Preferences {
  /** 추천 기준 위치(동) */
  baseDong: string;
  /** 이동 가능 거리 km */
  maxKm: number;
  /** 선호하는 가맹점 유형 */
  likedTypes: MerchantType[];
}

export interface Recommendation {
  merchant: Merchant;
  rate: number;
  distanceKm: number;
  score: number;
  /** 이 카테고리 한 달 지출을 여기서 온통대전으로 쓰면 받을 예상 캐시백 (월 한도 반영) */
  expectedMonthly: number;
  reasons: string[];
}

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * 점수 = 카테고리 적합성(내 지출 비중) + 캐시백 요율 + 거리 + 개인 선호.
 * 광고성 노출 없이 이 기준만 쓴다 (기획서 11장 공정성 대응).
 */
export function recommend(
  analysis: Analysis,
  userType: UserType,
  prefs: Preferences,
  category: Category | "전체",
  limit = 10,
): Recommendation[] {
  const base = DONGS.find((d) => d.name === prefs.baseDong) ?? DONGS[0];
  const rule = ruleFor(new Date(`${analysis.month}-15T00:00:00+09:00`));
  const shareOf = new Map(analysis.byCategory.map((c) => [c.category, c]));

  return MERCHANTS.filter((m) => m.isOntong && (category === "전체" || m.category === category))
    .map((m) => {
      const rate = rateFor(rule, userType, m.type);
      const dist = distanceKm(base.lat, base.lng, m.lat, m.lng);
      const stat = shareOf.get(m.category);
      const share = stat?.share ?? 0;
      const liked = prefs.likedTypes.includes(m.type);
      const score =
        0.35 * Math.min(1, share * 2.5) +
        0.35 * Math.min(1, (rate - 0.1) / 0.08) +
        0.3 * Math.max(0, 1 - dist / prefs.maxKm) +
        (liked ? 0.15 : 0);
      const monthlySpend = stat?.total ?? 0;
      const expectedMonthly = Math.round(Math.min(monthlySpend, analysis.cashback.monthlyLimit) * rate);
      const reasons: string[] = [];
      if (share >= 0.2) reasons.push(`${m.category} 지출 비중 ${Math.round(share * 100)}%`);
      if (rate > rule.baseRate[userType]) reasons.push(`${m.type} 우대 요율`);
      else if (m.type !== "일반") reasons.push(m.type);
      if (dist <= 1) reasons.push("1km 이내");
      if (liked) reasons.push("선호 유형");
      return { merchant: m, rate, distanceKm: dist, score, expectedMonthly, reasons };
    })
    .filter((r) => r.distanceKm <= prefs.maxKm)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

import { MERCHANT_BY_ID } from "@/data/merchants";
import { rateFor, ruleFor } from "@/data/rules";
import { CATEGORIES, type Category, type Transaction, type UserType } from "./types";

export interface CategoryStat {
  category: Category;
  total: number;
  count: number;
  share: number;
}

export interface Analysis {
  month: string; // YYYY-MM
  total: number;
  byCategory: CategoryStat[];
  repeats: { merchantName: string; category: Category; count: number; total: number }[];
  cashback: {
    rate: number;
    monthlyLimit: number;
    /** 온통대전으로 온통대전 가맹점에서 결제해 한도 안에서 쌓인 예상 캐시백 */
    earned: number;
    usedTowardLimit: number;
    remainingLimit: number;
    /** 다른 카드로 온통대전 가맹점에서 결제해 놓친 예상 캐시백 */
    missed: number;
    /** 비가맹점 결제 금액 */
    nonOntongSpend: number;
  };
}

export const monthOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function availableMonths(txs: Transaction[]): string[] {
  return [...new Set(txs.map((t) => monthOf(t.paidAt)))].sort().reverse();
}

/** 이번 달 내역이 적으면(월초) 지난달을 기본으로 보여준다 */
export function defaultMonth(txs: Transaction[]): string | undefined {
  const months = availableMonths(txs);
  return months.find((m) => txs.filter((t) => monthOf(t.paidAt) === m).length >= 15) ?? months[0];
}

export function analyze(txs: Transaction[], userType: UserType, month: string): Analysis {
  const list = txs.filter((t) => monthOf(t.paidAt) === month);
  const total = list.reduce((s, t) => s + t.amount, 0);

  const byCategory = CATEGORIES.map((category) => {
    const items = list.filter((t) => t.category === category);
    const sum = items.reduce((s, t) => s + t.amount, 0);
    return { category, total: sum, count: items.length, share: total ? sum / total : 0 };
  }).sort((a, b) => b.total - a.total);

  const repeatMap = new Map<string, { merchantName: string; category: Category; count: number; total: number }>();
  for (const t of list) {
    const r = repeatMap.get(t.merchantId) ?? { merchantName: t.merchantName, category: t.category, count: 0, total: 0 };
    r.count++;
    r.total += t.amount;
    repeatMap.set(t.merchantId, r);
  }
  const repeats = [...repeatMap.values()].filter((r) => r.count >= 3).sort((a, b) => b.count - a.count);

  // 캐시백: 결제 시점 규칙으로, 시간순으로 한도를 채운다.
  // 한도·기본 요율 표시는 그달 마지막 결제 시점 규칙 기준
  const lastPaid = list.reduce((m, t) => (t.paidAt > m ? t.paidAt : m), `${month}-01T00:00:00+09:00`);
  const rule = ruleFor(new Date(lastPaid));
  let used = 0;
  let earned = 0;
  let missed = 0;
  let nonOntongSpend = 0;
  for (const t of [...list].sort((a, b) => a.paidAt.localeCompare(b.paidAt))) {
    const m = MERCHANT_BY_ID.get(t.merchantId);
    if (!m?.isOntong) {
      nonOntongSpend += t.amount;
      continue;
    }
    const r = rateFor(ruleFor(new Date(t.paidAt)), userType, m.type);
    if (t.institutionId === "ontong") {
      const eligible = Math.max(0, Math.min(t.amount, rule.monthlyLimit - used));
      used += eligible;
      earned += eligible * r;
    } else {
      missed += t.amount * r;
    }
  }
  const remainingLimit = rule.monthlyLimit - used;
  // 남은 한도를 넘는 결제는 온통대전으로 했어도 캐시백이 없으므로 그만큼은 놓친 금액에서 뺀다
  missed = Math.min(missed, remainingLimit * Math.max(rule.baseRate[userType], ...Object.values(rule.merchantTypeRate)));

  return {
    month,
    total,
    byCategory,
    repeats,
    cashback: {
      rate: rule.baseRate[userType],
      monthlyLimit: rule.monthlyLimit,
      earned: Math.round(earned),
      usedTowardLimit: used,
      remainingLimit,
      missed: Math.round(missed),
      nonOntongSpend,
    },
  };
}

export const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
export const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;

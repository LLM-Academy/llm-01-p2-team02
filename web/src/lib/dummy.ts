import { DONGS, MERCHANTS } from "@/data/merchants";
import type { Category, DummyUser, Merchant, Transaction, UserType } from "./types";

/**
 * 팀이 만든 예시 결제 내역 (PRD: 사용자 유형별 30명 정도).
 * 시드 고정 난수라서 누가 열어도 같은 데이터가 나온다.
 */

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPE_PLAN: { type: UserType; count: number; ages: string[]; weights: Record<Category, number>; avg: [number, number] }[] = [
  { type: "일반 시민", count: 12, ages: ["30대", "40대", "50대"], weights: { 음식: 4, 카페: 2, 문화: 1, 쇼핑: 3, 생활: 2 }, avg: [9000, 45000] },
  { type: "복지대상자", count: 9, ages: ["60대", "70대 이상", "40대"], weights: { 음식: 3, 카페: 1, 문화: 0.5, 쇼핑: 2, 생활: 4 }, avg: [5000, 30000] },
  { type: "청년", count: 9, ages: ["20대", "30대"], weights: { 음식: 4, 카페: 4, 문화: 2, 쇼핑: 2, 생활: 1 }, avg: [4500, 28000] },
];

const INSTITUTION_MIX: [string, number][] = [
  ["ontong", 0.55],
  ["hana-card", 0.3],
  ["hana-bank", 0.15],
];

function pickWeighted<T>(rand: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [v, w] of items) {
    if ((r -= w) <= 0) return v;
  }
  return items[items.length - 1][0];
}

function genUser(idx: number, type: (typeof TYPE_PLAN)[number], n: number): DummyUser {
  const rand = mulberry32(1000 + idx);
  const home = DONGS[Math.floor(rand() * DONGS.length)];
  const near = DONGS.filter((d) => d.name !== home.name)[Math.floor(rand() * (DONGS.length - 1))];
  const pool = MERCHANTS.filter((m) => m.dong === home.name || m.dong === near.name);
  // 단골 3곳: 반복 소비 분석에 쓰임
  const favorites: Merchant[] = Array.from({ length: 3 }, () => pool[Math.floor(rand() * pool.length)]);

  const txCount = 35 + Math.floor(rand() * 20);
  const start = new Date("2026-11-01T00:00:00+09:00").getTime();
  const end = new Date("2026-12-08T23:00:00+09:00").getTime();
  const catItems = Object.entries(type.weights) as [Category, number][];

  const txs: Transaction[] = [];
  for (let i = 0; i < txCount; i++) {
    let m: Merchant;
    if (rand() < 0.3) {
      m = favorites[Math.floor(rand() * favorites.length)];
    } else {
      const cat = pickWeighted(rand, catItems);
      const cands = pool.filter((p) => p.category === cat);
      m = cands[Math.floor(rand() * cands.length)];
    }
    const [lo, hi] = type.avg;
    const amount = Math.round((lo + rand() * (hi - lo)) / 100) * 100;
    const at = new Date(start + rand() * (end - start));
    at.setHours(8 + Math.floor(rand() * 13), Math.floor(rand() * 60), 0, 0);
    txs.push({
      id: `u${idx}-t${i}`,
      paidAt: at.toISOString(),
      merchantId: m.id,
      merchantName: m.name,
      industry: m.industry,
      category: m.category,
      amount,
      institutionId: pickWeighted(rand, INSTITUTION_MIX),
    });
  }
  txs.sort((a, b) => b.paidAt.localeCompare(a.paidAt));

  return {
    id: `demo-${String(idx + 1).padStart(2, "0")}`,
    label: `${type.type} ${n}`,
    userType: type.type,
    homeDong: home.name,
    ageGroup: type.ages[Math.floor(rand() * type.ages.length)],
    transactions: txs,
  };
}

export const DUMMY_USERS: DummyUser[] = (() => {
  const users: DummyUser[] = [];
  let idx = 0;
  for (const t of TYPE_PLAN) {
    for (let n = 1; n <= t.count; n++) users.push(genUser(idx++, t, n));
  }
  return users;
})();

export function dummyUserById(id: string | null | undefined) {
  return DUMMY_USERS.find((u) => u.id === id) ?? null;
}

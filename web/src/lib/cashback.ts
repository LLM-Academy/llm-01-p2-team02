/**
 * 시안의 계산을 옮긴 곳: 숫자 모으기, 대체 가맹점 찾기, 결제 거르기, 업종 분류, 파일 읽기, 챗봇 질문 나누기.
 * 화면 코드와 떨어져 있어 테스트하기 쉬워요.
 */
import { CAT, CO, U2C, UP, type CatKey, type Place, type Tx, type UpKey } from "@/data/mockup";
import { rateOn, ruleNow, ruleOfMonth, ruleOn, ymdOf } from "@/data/rules";

/* ---------- 글자 모양 ---------- */
export const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
export const won = (n: number) => fmt(n) + "원";
export const p1 = (a: number, b: number) => (b ? (Math.round((a / b) * 1000) / 10).toFixed(1) : "0.0");
const WD = "일월화수목금토";
export const wd = (y: number, m: number, d: number) => WD[new Date(y, m - 1, d).getDay()];
/** 걸어서 걸리는 시간(분). 직선거리를 1분에 80m로 나눈 어림값이에요(가정) */
export const walkMin = (m: number) => Math.max(1, Math.ceil(m / 80));
/** 예: "692m · 걸어서 약 9분". 2km가 넘으면 거리만 */
export const distLabel = (p: { d: number; approx?: boolean }) =>
  p.d < 0 ? "거리 정보 없음" : p.d < 30 && !p.approx ? "바로 옆" : `${p.approx ? "약 " : ""}${dist(p.d)}${p.d <= 2000 ? ` · 걸어서 약 ${walkMin(p.d)}분` : ""}`;
export const dist = (m: number) =>(m >= 1000 ? (m / 1000).toFixed(1).replace(/\.0$/, "") + "km" : m + "m");
export const man = (v: number) => (v / 10000).toFixed(1) + "만";
export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);

/* ---------- 캐시백 계산 ---------- */
/** 지금 이 가게에서 온통대전으로 내면 받는 요율(%) */
export const placeRate = (p: { good?: boolean }, utype: string) => rateOn(ruleNow(), utype, p.good);
export const cashback = (amount: number, rate: number) => Math.round((amount * rate) / 100);

/**
 * [예비 계산] 결제마다 받은(cbr)·놓친(cbm) 캐시백을 채워요.
 * 실제 값은 서버(cashback_by_payment)가 계산해서 appState 가 바꿔 끼워요(cashbackApi.ts).
 * 이 함수는 서버 값이 오기 전, 서버를 못 쓸 때, 사용자가 올린 파일 결제에만 쓰여요. 계산 방식은 서버·팀 데이터(hangyeol_transactions)와 같고,
 * 2026-12-14에 일반 시민 기준 7~12월 결제가 데이터 값과 한 건도 다르지 않은 것을 확인했어요.
 * - 받은 캐시백: 온통대전 결제를 시간 순서대로, 그날의 월 한도까지 그날 요율로
 * - 놓친 캐시백: 가맹점 결제를 모두 온통대전으로 냈을 때 받을 돈 - 받은 캐시백.
 *   이때 앞선 카드 결제가 한도를 먼저 채워 뒤의 온통대전 결제가 한도 밖으로 밀리면, 그만큼을 바로 앞 카드 결제에서 빼요
 */
export function applyCashback(txs: Tx[], utype: string): Tx[] {
  const at = (t: Tx) => ymdOf(t.y, t.m, t.d) + t.h;
  const months = new Map<string, Tx[]>();
  txs.forEach((t) => { const k = `${t.y}-${t.m}`; months.set(k, [...(months.get(k) ?? []), t]); });
  const out = new Map<string, { cbr: number; cbm: number }>();
  months.forEach((L) => {
    const cards: { cbr: number; cbm: number }[] = [];
    let on = 0, all = 0;
    [...L].sort((a, b) => at(a).localeCompare(at(b)) || a.a - b.a).forEach((t) => {
      const v = { cbr: 0, cbm: 0 };
      out.set(t.id, v);
      if (!t.mem) return;
      const rule = ruleOn(ymdOf(t.y, t.m, t.d)), rate = rateOn(rule, utype, t.good, !!t.app);
      const room = (used: number) => Math.max(0, Math.min(t.a, rule.monthlyLimit - used)), ifAll = room(all);
      all += ifAll;
      if (t.p !== "on") { v.cbm = cashback(ifAll, rate); cards.push(v); return; }
      const real = room(on);
      on += real;
      v.cbr = cashback(real, rate);
      let cut = v.cbr - cashback(ifAll, rate);
      for (let i = cards.length - 1; i >= 0 && cut > 0; i--) { const c = Math.min(cards[i].cbm, cut); cards[i].cbm -= c; cut -= c; }
    });
  });
  return txs.map((t) => ({ ...t, ...out.get(t.id) }));
}

/* ---------- 이번 달 숫자 ---------- */
export interface CatStat { k: CatKey; v: number; n: number; on: number; onN: number; miss: number }
export function stats(txs: Tx[], y = 2026, m = 12) {
  const tx = txs.filter((t) => t.y === y && t.m === m);
  const total = sum(tx, (t) => t.a);
  const on = sum(tx.filter((t) => t.p === "on"), (t) => t.a);
  /** 가맹점인데 다른 카드로 낸 결제 */
  const cand = tx.filter((t) => t.p !== "on" && t.mem);
  const got = sum(tx, (t) => t.cbr ?? 0), missed = sum(tx, (t) => t.cbm ?? 0);
  const limit = ruleOfMonth(y, m).monthlyLimit;
  const candSum = sum(cand, (t) => t.a);
  const cats: CatStat[] = [...CO, "none" as const]
    .map((k) => {
      const a = tx.filter((t) => t.c === k);
      const ons = a.filter((t) => t.p === "on");
      return { k, v: sum(a, (t) => t.a), n: a.length, on: sum(ons, (t) => t.a), onN: ons.length, miss: sum(a, (t) => t.cbm ?? 0) };
    })
    .filter((c) => c.v > 0)
    .sort((a, b) => b.v - a.v);
  return { tx, total, on, got, candSum, candN: cand.length, missed, pot: got + missed, cats, limit, left: Math.max(0, limit - on) };
}
export type Stats = ReturnType<typeof stats>;
/** 결제가 있는 달의 월 합계(오래된 달 → 최신 달, 최근 6개월). 모두 Supabase 결제에서 계산 */
export const monthsData = (txs: Tx[], pick: (s: Stats) => number = (s) => s.total) =>
  [...new Set(txs.filter((t) => t.y === 2026).map((t) => t.m))].sort((a, b) => a - b).slice(-6).map((m) => ({ m, v: pick(stats(txs, 2026, m)) }));

/** 그달에 한도를 다 쓰면 받을 수 있는 최대 캐시백. 예: 70만 원 × 착한가격업소 15% = 105,000원 */
export function maxCashback(y: number, m: number, utype: string) {
  const rule = ruleOfMonth(y, m), rate = rateOn(rule, utype, true);
  return { rate, won: cashback(rule.monthlyLimit, rate), limit: rule.monthlyLimit };
}

/* ---------- 자주 가는 가게 ---------- */
export interface Repeat { key: string; n: string; u: UpKey; c: CatKey; cnt: number; v: number; onN: number; mem: boolean; good: boolean; last: Tx }
/** 두 번 넘게 간 가게(배달 빼고), 많이 간 순서 */
export function repeats(txs: Tx[], max = 5): Repeat[] {
  const g = new Map<string, Tx[]>();
  txs.filter((t) => !t.app).forEach((t) => { const k = t.mid ? `m${t.mid}` : t.n; g.set(k, [...(g.get(k) ?? []), t]); });
  const day = (t: Tx) => t.y * 10000 + t.m * 100 + t.d;
  return [...g].filter(([, L]) => L.length >= 2).map(([key, L]) => {
    const last = [...L].sort((a, b) => Number(a.p === "on") - Number(b.p === "on") || day(b) - day(a))[0]; // 다른 카드로 낸 결제를 먼저(비교할 수 있게)
    return { key, n: last.n, u: last.u, c: last.c, cnt: L.length, v: sum(L, (t) => t.a), onN: L.filter((t) => t.p === "on").length, mem: !!last.mem, good: !!last.good, last };
  }).sort((a, b) => b.cnt - a.cnt || b.v - a.v).slice(0, max);
}

/* ---------- 남은 한도 계획 ---------- */
export interface PlanRow { u: UpKey; c: CatKey; v: number; n: number; base: number; best: number }
export interface LimitPlan { days: number; left: number; rows: PlanRow[]; use: number; spare: number; base: number; best: number; baseRate: number; bestRate: number }
/**
 * 남은 한도를 이번 달 말까지 어떻게 쓸지. 최근 30일에 쓴 만큼 남은 날에도 쓴다고 봐요(가정).
 * - 배달은 요율이 낮아서 빼고, 업종별로 많이 쓰는 4개와 '그 밖'으로 나눠요.
 * - 평소 쓰는 돈이 남은 한도보다 많으면 한도에 맞춰 줄이고, 적으면 남는 한도를 그대로 알려 줘요(억지로 더 쓰게 하지 않아요).
 */
export function limitPlan(txs: Tx[], today: string, left: number, utype: string): LimitPlan | null {
  const [y, m, d] = today.split("-").map(Number);
  if (!y || left <= 0) return null;
  const days = new Date(y, m, 0).getDate() - d + 1, end = Date.UTC(y, m - 1, d), from = end - 30 * 864e5;
  const L = txs.filter((t) => { const x = Date.UTC(t.y, t.m - 1, t.d); return x > from && x <= end && !t.app; });
  const by = new Map<UpKey, { v: number; n: number }>();
  L.forEach((t) => { const o = by.get(t.u) ?? { v: 0, n: 0 }; by.set(t.u, { v: o.v + t.a, n: o.n + 1 }); });
  const all = [...by].filter(([u]) => u !== "etc").sort((a, b) => b[1].v - a[1].v);
  const rest = [...all.slice(4).map(([, o]) => o), ...(by.has("etc") ? [by.get("etc")!] : [])];
  const pick: [UpKey, { v: number; n: number }][] = [...all.slice(0, 4), ...(rest.length ? [["etc", { v: sum(rest, (o) => o.v), n: sum(rest, (o) => o.n) }] as [UpKey, { v: number; n: number }]] : [])];
  const habit = (sum(pick, ([, o]) => o.v) / 30) * days;
  if (!habit) return null;
  const k = Math.min(1, left / habit), rule = ruleNow(), baseRate = rateOn(rule, utype), bestRate = rateOn(rule, utype, true);
  const rows = pick.map(([u, o]) => {
    const v = Math.floor(((o.v / 30) * days * k) / 500) * 500;
    return { u, c: U2C[u], v, n: Math.max(1, Math.round((o.n / 30) * days * k)), base: cashback(v, baseRate), best: cashback(v, bestRate) };
  }).filter((x) => x.v > 0);
  const use = sum(rows, (x) => x.v);
  return { days, left, rows, use, spare: left - use, base: sum(rows, (x) => x.base), best: sum(rows, (x) => x.best), baseRate, bestRate };
}

/* ---------- 대체 가맹점 ---------- */
/** 혜택 비교 화면에서 고른 업종·가게 */
export function cmpSel(tx: Tx, cmpU: UpKey | "" | undefined, selId: string, live?: Place[] | null) {
  const u = cmpU === undefined ? tx.u : cmpU;
  const L = live ?? []; // 대체 가맹점은 Supabase(fetchAlternatives)에서만 와요
  return { u: u || ("" as const), L, sel: L.find((a) => a.id === selId) || L[0] };
}
export const merIc = (m: Place) => (/전통시장/.test(m.n) ? "market" : (CAT[m.c] || CAT.none).ic);

/* ---------- 결제 거르기 ---------- */
export interface TmFilter { f: "all" | "on" | "card"; cat: CatKey | ""; u: UpKey | ""; q: string; /** 고른 달(예: 202611). 없으면 2026년 12월 */ ym?: number }
/** 결제가 있는 달(최신 달 먼저), 예: [202612, 202611] */
export const txMonths = (txs: Tx[]) => [...new Set(txs.map((t) => t.y * 100 + t.m))].sort((a, b) => b - a);
/** 12월 결제를 결제수단·분류·업종·검색어로 거르고 최신순으로. noU면 업종 조건은 빼요(업종 칩 숫자용) */
export function tmFilter(txs: Tx[], m: TmFilter, noU = false) {
  const q = m.q.trim();
  return txs
    .filter((t) => t.y * 100 + t.m === (m.ym ?? 202612) && (m.f === "all" || (m.f === "on" ? t.p === "on" : t.p !== "on")) &&
      (!m.cat || t.c === m.cat) && (noU || !m.u || t.u === m.u) && (!q || t.n.includes(q) || (!!t.app && `${t.app} 배달`.includes(q))))
    .sort((a, b) => b.d - a.d || (b.h || "").localeCompare(a.h || ""));
}
export function upCount(txs: Tx[], m: TmFilter) {
  const c: Partial<Record<UpKey, number>> = {};
  tmFilter(txs, m, true).forEach((t) => { c[t.u] = (c[t.u] || 0) + 1; });
  return c;
}

/* ---------- 업종 분류(가게 이름 낱말 규칙, AI 아님) ---------- */
const RULES: [CatKey, RegExp][] = [
  ["cafe", /카페|커피|로스터|coffee|cafe|베이커리|제과|디저트|빙수/i],
  ["food", /국밥|식당|분식|치킨|고기|김밥|반점|버거|피자|배달|레스토랑|국수|떡볶이|초밥|한식|중식|일식|족발|보쌈|찌개|도시락|푸드/i],
  ["culture", /서점|책방|영화|공연|문화|극장|전시|박물관|미술관|도서|음반|노래방|티켓/i],
  ["life", /약국|세탁|빨래|철물|편의점|택시|병원|의원|미용|헤어|주유|생활|잡화|다이소|통신|버스|교통/i],
  ["shop", /마트|쇼핑|옷|의류|몰|시장|백화점|아울렛|슈퍼|스토어/i],
];
const CATN: Record<string, CatKey> = { 음식: "food", 식비: "food", 카페: "cafe", 쇼핑: "shop", 문화: "culture", 생활: "life" };
const RULESU: [UpKey, RegExp][] = [
  ["cafe", /카페|커피|로스터|베이커리|제과|빵|디저트|빙수/], ["snack", /분식|김밥|떡볶이|순대|토스트/],
  ["restaurant", /국밥|식당|치킨|고기|반점|버거|피자|족발|냉면|횟집|레스토랑|배달/], ["mart", /마트|슈퍼|편의점|시장/],
  ["hospital", /약국|병원|의원|치과|한의원/], ["beauty", /미용|헤어|네일|세탁|빨래|목욕|화장품/],
  ["sports", /헬스|피트니스|요가|필라테스|볼링|수영/], ["leisure", /골프|노래|PC방|당구|클라이밍|레저|보드게임/],
  ["academy", /학원|교습|스터디/], ["home", /철물|인테리어|가구|주방|생활잡화|생활용품/],
  ["stay", /호텔|모텔|펜션|캠핑|게스트하우스|숙박/], ["culture", /서점|문고|도서|영화|공연|극장|문화/],
  ["baby", /육아|유아|키즈|산모|베이비/], ["fashion", /옷|의류|잡화|신발|안경|가방/],
  ["car", /자동차|카센터|정비|자전거|세차/], ["gas", /주유|충전소/], ["appliance", /통신|휴대폰|전자|가전/],
  ["realty", /부동산|공인중개/],
];
const C2U: Record<CatKey, UpKey> = { food: "restaurant", cafe: "cafe", culture: "culture", shop: "mart", life: "etc", none: "etc" };
/** 가게 이름 → 업종 19개 중 하나 */
export const classifyU = (n: string, c: CatKey): UpKey => RULESU.find(([, re]) => re.test(n))?.[0] ?? C2U[c] ?? "etc";
/** 가게 이름(+파일의 업종 칸) → 큰 분류 */
export const classify = (n: string, cc: string): CatKey => {
  const k = Object.keys(CATN).find((x) => cc && cc.includes(x));
  if (k) return CATN[k];
  return RULES.find(([, re]) => re.test(n))?.[0] ?? "none";
};

/* ---------- 결제 내역 파일 읽기 ---------- */
export interface UpRow { y: number; m: number; d: number; h: string; n: string; a: number; p: "on" | "card"; c: CatKey; dup: boolean }
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}
export function decode(buf: ArrayBuffer) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); }
  catch { try { return new TextDecoder("euc-kr").decode(buf); } catch { return new TextDecoder().decode(buf); } }
}
/** 표(첫 줄은 열 이름) → 등록할 결제 줄. 이미 있는 결제와 같으면 dup */
export function toItems(rows: unknown[][], existing: Tx[]): UpRow[] {
  if (!rows.length || rows.length < 2) throw new Error("파일에 읽을 내역이 없어요. 첫 줄은 열 이름, 둘째 줄부터 결제 내역이어야 해요.");
  const h = rows[0].map((x) => String(x).trim()), fi = (re: RegExp) => h.findIndex((x) => re.test(x));
  const iD = fi(/결제일|거래일|이용일|승인일|일자|날짜|date/i), iN = fi(/가맹점|상호|가게|사용처|이용처|merchant|store/i),
    iA = fi(/금액|amount/i), iP = fi(/결제수단|수단|카드|method/i), iC = fi(/업종|분류|카테고리|category/i);
  if (iN < 0 || iA < 0) throw new Error("가맹점명·금액 열을 찾지 못했어요. 첫 줄에 결제일, 가맹점명, 금액 열 이름이 있어야 해요.");
  const seen = new Set<string>();
  const out = rows.slice(1).map((r) => {
    const ds = String(r[iD] ?? "").trim(); let y = 2026, m = 12, d = 1;
    const a1 = ds.match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/), a2 = ds.match(/^(\d{1,2})[.\-/](\d{1,2})/);
    if (a1) { y = +a1[1]; m = +a1[2]; d = +a1[3]; } else if (a2) { m = +a2[1]; d = +a2[2]; }
    const hm = ds.match(/(\d{1,2}):(\d{2})/);
    const a = Math.abs(parseInt(String(r[iA] ?? "").replace(/[^\d-]/g, ""), 10) || 0);
    const n = String(r[iN] ?? "").trim(), p: "on" | "card" = /온통/.test(String(r[iP] ?? "")) ? "on" : "card";
    const key = [y, m, d, n, a].join("|");
    const dup = seen.has(key) || existing.some((t) => t.y === y && t.m === m && t.d === d && t.n === n && t.a === a);
    seen.add(key);
    return { y, m, d, h: hm ? hm[1].padStart(2, "0") + ":" + hm[2] : "", n, a, p, c: classify(n, String(r[iC] ?? "")), dup };
  }).filter((x) => x.n && x.a > 0 && x.m >= 1 && x.m <= 12);
  if (!out.length) throw new Error("금액이 있는 결제 내역을 찾지 못했어요.");
  return out;
}

/* ---------- AI 비서 서버가 답하지 못할 때만 쓰는 기본 안내 ---------- */
export type AnswerKind = "cafe" | "limit" | "near" | "analysis" | "rate" | "policy" | "charge" | "none";
export const route = (q: string): AnswerKind =>
  /한도|남았|최대/.test(q) ? "limit" : /꼭 써야|왜 써|놓친/.test(q) ? "analysis" : /충전/.test(q) ? "charge" : /지원금|정책|복지|청년/.test(q) ? "policy"
    : /추천|가맹점|가게|주변|근처|갈 만한|어디|곳/.test(q) ? "near" : /카페|커피/.test(q) ? "cafe"
      : /분석|소비|지출|리포트|요약/.test(q) ? "analysis" : /전통시장|시장|우대|캐시백률|몇 ?%|퍼센트/.test(q) ? "rate" : "none";
export const UP_KEYS = UP.map(([k]) => k);

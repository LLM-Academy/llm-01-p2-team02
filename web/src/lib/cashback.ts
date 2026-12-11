/**
 * 시안의 계산을 옮긴 곳: 숫자 모으기, 대체 가맹점 찾기, 결제 거르기, 업종 분류, 파일 읽기, 챗봇 질문 나누기.
 * 화면 코드와 떨어져 있어 테스트하기 쉬워요.
 */
import { CAT, CO, LIMIT, MONTHS, PL, RATE, UP, type CatKey, type Place, type Tx, type UpKey } from "@/data/mockup";

/* ---------- 글자 모양 ---------- */
export const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
export const won = (n: number) => fmt(n) + "원";
export const p1 = (a: number, b: number) => (b ? (Math.round((a / b) * 1000) / 10).toFixed(1) : "0.0");
const WD = "일월화수목금토";
export const wd = (y: number, m: number, d: number) => WD[new Date(y, m - 1, d).getDay()];
export const distLabel = (p: { d: number; approx?: boolean }) => (p.d < 0 ? "거리 정보 없음" : (p.approx ? "약 " : "") + dist(p.d));
export const dist = (m: number) =>(m >= 1000 ? (m / 1000).toFixed(1).replace(/\.0$/, "") + "km" : m + "m");
export const man = (v: number) => (v / 10000).toFixed(1) + "만";
export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);

/* ---------- 이번 달 숫자 ---------- */
export interface CatStat { k: CatKey; v: number; n: number; on: number; onN: number; miss: number }
export function stats(txs: Tx[], y = 2026, m = 12) {
  const tx = txs.filter((t) => t.y === y && t.m === m);
  const total = sum(tx, (t) => t.a);
  const on = sum(tx.filter((t) => t.p === "on"), (t) => t.a);
  const cand = tx.filter((t) => t.p !== "on" && t.mc);
  const candSum = sum(cand, (t) => t.a);
  const cats: CatStat[] = [...CO, "none" as const]
    .map((k) => {
      const a = tx.filter((t) => t.c === k);
      const ons = a.filter((t) => t.p === "on");
      return { k, v: sum(a, (t) => t.a), n: a.length, on: sum(ons, (t) => t.a), onN: ons.length, miss: sum(a.filter((t) => t.p !== "on" && t.mc), (t) => t.cbm ?? Math.round(t.a * RATE)) };
    })
    .filter((c) => c.v > 0)
    .sort((a, b) => b.v - a.v);
  return { tx, total, on, got: sum(tx.filter((t) => t.p === "on"), (t) => t.cbr ?? Math.round(t.a * RATE)), candSum, candN: cand.length, missed: sum(cand, (t) => t.cbm ?? Math.round(t.a * RATE)), cats, limit: LIMIT, left: LIMIT - on };
}
export type Stats = ReturnType<typeof stats>;
/** 7~12월. 결제 내역에 그 달 결제가 있으면 실제 합계, 없으면 시연용 값 */
export const monthsData = (txs: Tx[]) => [...MONTHS.map((x) => { const v = stats(txs, 2026, x.m).total; return v ? { m: x.m, v } : x; }), { m: 12, v: stats(txs).total }];

/* ---------- 대체 가맹점 ---------- */
/** 정렬 규칙은 백엔드 recommend_alternatives와 같아요: 프랜차이즈는 뒤로 → 가까운 순 → 착한가격업소 먼저 */
export const altOrder = (a: Place, b: Place) =>
  Number(!!a.fr) - Number(!!b.fr) || (a.d < 0 ? 1e9 : a.d) - (b.d < 0 ? 1e9 : b.d) || Number(!!b.good) - Number(!!a.good);
/** 결제한 가게를 뺀, 같은 업종(u)의 가맹점(시연용). u가 ""이면 전체에서 10곳 */
export function altsFor(tx: Tx, u?: UpKey | ""): Place[] {
  const k = u === undefined ? tx.u : u;
  const L = PL.filter((m) => m.n !== tx.n && (!k || m.u === k)).sort(altOrder);
  return k ? L : L.slice(0, 10);
}
/** 혜택 비교 화면에서 고른 업종·가게 */
export function cmpSel(tx: Tx, cmpU: UpKey | "" | undefined, selId: string, live?: Place[] | null) {
  const u = cmpU === undefined ? tx.u : cmpU;
  const L = live ?? altsFor(tx, u);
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
      (!m.cat || t.c === m.cat) && (noU || !m.u || t.u === m.u) && (!q || t.n.includes(q)))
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

/* ---------- AI 비서(시연용 규칙 응답) ---------- */
export type AnswerKind = "cafe" | "limit" | "near" | "analysis" | "rate" | "policy" | "none";
export const route = (q: string): AnswerKind =>
  /한도|남았/.test(q) ? "limit" : /지원금|정책|복지|청년/.test(q) ? "policy"
    : /추천|가맹점|가게|주변|근처|갈 만한|어디|곳/.test(q) ? "near" : /카페|커피/.test(q) ? "cafe"
      : /분석|소비|지출|리포트|요약/.test(q) ? "analysis" : /전통시장|시장|우대|캐시백률|몇 ?%|퍼센트/.test(q) ? "rate" : "none";
export const UP_KEYS = UP.map(([k]) => k);

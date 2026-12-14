"use client";

/**
 * 앱 전체가 같이 쓰는 상태(시안의 S). 이 기기 메모리에만 있어서 새로 고치면 처음 상태로 돌아가요.
 * 결제 내역·규칙은 Supabase에서, AI 비서 대화는 서버(7일 보관)에서 다시 불러와요.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchDemoTx } from "@/lib/demoData";
import { hasSupabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { type CatKey, type Tx, type UpKey } from "@/data/mockup";
import { applyCashback, classifyU, route as routeQ, type AnswerKind, type TmFilter, type UpRow } from "@/lib/cashback";
import { fetchServerCashback } from "@/lib/cashbackApi";
import { askAssistant, fetchPast, type AiReply, type AskResult, type PastQa } from "@/lib/assistantApi";

/** 답: ai 가 있으면 AI 비서 서버의 답, 없으면 실패한 이유(err)와 앱 안 기본 안내(k) */
export type ChatMsg = { r: "u"; t: string } | { r: "a"; k: AnswerKind; q?: string; ai?: AiReply; err?: string };
export interface UpState { stage: "idle" | "parsing" | "review" | "done" | "error"; rows: UpRow[]; file: string; err: string; added: number; dup: number; prog: number; months: string }
export interface AppState {
  tx: Tx[]; /** 오늘(한국 시간 YYYY-MM-DD). 불러오기 전에는 빈 글자 */ today: string; /** 결제를 불러오는 중 */ loading?: boolean; saved: string[]; region: string; utype: string;
  an: { tab: "month" | "cat" | "on"; m: number; onv: "cat" | "month" };
  cmp: { u?: UpKey | ""; sel: string };
  chat: ChatMsg[]; typing: boolean; /** 지난 7일 대화(최신순) */ past: PastQa[];
  tm: TmFilter & { tab: "list" | "up"; search: boolean };
  up: UpState;
  nt: { f: "all" | "benefit" | "limit" | "rec" | "report"; read: Record<string, boolean> };
  ns: { missed: boolean; limit: boolean; rec: boolean; report: boolean; night: boolean };
  links: { on: boolean; card: boolean; bank: boolean };
}
export const freshUp = (): UpState => ({ stage: "idle", rows: [], file: "", err: "", added: 0, dup: 0, prog: 0, months: "" });
export const fresh = (): AppState => ({
  tx: [], today: "", saved: [], region: "유성구", utype: "일반 사용자",
  an: { tab: "month", m: 12, onv: "cat" }, cmp: { sel: "" },
  chat: [], typing: false, past: [],
  tm: { tab: "list", f: "all", cat: "", u: "", q: "", search: false }, up: freshUp(),
  nt: { f: "all", read: { n3: true, n4: true } },
  ns: { missed: true, limit: true, rec: true, report: true, night: false },
  links: { on: true, card: false, bank: false },
});

/** 올린 파일의 결제를 결제 내역에 더해요. skip이면 중복은 빼요 */
export function registerRows(d: AppState, skip: boolean) {
  const L = d.up.rows.filter((r) => !(skip && r.dup));
  const ms: Record<number, number> = {};
  L.forEach((r, i) => {
    ms[r.m] = (ms[r.m] || 0) + 1;
    d.tx.push({ id: "u" + Date.now().toString(36) + i, y: r.y, m: r.m, d: r.d, h: r.h, n: r.n, c: r.c === "none" ? "life" : r.c,
      u: classifyU(r.n, r.c), a: r.a, p: r.p, mc: false, mem: r.p === "on", x: "가맹점 정보 확인 전" });
  });
  d.tx = applyCashback(d.tx, d.utype);
  d.up = { ...d.up, stage: "done", added: L.length, dup: skip ? d.up.rows.filter((r) => r.dup).length : 0,
    months: Object.keys(ms).map((m) => `${m}월 ${ms[+m]}건`).join(" · ") + (ms[12] ? " · 12월 내역은 목록에 바로 보여요" : " · 12월이 아닌 내역은 그 달에 저장돼요") };
}

export type SheetKey =
  | "region" | "utype" | "missed" | "cat" | "month" | "merchant" | "saved" | "rules" | "nset" | "tmcat" | "upcat"
  | "dup" | "txon" | "txna" | "why" | "history" | "link" | "security" | "guide" | "cs" | "profile" | "share";
export interface Toast { msg: string; naver?: { name: string; route: boolean } }

interface Ctx {
  S: AppState;
  /** 상태 고치기: 복사본을 받아 바꾸면 화면이 다시 그려져요 */
  set: (fn: (d: AppState) => void) => void;
  sheet: { k: SheetKey; b?: string } | null;
  openSheet: (k: SheetKey, b?: string) => void;
  closeSheet: () => void;
  toast: Toast | null;
  showToast: (msg: string) => void;
  naver: (name: string, route: boolean) => void;
  ask: (q: string) => void;
  go: (path: string) => void;
  back: () => void;
}
const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [S, setS] = useState<AppState>(() => ({ ...fresh(), loading: hasSupabase }));
  /** 처음 열 때 결제 내역·규칙과 지난 대화를 불러와요 */
  useEffect(() => {
    let off = false;
    fetchDemoTx().then((r) => { if (!off) setS((s) => (r ? { ...s, tx: applyCashback(r.tx, s.utype), today: r.today, an: { ...s.an, m: Number(r.today.slice(5, 7)) }, loading: false } : { ...s, loading: false })); });
    fetchPast().then((past) => { if (!off) setS((s) => ({ ...s, past })); });
    return () => { off = true; };
  }, []);
  /**
   * 받은·놓친 캐시백은 서버 계산(cashback_by_payment)으로 바꿔 끼워요. 결제를 불러온 뒤, 사용자 유형을 바꿀 때마다.
   * 서버 값이 오기 전이나 못 받으면 앱 안 계산(applyCashback) 값을 그대로 보여 줘요.
   */
  const loaded = S.today !== "" && S.tx.length > 0;
  useEffect(() => {
    if (!loaded) return;
    let off = false;
    const utype = S.utype;
    fetchServerCashback(utype).then((cb) => {
      if (off || !cb) return;
      setS((s) => (s.utype !== utype ? s : { ...s, tx: s.tx.map((t) => (cb.has(t.id) ? { ...t, ...cb.get(t.id)! } : t)) }));
    });
    return () => { off = true; };
  }, [loaded, S.utype]);
  const [sheet, setSheet] = useState<Ctx["sheet"]>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const tRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const typingRef = useRef(false);
  const sRef = useRef(S);
  useEffect(() => { sRef.current = S; }, [S]);

  const set = useCallback((fn: (d: AppState) => void) => setS((s) => { const d = structuredClone(s); fn(d); return d; }), []);
  const pop = useCallback((t: Toast, ms: number) => { setToast(t); clearTimeout(tRef.current); tRef.current = setTimeout(() => setToast(null), ms); }, []);
  const showToast = useCallback((msg: string) => pop({ msg }, 2300), [pop]);
  const naver = useCallback((name: string, r: boolean) => { pop({ msg: "", naver: { name, route: r } }, 2800); }, [pop]);
  const go = useCallback((p: string) => { setSheet(null); router.push(p); }, [router]);
  const back = useCallback(() => { setSheet(null); if (window.history.length > 1) router.back(); else router.push("/"); }, [router]);
  const ask = useCallback((raw: string) => {
    const q = String(raw || "").trim();
    if (!q) return;
    if (typingRef.current) return showToast("앞 질문의 답을 만들고 있어요. 잠시만 기다려 주세요");
    typingRef.current = true;
    setS((s) => ({ ...s, chat: [...s.chat, { r: "u", t: q }], typing: true }));
    setSheet(null);
    if (window.location.pathname !== "/assistant") router.push("/assistant");
    const done = (res: AskResult) => {
      typingRef.current = false;
      setS((s) => ({
        ...s, typing: false, chat: [...s.chat, { r: "a", k: routeQ(q), q, ...res }],
        past: "ai" in res ? [{ id: `n${Date.now()}`, q, a: res.ai.answer, at: new Date().toISOString() }, ...s.past] : s.past,
      }));
    };
    // AI 비서 서버에 묻고, 안 되면 이유와 함께 앱 안 기본 안내로
    askAssistant(q, { utype: sRef.current.utype, region: sRef.current.region })
      .then(done, () => done({ err: "AI 비서에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." }));
  }, [router, showToast]);

  const value = useMemo<Ctx>(() => ({
    S, set, sheet, openSheet: (k, b) => setSheet({ k, b }), closeSheet: () => setSheet(null),
    toast, showToast, naver, ask, go, back,
  }), [S, set, sheet, toast, showToast, naver, ask, go, back]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp은 AppProvider 안에서만 써요");
  return c;
}
export type { CatKey };

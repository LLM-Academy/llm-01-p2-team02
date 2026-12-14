"use client";

/**
 * 앱 전체가 같이 쓰는 상태(시안의 S). 서버 없이 이 기기 메모리에만 있어요.
 * 새로 고치면 처음 상태로 돌아가요(시연용).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchDemoTx } from "@/lib/demoData";
import { hasSupabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { type CatKey, type Tx, type UpKey } from "@/data/mockup";
import { classifyU, route as routeQ, type AnswerKind, type TmFilter, type UpRow } from "@/lib/cashback";
import { askAssistant, type AiReply } from "@/lib/assistantApi";

/** 답: ai 가 있으면 AI 비서 서버의 답, 없으면 앱 안 규칙 답(k) */
export type ChatMsg = { r: "u"; t: string } | { r: "a"; k: AnswerKind; q?: string; ai?: AiReply };
export interface UpState { stage: "idle" | "parsing" | "review" | "done" | "error"; rows: UpRow[]; file: string; err: string; added: number; dup: number; prog: number; months: string }
export interface AppState {
  tx: Tx[]; demo?: "supabase"; /** 더미를 불러오는 중 */ loading?: boolean; saved: string[]; region: string; utype: string;
  an: { tab: "month" | "cat" | "on"; m: number; onv: "cat" | "month" };
  cmp: { u?: UpKey | ""; sel: string };
  chat: ChatMsg[]; typing: boolean;
  tm: TmFilter & { tab: "list" | "up"; search: boolean };
  up: UpState;
  nt: { f: "all" | "benefit" | "limit" | "rec" | "report"; read: Record<string, boolean> };
  ns: { missed: boolean; limit: boolean; rec: boolean; report: boolean; night: boolean };
  sec: { lock: boolean; bio: boolean };
  links: { on: boolean; card: boolean; bank: boolean };
}
export const freshUp = (): UpState => ({ stage: "idle", rows: [], file: "", err: "", added: 0, dup: 0, prog: 0, months: "" });
export const fresh = (): AppState => ({
  tx: [], saved: [], region: "유성구", utype: "일반 사용자",
  an: { tab: "month", m: 12, onv: "cat" }, cmp: { sel: "" },
  chat: [{ r: "u", t: "이번 달 카페에서 놓친 캐시백이 얼마야?" }, { r: "a", k: "cafe" }], typing: false,
  tm: { tab: "list", f: "all", cat: "", u: "", q: "", search: false }, up: freshUp(),
  nt: { f: "all", read: { n3: true, n4: true } },
  ns: { missed: true, limit: true, rec: true, report: true, night: false }, sec: { lock: true, bio: false },
  links: { on: true, card: false, bank: false },
});

/** 올린 파일의 결제를 결제 내역에 더해요. skip이면 중복은 빼요 */
export function registerRows(d: AppState, skip: boolean) {
  const L = d.up.rows.filter((r) => !(skip && r.dup));
  const ms: Record<number, number> = {};
  L.forEach((r, i) => {
    ms[r.m] = (ms[r.m] || 0) + 1;
    d.tx.push({ id: "u" + Date.now().toString(36) + i, y: r.y, m: r.m, d: r.d, h: r.h, n: r.n, c: r.c === "none" ? "life" : r.c,
      u: classifyU(r.n, r.c), a: r.a, p: r.p, mc: false, x: "가맹점 정보 확인 전" });
  });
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
  /** Supabase 더미 결제(hangyeol_transactions)가 있으면 시연용 18건 대신 써요 */
  useEffect(() => {
    let off = false;
    fetchDemoTx().then((L) => { if (!off) setS((s) => (L ? { ...s, tx: L, demo: "supabase", loading: false } : { ...s, loading: false })); });
    return () => { off = true; };
  }, []);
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
    if (!q || typingRef.current) return;
    typingRef.current = true;
    setS((s) => ({ ...s, chat: [...s.chat, { r: "u", t: q }], typing: true }));
    setSheet(null);
    if (window.location.pathname !== "/assistant") router.push("/assistant");
    const done = (ai: AiReply | null) => {
      typingRef.current = false;
      setS((s) => ({ ...s, typing: false, chat: [...s.chat, { r: "a", k: routeQ(q), q, ...(ai ? { ai } : {}) }] }));
    };
    // AI 비서 서버에 묻고, 안 되면(설정 없음·오류) 앱 안 규칙 답으로
    if (hasSupabase) {
      askAssistant(q, { utype: sRef.current.utype, region: sRef.current.region }).then(done, () => done(null));
    } else {
      setTimeout(() => done(null), 700);
    }
  }, [router]);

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

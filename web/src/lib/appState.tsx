"use client";

/**
 * 앱 전체가 같이 쓰는 상태(시안의 S). 이 기기 메모리에만 있어서 새로 고치면 처음 상태로 돌아가요.
 * 결제 내역·규칙은 Supabase에서, AI 비서 대화는 서버(7일 보관)에서 다시 불러와요.
 * 저장한 가맹점만 이 기기(브라우저)에 남겨서 새로 고쳐도 그대로예요.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchDemoTx } from "@/lib/demoData";
import { hasSupabase, isLimited } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { type CatKey, type Place, type Tx, type UpKey } from "@/data/mockup";
import { LIVE } from "@/lib/merchantsApi";
import { applyCashback, route as routeQ, type AnswerKind, type TmFilter } from "@/lib/cashback";
import { fetchServerCashback } from "@/lib/cashbackApi";
import { askAssistant, fetchPast, newConvId, rememberReply, type AiReply, type AskResult, type PastConv } from "@/lib/assistantApi";

/** 답: ai 가 있으면 AI 비서 서버의 답, 없으면 실패한 이유(err)와 앱 안 기본 안내(k) */
export type ChatMsg = { r: "u"; t: string } | { r: "a"; k: AnswerKind; q?: string; ai?: AiReply; err?: string };
export interface AppState {
  tx: Tx[]; /** 오늘(한국 시간 YYYY-MM-DD). 불러오기 전에는 빈 글자 */ today: string; /** 결제를 불러오는 중 */ loading?: boolean; /** 결제를 못 불러온 이유(있으면 다시 시도 안내) */ loadErr?: string; saved: string[]; region: string; utype: string;
  an: { tab: "month" | "cat" | "on"; m: number; onv: "cat" | "month" };
  cmp: { u?: UpKey | ""; sel: string };
  chat: ChatMsg[]; typing: boolean; /** 지금 채팅창 번호(첫 질문 때 만들어요. 빈 글자면 아직 없음) */ conv: string; /** 지난 7일 채팅창(최신순) */ past: PastConv[];
  tm: TmFilter & { search: boolean };
  nt: { f: "all" | "benefit" | "limit" | "rec" | "report"; read: Record<string, boolean> };
  ns: { missed: boolean; limit: boolean; rec: boolean; report: boolean; night: boolean };
  links: { on: boolean; card: boolean; bank: boolean };
}
export const fresh = (): AppState => ({
  tx: [], today: "", saved: [], region: "유성구", utype: "일반 사용자",
  an: { tab: "month", m: 12, onv: "cat" }, cmp: { sel: "" },
  chat: [], typing: false, conv: "", past: [],
  tm: { f: "all", cat: "", u: "", q: "", search: false },
  nt: { f: "all", read: { n3: true, n4: true } },
  ns: { missed: true, limit: true, rec: true, report: true, night: false },
  links: { on: true, card: false, bank: false },
});

export type SheetKey =
  | "region" | "utype" | "missed" | "cat" | "month" | "merchant" | "saved" | "rules" | "nset" | "tmcat"
  | "txon" | "txna" | "why" | "history" | "link" | "security" | "guide" | "cs" | "profile" | "share" | "install";
export interface Toast { msg: string; naver?: { name: string; route: boolean } }

interface Ctx {
  S: AppState;
  /** 상태 고치기: 복사본을 받아 바꾸면 화면이 다시 그려져요 */
  set: (fn: (d: AppState) => void) => void;
  sheet: { k: SheetKey; b?: string } | null;
  openSheet: (k: SheetKey, b?: string) => void;
  closeSheet: () => void;
  /** 결제 내역·규칙·지난 대화를 (다시) 불러와요 */
  reload: () => void;
  toast: Toast | null;
  showToast: (msg: string) => void;
  naver: (name: string, route: boolean) => void;
  ask: (q: string) => void;
  go: (path: string) => void;
  back: () => void;
}
const AppCtx = createContext<Ctx | null>(null);
/** 저장한 가맹점을 이 기기에 남기는 이름 */
const SAVED_KEY = "chaenggyeosyu-saved-v1";

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [S, setS] = useState<AppState>(() => ({ ...fresh(), loading: hasSupabase }));
  const load = useCallback((alive: () => boolean) => {
    fetchDemoTx().catch(() => null).then((r) => {
      if (!alive()) return;
      setS((s) => (r ? { ...s, tx: applyCashback(r.tx, s.utype), today: r.today, an: { ...s.an, m: Number(r.today.slice(5, 7)) }, loading: false, loadErr: undefined }
        : { ...s, loading: false, loadErr: !hasSupabase ? undefined : isLimited() ? "같은 와이파이에서 한꺼번에 많이 열었어요. 휴대폰 데이터로 바꾸거나 잠시 뒤에 다시 눌러 주세요" : "인터넷 연결을 확인하고 다시 눌러 주세요" }));
    });
    fetchPast().then((past) => { if (alive()) setS((s) => ({ ...s, past })); }, () => {});
  }, []);
  /** 처음 열 때 한 번 불러와요 */
  useEffect(() => { let off = false; load(() => !off); return () => { off = true; }; }, [load]);
  const reload = useCallback(() => { setS((s) => ({ ...s, loading: true, loadErr: undefined })); load(() => true); }, [load]);
  /**
   * 저장한 가맹점: 가게 정보(Supabase에서 받은 그대로)를 이 기기에 남겨 두고, 처음 열 때 다시 읽어요.
   * 가게 정보도 같이 남겨야 새로 고친 뒤 추천 목록을 다시 안 불러도 저장한 가맹점 목록에 보여요.
   */
  useEffect(() => {
    try {
      const L = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]") as Place[];
      if (!Array.isArray(L)) return;
      const ok = L.filter((p) => p && typeof p.id === "string" && typeof p.n === "string");
      ok.forEach((p) => { if (!LIVE.has(p.id)) LIVE.set(p.id, p); });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (ok.length) setS((s) => ({ ...s, saved: [...new Set([...s.saved, ...ok.map((p) => p.id)])] }));
    } catch { /* 못 읽으면 빈 목록으로 시작해요 */ }
  }, []);
  const savedReady = useRef(false);
  useEffect(() => {
    if (!savedReady.current) { savedReady.current = true; return; } // 처음 한 번은 읽기 전이라 쓰지 않아요
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(S.saved.map((id) => LIVE.get(id)).filter(Boolean))); } catch { /* 못 남겨도 지금 화면에는 그대로예요 */ }
  }, [S.saved]);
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
    const conv = sRef.current.conv || newConvId();
    if (!sRef.current.conv) setS((s) => ({ ...s, conv }));
    const done = (res: AskResult) => {
      typingRef.current = false;
      setS((s) => {
        // 이전 대화: 지금 채팅창 칸에 질문·답을 더하고 맨 위로
        let past = s.past;
        if ("ai" in res) {
          rememberReply(conv, q, res.ai); // 기록 탭에서 다시 열어도 지도가 보이게
          const now = new Date().toISOString(), qa = { q, a: res.ai.answer };
          const cur = past.find((c) => c.id === conv);
          past = [cur ? { ...cur, end: now, msgs: [...cur.msgs, qa] } : { id: conv, start: now, end: now, msgs: [qa] }, ...past.filter((c) => c.id !== conv)];
        }
        return { ...s, typing: false, chat: [...s.chat, { r: "a", k: routeQ(q), q, ...res }], past };
      });
    };
    // AI 비서 서버에 묻고, 안 되면 이유와 함께 앱 안 기본 안내로
    const course = [...sRef.current.chat].reverse().flatMap((m) => (m.r === "a" && m.ai?.course ? [m.ai.course] : []))[0];
    askAssistant(q, { utype: sRef.current.utype, region: sRef.current.region, conv, course })
      .then(done, () => done({ err: "AI 비서에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." }));
  }, [router, showToast]);

  const value = useMemo<Ctx>(() => ({
    S, set, sheet, openSheet: (k, b) => setSheet({ k, b }), closeSheet: () => setSheet(null), reload,
    toast, showToast, naver, ask, go, back,
  }), [S, set, sheet, reload, toast, showToast, naver, ask, go, back]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp은 AppProvider 안에서만 써요");
  return c;
}
export type { CatKey };

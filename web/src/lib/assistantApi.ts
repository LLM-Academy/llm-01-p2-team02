"use client";

/**
 * AI 비서 서버(Supabase Edge Function `assistant`) 연결.
 * - 답·숫자·가맹점은 서버의 Claude 가 DB 도구(소비 분석 spending_analysis, 대체 가맹점, 캐시백 규칙)로 만들어요.
 * - 서버는 내 실제 결제 내역이 없으면 원본 더미 데이터(hangyeol_transactions)를 그대로 분석해요. 복사하지 않아요.
 * - 위치는 서버에 저장하지 않아요. 위치 권한을 이미 허용했을 때만 보내요(가까운 곳을 물을 때만 새로 물어요).
 * - 실패하면 이유(err)를 돌려줘요 → 화면은 이유와 함께 앱 안 기본 안내를 보여 줘요.
 */
import { U2C, UPN, type Place, type UpKey } from "@/data/mockup";
import { LIVE } from "@/lib/merchantsApi";
import { getSupabase } from "@/lib/supabase";

/** 서버가 돌려주는 가게 카드 */
export interface PlaceCard {
  id: number; name: string; category_key: string | null; category_label: string | null; sub_type: string | null;
  address: string | null; gu: string | null; dong: string | null; distance_m: number | null;
  is_location_approx: boolean; is_good_price: boolean; is_franchise: boolean; cashback_rate_percent: number;
  map_url: string; lat?: number | null; lng?: number | null;
}
export interface Evidence { tool: string; summary: string }
/** 코스(데이트·나들이): 지도에 출발점과 장소를 순서대로 잇고, 장소마다 예상 캐시백을 보여 줘요 */
export interface CourseStop { order: number; slot: string; placeId: string; distance: number; amount: number; rate: number; cashback: number }
export interface Course { start: { name: string; lat: number; lng: number }; stops: CourseStop[]; totalAmount: number; totalCashback: number; remaining: number | null }
interface CourseCard {
  start: { name: string; lat: number; lng: number };
  stops: { order: number; slot: string; place_id: number; distance_from_prev_m: number; est_amount_krw: number; cashback_rate_percent: number; est_cashback_krw: number }[];
  total_amount_krw: number; total_cashback_krw: number; remaining_limit_krw: number | null;
}
function toCourse(c: CourseCard | null | undefined): Course | undefined {
  if (!c?.stops?.length) return undefined;
  return {
    start: c.start,
    stops: c.stops.map((s) => ({ order: s.order, slot: s.slot, placeId: `s${s.place_id}`, distance: s.distance_from_prev_m, amount: s.est_amount_krw, rate: s.cashback_rate_percent, cashback: s.est_cashback_krw })),
    totalAmount: c.total_amount_krw, totalCashback: c.total_cashback_krw, remaining: c.remaining_limit_krw,
  };
}
/** noLoc: 가까운 곳을 물었는데 위치를 못 얻은 답 */
export interface AiReply { answer: string; places: Place[]; course?: Course; evidence: Evidence[]; noLoc?: boolean; /** 이 답에 이어서 물어볼 만한 질문 */ next?: string[] }
export type AskResult = { ai: AiReply } | { err: string };
/** 지난 대화 한 묶음(서버에 7일 동안 보관) */

const GU = ["동구", "중구", "서구", "유성구", "대덕구"];
/** 앱의 사용자 유형 → 서버의 사용자 유형 */
const USER_TYPE: Record<string, string> = { "일반 사용자": "일반 시민", 복지대상자: "복지대상자", 청년: "청년" };

/** 가게 카드를 앱의 가게(Place)로 바꾸고, 가게 시트가 찾을 수 있게 LIVE 에 기억해요 */
function toPlace(c: PlaceCard): Place {
  const u = (c.category_key ?? "etc") as UpKey;
  const p: Place = {
    id: `s${c.id}`, n: c.name, u, c: U2C[u] ?? "none", t: c.category_label ?? UPN[u] ?? "기타",
    d: c.distance_m ?? -1,
    why: `${c.category_label ?? "기타"} 업종 온통대전 가맹점${c.dong ? ` · ${c.dong}` : ""}`,
    hrs: "가게에 확인", sub: c.sub_type ?? undefined, approx: c.is_location_approx, fr: c.is_franchise,
    good: c.is_good_price, addr: c.address ?? undefined, live: true,
    lat: c.lat ?? undefined, lng: c.lng ?? undefined, dong: c.dong ?? undefined,
  };
  LIVE.set(p.id, p);
  return p;
}

const NEAR = /주변|근처|가까운|가까이|여기서|내 위치/;
/** 평소에는 권한을 새로 묻지 않고, 가까운 곳을 물었을 때(near)만 위치 권한을 물어요 */
async function findLocation(near: boolean): Promise<{ lat: number; lng: number } | null> {
  if (typeof window === "undefined") return null;
  try {
    const perm = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (perm?.state !== "granted" && !(near && perm?.state !== "denied")) return null;
    return await new Promise((ok) =>
      navigator.geolocation.getCurrentPosition(
        (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => ok(null),
        { timeout: near ? 10_000 : 3000, maximumAge: 60_000 },
      ));
  } catch {
    return null;
  }
}


const TIMEOUT_MS = 60_000;
const BUSY = "AI 비서가 잠시 응답하지 않아요. 조금 뒤에 다시 물어봐 주세요.";

/** 서버가 보낸 이유(예: 하루 질문 수를 다 썼어요)를 꺼내요 */
async function reasonOf(error: unknown): Promise<string> {
  const res = (error as { context?: unknown })?.context;
  if (res instanceof Response) {
    const body = await res.clone().json().catch(() => null) as { error?: unknown } | null;
    if (typeof body?.error === "string" && body.error) return body.error;
  }
  return BUSY;
}

/** 이전 대화 한 칸 = 채팅창 하나. 질문·답을 차례로 담고, 시작·마지막 시각으로 구분해요 */
export interface PastConv { id: string; start: string; end: string; msgs: { q: string; a: string }[]; legacy?: boolean }
/** 채팅창 번호(서버가 같은 채팅창의 대화만 기억해요) */
export const newConvId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));
const GAP_MS = 30 * 60 * 1000; // 채팅창 번호가 없는 예전 기록은 30분 안에 이어진 질문끼리 한 채팅창으로

/** 지난 7일 대화를 채팅창별로 묶어 최신 채팅창부터 가져와요 */
export async function fetchPast(): Promise<PastConv[]> {
  const sb = await getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("chat_messages").select("id,role,content,created_at,conversation_id").order("id", { ascending: false }).limit(200);
  if (error) { console.warn("[assistant] 지난 대화 불러오기 실패:", error.message); return []; }
  const L = [...(data ?? [])].reverse();
  const byId = new Map<string, PastConv>();
  let legacy: PastConv | null = null;
  L.forEach((r, i) => {
    const n = L[i + 1];
    if (r.role !== "user" || n?.role !== "assistant") return; // 질문과 답은 한 번에 저장돼서 차례로 짝지어요
    const at = r.created_at as string, qa = { q: r.content as string, a: n.content as string };
    const cid = r.conversation_id as string | null;
    if (cid) {
      const c = byId.get(cid) ?? { id: cid, start: at, end: at, msgs: [] };
      c.msgs.push(qa); c.end = at; byId.set(cid, c);
      return;
    }
    if (!legacy || Date.parse(at) - Date.parse(legacy.end) > GAP_MS) {
      legacy = { id: `old-${r.id}`, start: at, end: at, msgs: [], legacy: true };
      byId.set(legacy.id, legacy);
    }
    legacy.msgs.push(qa); legacy.end = at;
  });
  return [...byId.values()].sort((a, b) => Date.parse(b.end) - Date.parse(a.end));
}

/**
 * 받은 답 전체(가게·코스 포함)를 이 기기에 7일 동안 남겨 둬요.
 * 서버는 대화를 글로만 저장해서, 기록 탭에서 지난 대화를 열면 지도가 비어 있었어요. 그때 여기서 꺼내 써요.
 */
const REPLY_KEY = "chaenggyeosyu.aiReplies";
const REPLY_MAX = 60;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
type CachedReply = { c: string; q: string; ai: AiReply; at: number };
function readReplies(): CachedReply[] {
  try {
    const L = JSON.parse(localStorage.getItem(REPLY_KEY) || "[]") as CachedReply[];
    return Array.isArray(L) ? L.filter((x) => x && Date.now() - x.at < WEEK_MS) : [];
  } catch { return []; }
}
export function rememberReply(conv: string, q: string, ai: AiReply): void {
  if (!conv || (!ai.places.length && !ai.course)) return; // 지도가 없는 답은 글만으로 충분해요
  try {
    const L = [...readReplies(), { c: conv, q, ai: { ...ai, noLoc: undefined }, at: Date.now() }].slice(-REPLY_MAX);
    localStorage.setItem(REPLY_KEY, JSON.stringify(L));
  } catch { /* 못 남겨도 지금 화면에는 그대로예요 */ }
}
/** 같은 채팅창·같은 질문이면 남겨 둔 답(지도 포함)을 돌려줘요. 서버 기록은 답 전체라 화면 글(첫 줄)과 달라서 질문으로 찾아요 */
export function recallReply(conv: string, q: string): AiReply | null {
  const hit = [...readReplies()].reverse().find((x) => x.c === conv && x.q === q);
  if (!hit) return null;
  hit.ai.places.forEach((p) => LIVE.set(p.id, p)); // 카드를 누르면 가게 시트가 열리게
  return hit.ai;
}

/** 추천 질문: label 은 버튼 글, message 는 눌렀을 때 보내는 질문 */
export interface Suggestion { label: string; message: string }
/** 추천 질문을 서버에서 받아 와요(소비 내역·사용자 유형·위치·시간대에 맞춰 골라 줘요. 위치 권한은 새로 묻지 않아요). 못 받으면 null */
export async function fetchSuggestions(utype: string): Promise<Suggestion[] | null> {
  try {
    const sb = await getSupabase();
    if (!sb) return null;
    const location = await findLocation(false);
    const { data, error } = await sb.functions.invoke("assistant", {
      timeout: 6000,
      body: { mode: "suggestions", user_type: USER_TYPE[utype] ?? "일반 시민", location: location ?? undefined },
    });
    if (error) throw error;
    const L = ((data?.suggestions ?? []) as Suggestion[]).filter((x) => x?.label && x?.message);
    return L.length ? L : null;
  } catch (e) {
    console.warn("[assistant] 추천 질문 불러오기 실패 → 기본 질문으로:", (e as Error)?.message);
    return null;
  }
}

/** 질문을 서버로 보내 답을 받아요 */
export async function askAssistant(message: string, opts: { utype: string; region: string; conv: string; /** 이 대화에서 마지막으로 보여 준 코스 */ course?: Course }): Promise<AskResult> {
  const sb = await getSupabase();
  if (!sb) return { err: BUSY };
  const near = NEAR.test(message), location = await findLocation(near);
  const { data, error } = await sb.functions.invoke("assistant", {
    timeout: TIMEOUT_MS,
    body: {
      message,
      user_type: USER_TYPE[opts.utype] ?? "일반 시민",
      region_gu: GU.includes(opts.region) ? opts.region : undefined,
      location: location ?? undefined,
      conversation_id: opts.conv, // 같은 채팅창의 대화만 기억해요
      // "카페만 바꿔 줘"처럼 한 곳만 고칠 수 있게 지금 코스를 알려 줘요(가게 번호는 앱에서 "s123" 꼴)
      course: opts.course && { start: opts.course.start, stops: opts.course.stops.map((s) => ({ slot: s.slot, place_id: Number(s.placeId.slice(1)) })) },
    },
  });
  if (error || !data?.answer) {
    console.warn("[assistant] 서버 답 실패 → 앱 안 기본 안내로:", error?.message ?? data?.error);
    return { err: await reasonOf(error) };
  }
  return { ai: {
    answer: String(data.answer),
    places: ((data.places ?? []) as PlaceCard[]).map(toPlace),
    course: toCourse(data.course as CourseCard | null | undefined),
    evidence: (data.evidence ?? []) as Evidence[],
    noLoc: near && !location,
    next: ((data.next_questions ?? []) as unknown[]).filter((x): x is string => typeof x === "string" && !!x),
  } };
}

"use client";

/**
 * AI 비서 서버(Supabase Edge Function `assistant`) 연결.
 * - 답·숫자·가맹점은 서버의 Claude 가 DB 도구(소비 분석 spending_analysis, 대체 가맹점, 캐시백 규칙)로 만들어요.
 * - 서버가 내 결제 내역을 보려면 결제 내역 표(transactions)에 내 내역이 있어야 해요.
 *   그래서 처음 질문할 때 한 번 rpc('load_sample_transactions')로 한결 더미 내역을 내 계정에 넣어요.
 * - 위치는 서버에 저장하지 않아요. '시연용 고정 위치'가 켜져 있거나 위치 권한을 이미 허용했을 때만 보내요(새로 묻지 않음).
 * - 설정이 없거나 실패하면 null → 화면은 앱 안 규칙 답(낱말로 고르는 답)으로 돌아가요.
 */
import { U2C, UPN, type Place, type UpKey } from "@/data/mockup";
import { LIVE } from "@/lib/merchantsApi";
import { getSupabase } from "@/lib/supabase";
import { FIXED_LOCATION } from "@/lib/useLocation";

/** 서버가 돌려주는 가게 카드 */
export interface PlaceCard {
  id: number; name: string; category_key: string | null; category_label: string | null; sub_type: string | null;
  address: string | null; gu: string | null; dong: string | null; distance_m: number | null;
  is_location_approx: boolean; is_good_price: boolean; is_franchise: boolean; cashback_rate_percent: number;
  map_url: string; lat?: number | null; lng?: number | null;
}
export interface Evidence { tool: string; summary: string }
export interface AiReply { answer: string; places: Place[]; evidence: Evidence[] }

const GU = ["동구", "중구", "서구", "유성구", "대덕구"];
/** 앱의 사용자 유형 → 서버의 사용자 유형 */
const USER_TYPE: Record<string, string> = { "일반 사용자": "일반 시민", 복지대상자: "복지대상자", 청년: "청년" };

/** 가게 카드를 앱의 가게(Place)로 바꾸고, 가게 시트가 찾을 수 있게 LIVE 에 기억해요 */
function toPlace(c: PlaceCard): Place {
  const u = (c.category_key ?? "etc") as UpKey;
  const p: Place = {
    id: `s${c.id}`, n: c.name, u, c: U2C[u] ?? "none", t: c.category_label ?? UPN[u] ?? "기타",
    d: c.distance_m ?? -1, r: c.cashback_rate_percent, fit: 0,
    why: `${c.category_label ?? "기타"} 업종 온통대전 가맹점${c.dong ? ` · ${c.dong}` : ""}`,
    hrs: "가게에 확인", sub: c.sub_type ?? undefined, approx: c.is_location_approx, fr: c.is_franchise,
    good: c.is_good_price, addr: c.address ?? undefined, live: true,
    lat: c.lat ?? undefined, lng: c.lng ?? undefined, dong: c.dong ?? undefined,
  };
  LIVE.set(p.id, p);
  return p;
}

/** 위치 권한을 새로 묻지 않고 얻을 수 있는 위치만 */
async function quietLocation(): Promise<{ lat: number; lng: number } | null> {
  if (typeof window === "undefined") return null;
  if (localStorage.getItem("chaenggyeosyu.fixedLocation") === "1") return { lat: FIXED_LOCATION.lat, lng: FIXED_LOCATION.lng };
  try {
    const perm = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (perm?.state !== "granted") return null;
    return await new Promise((ok) =>
      navigator.geolocation.getCurrentPosition(
        (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => ok(null),
        { timeout: 3000, maximumAge: 60_000 },
      ));
  } catch {
    return null;
  }
}

let sampleReady: Promise<void> | null = null;
/** 내 결제 내역이 비어 있으면 한결 더미 내역을 한 번 넣어요(이 탭에서 한 번만) */
function ensureSample(): Promise<void> {
  sampleReady ??= (async () => {
    const sb = await getSupabase();
    if (!sb) return;
    const { count, error } = await sb.from("transactions").select("id", { count: "exact", head: true });
    if (error) { console.warn("[assistant] 결제 내역 확인 실패:", error.message); return; }
    if ((count ?? 0) > 0) return;
    const { error: loadError } = await sb.rpc("load_sample_transactions");
    if (loadError) console.warn("[assistant] 더미 내역 넣기 실패:", loadError.message);
  })();
  return sampleReady;
}

/** 질문을 서버로 보내 답을 받아요. 실패하면 null */
export async function askAssistant(message: string, opts: { utype: string; region: string }): Promise<AiReply | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  await ensureSample();
  const location = await quietLocation();
  const { data, error } = await sb.functions.invoke("assistant", {
    body: {
      message,
      user_type: USER_TYPE[opts.utype] ?? "일반 시민",
      region_gu: GU.includes(opts.region) ? opts.region : undefined,
      location: location ?? undefined,
    },
  });
  if (error || !data?.answer) {
    console.warn("[assistant] 서버 답 실패 → 앱 안 답으로:", error?.message ?? data?.error);
    return null;
  }
  return {
    answer: String(data.answer),
    places: ((data.places ?? []) as PlaceCard[]).map(toPlace),
    evidence: (data.evidence ?? []) as Evidence[],
  };
}

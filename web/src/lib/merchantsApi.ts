"use client";

/**
 * 근처 가맹점을 백엔드(Supabase)에서 가져와요.
 * - 결제한 가게의 업종 그대로면: recommend_alternatives 함수에 결제의 세부 그룹(rec_group, 예: 제과·베이커리)을 넘기고,
 *   백엔드가 정한 순서를 그대로 보여 줘요(앱에서 다시 섞지 않아요). 백엔드 순서:
 *   정확한 위치 가게 먼저(대략 위치·좌표 없음은 맨 뒤) → 범위(근처 1km → 같은 동 → 같은 구)
 *   → 같은 그룹 → 비슷한 그룹(family, 예: 떡·카페) → 넓은 같은 류 → 프랜차이즈 뒤로 → 250m 거리 구간 안에서는 착한가격업소 먼저 → 가까운 순.
 *   카테고리 전체로는 넓히지 않아요(영화관을 봤는데 웨딩·점술이 나오지 않게). 지도용 좌표(lat·lng)도 함께 와요.
 * - 다른 업종을 고르면: 그 업종 전체에서 1km 안(nearby_merchants), 없으면 같은 동 → 같은 구. '전체' 업종이면 같은 동 가맹점.
 * - 다른 업종·'전체'일 때는 착한가격업소를 앞에(최대 절반), 프랜차이즈는 뒤로.
 * - Supabase 설정이 없거나 실패하면 null → 화면은 빈 목록과 안내를 보여 줘요.
 * 캐시백 %는 화면에서 사용자 유형에 맞춰 계산해요(cashback.ts의 placeRate).
 */
import { U2C, UPN, txPlace, type Place, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

type Level = NonNullable<Place["lv"]>;
interface Row {
  id: number; name: string; address: string | null; gu: string | null; dong: string | null;
  category_key: UpKey; sub_type?: string | null; is_franchise: boolean; is_good_price: boolean;
  is_location_approx: boolean; distance_m?: number | null; lat?: number | null; lng?: number | null;
  rec_group?: string | null; match_level?: Level | null;
}
type SB = NonNullable<Awaited<ReturnType<typeof getSupabase>>>;

/** 화면에서 다시 찾을 수 있게 불러온 가게를 기억해요(가게 시트용) */
export const LIVE = new Map<string, Place>();

/** 세부 그룹 이름(merchant_groups, 139개). 한 번만 받아 둬요 */
let groupNames: Promise<Map<string, string>> | null = null;
function groupLabels(sb: SB) {
  groupNames ??= (async () => {
    const { data, error } = await sb.from("merchant_groups").select("key,label_ko");
    if (error) { groupNames = null; console.warn("[supabase] 세부 그룹 이름을 못 읽었어요:", error.message); return new Map(); }
    return new Map((data ?? []).map((g) => [g.key as string, g.label_ko as string]));
  })();
  return groupNames;
}

function toPlace(r: Row, G?: Map<string, string>): Place {
  const u = r.category_key, gl = r.rec_group ? G?.get(r.rec_group) : undefined, at = r.dong ? ` · ${r.dong}` : "";
  const lv = r.match_level ?? undefined;
  const p: Place = {
    id: `s${r.id}`, n: r.name, u, c: U2C[u] ?? "none", t: UPN[u] ?? "기타",
    d: r.distance_m ?? -1,
    why: lv === "same" && gl ? `결제한 가게와 같은 ${gl} 가게${at}`
      : lv === "family" && gl ? `결제한 가게와 비슷한 업종(${gl})${at}`
      : lv === "broad" && gl ? `같은 식사류의 다른 메뉴(${gl})${at}`
      : `${UPN[u] ?? "기타"} 업종 온통대전 가맹점${at}`,
    hrs: "가게에 확인", sub: r.sub_type ?? undefined, gl, approx: r.is_location_approx, fr: r.is_franchise,
    good: r.is_good_price, addr: r.address ?? undefined, live: true, lat: r.lat ?? undefined, lng: r.lng ?? undefined, dong: r.dong ?? undefined, lv,
  };
  LIVE.set(p.id, p);
  return p;
}

/** 백엔드가 준 순서 그대로, 같은 이름(지점만 다른 같은 가게 이름)은 한 번만 */
function asGiven(rows: Row[], limit: number): Row[] {
  const seen = new Set<string>();
  return rows.filter((r) => { const k = r.name.replace(/\s/g, ""); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

/** merchant_places 뷰(온통대전 가맹점 중 영업 중인 곳만, 좌표 포함)에서 읽는 칸 */
const COLS = "id,name,address,gu,dong,category_key,sub_type,is_franchise,is_good_price,is_location_approx,lat,lng";

/** 걸어갈 만한 거리(m). 걸어서 약 13분 */
const NEAR_M = 1000;

/** 착한가격업소를 절반까지 앞에 두고, 나머지는 받은 순서(프랜차이즈 뒤로 → 가까운 순)대로. 같은 이름은 한 번만 */
export function goodFirst(rows: Row[], limit: number): Row[] {
  const seen = new Set<string>();
  const L = rows.filter((r) => { const k = r.name.replace(/\s/g, ""); if (seen.has(k)) return false; seen.add(k); return true; });
  const good = L.filter((r) => r.is_good_price), rest = L.filter((r) => !r.is_good_price);
  const g = good.slice(0, Math.max(Math.ceil(limit / 2), limit - rest.length));
  return [...g, ...rest].slice(0, limit);
}

/** origin을 주면 그 좌표(예: 내 위치) 기준으로 찾아요. 없으면 결제한 가게의 좌표·구·동 기준 */
export async function fetchAlternatives(tx: Tx, u: UpKey | "", limit = 10, origin?: { lat: number; lng: number }): Promise<Place[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const at = txPlace(tx), pt = origin ?? (at.lat != null && at.lng != null ? { lat: at.lat, lng: at.lng } : null);
  const others = (rows: Row[]) => rows.filter((r) => r.id !== tx.mid && r.name !== tx.n);
  const done = (rows: Row[]) => goodFirst(others(rows), limit).map((r) => toPlace(r));
  try {
    // 1) 결제한 가게의 업종 그대로: 세부 그룹(rec_group) 기준 추천
    //    처음 부를 때 서버가 가끔 실패해서 한 번 더 부르고, 그래도 안 되면 아래 업종 기준으로 찾아요
    if (u && u === tx.u && tx.g) {
      const args = {
        p_group: tx.g, p_gu: origin ? null : at.gu ?? null, p_dong: origin ? null : at.dong ?? null,
        p_lat: pt?.lat ?? null, p_lng: pt?.lng ?? null, p_exclude_id: tx.mid ?? null, p_limit: 30,
      };
      const [G, res] = await Promise.all([
        groupLabels(sb),
        sb.rpc("recommend_alternatives", args).then((r) => (r.error ? sb.rpc("recommend_alternatives", args) : r)),
      ]);
      if (!res.error) return asGiven(others(res.data as Row[]), limit).map((r) => toPlace(r, G));
      console.warn("[supabase] 세부 그룹 추천 실패 → 업종 기준으로 찾아요:", res.error.message);
    }
    // 2) 다른 업종을 골랐을 때: 그 업종 전체에서 근처 → 같은 동 → 같은 구
    if (pt) {
      // 내 위치 기준이면 구·동이 없으니 반경만 넓혀 한 번 더 찾아요
      for (const m of origin ? [NEAR_M, 2000] : [NEAR_M]) {
        const { data, error } = await sb.rpc("nearby_merchants", {
          p_lat: pt.lat, p_lng: pt.lng, p_category: u || null, p_max_distance_m: m, p_limit: 50, p_prefer_benefit: true,
        });
        if (error) throw error;
        const L = done(data as Row[]);
        if (L.length) return L;
      }
      if (origin) return [];
    }
    if (!at.gu) return [];
    const area = async (dong?: string | null) => {
      let q = sb.from("merchant_places").select(COLS).eq("gu", at.gu!);
      if (u) q = q.eq("category_key", u);
      if (dong) q = q.eq("dong", dong);
      const { data, error } = await q.order("is_good_price", { ascending: false }).order("is_franchise").limit(30);
      if (error) throw error;
      return data as Row[];
    };
    let rows = at.dong ? await area(at.dong) : [];
    if (!others(rows).length) rows = await area();
    return done(rows);
  } catch (e) {
    console.warn("[supabase] 대체 가맹점 불러오기 실패 → 빈 목록:", e);
    return null;
  }
}

/**
 * 내 결제를 기준으로 주변 가맹점을 Supabase에서 가져와요(홈·AI 비서용).
 * - 기준 결제: 위치가 있는 가장 최근 결제(업종 u를 주면 그 업종 결제를 먼저)
 * - u가 없으면 그 달에 가장 많이 쓴 업종
 */
export function pickAnchor(txs: Tx[], u?: UpKey): Tx | undefined {
  const withPt = txs.filter((t) => t.lat != null).sort((a, b) => b.y - a.y || b.m - a.m || b.d - a.d || b.h.localeCompare(a.h));
  return (u && withPt.find((t) => t.u === u)) || withPt[0];
}
export function topUp(txs: Tx[]): UpKey | undefined {
  const c: Partial<Record<UpKey, number>> = {};
  txs.forEach((t) => { if (t.u !== "etc") c[t.u] = (c[t.u] ?? 0) + 1; });
  return (Object.entries(c).sort((a, b) => b[1]! - a[1]!)[0]?.[0]) as UpKey | undefined;
}
export function useNearMerchants(txs: Tx[], u: UpKey | undefined, limit = 3) {
  const anchor = pickAnchor(txs, u);
  const key = `${anchor?.id}|${u ?? ""}|${limit}`;
  const [res, setRes] = useState<{ key: string; L: Place[] } | null>(null);
  useEffect(() => {
    if (!anchor) return;
    let off = false;
    fetchAlternatives({ ...anchor, n: "" }, u ?? anchor.u, limit).then((L) => { if (!off) setRes({ key, L: L ?? [] }); });
    return () => { off = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { anchor, L: res && res.key === key ? res.L : null };
}

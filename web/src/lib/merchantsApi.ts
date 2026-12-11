"use client";

/**
 * 대체 가맹점을 백엔드(Supabase)에서 가져와요.
 * - 업종을 고르면: recommend_alternatives 함수(같은 업종 → 가까운 곳/같은 동/같은 구, 프랜차이즈는 뒤로, 착한가격업소 먼저)
 * - '전체'면: 같은 동(없으면 같은 구) 가맹점 10곳 (거리 계산 없이 프랜차이즈 뒤로)
 * - Supabase 설정이 없거나 실패하면 null → 화면은 빈 목록과 안내를 보여 줘요.
 * 캐시백 %는 백엔드에 없어서 앱 규칙(rules.ts)으로 계산해요: 일반 13%, 착한가격업소 15% 중 높은 값.
 */
import { CASHBACK_RULES } from "@/data/rules";
import { U2C, UPN, txPlace, type Place, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

const RULE = CASHBACK_RULES[0];
const rateOf = (good: boolean) =>
  Math.round(Math.max(RULE.baseRate["일반 시민"], good ? RULE.merchantTypeRate["착한가격업소"] ?? 0 : 0) * 100);

interface Row {
  id: number; name: string; address: string | null; gu: string | null; dong: string | null;
  category_key: UpKey; sub_type: string | null; is_franchise: boolean; is_good_price: boolean;
  is_location_approx: boolean; distance_m?: number | null; lat?: number | null; lng?: number | null;
}

/** 화면에서 다시 찾을 수 있게 불러온 가게를 기억해요(가게 시트용) */
export const LIVE = new Map<string, Place>();

function toPlace(r: Row): Place {
  const u = r.category_key;
  const p: Place = {
    id: `s${r.id}`, n: r.name, u, c: U2C[u] ?? "none", t: UPN[u] ?? "기타",
    d: r.distance_m ?? -1, r: rateOf(r.is_good_price), fit: 0,
    why: `${UPN[u] ?? "기타"} 업종 온통대전 가맹점${r.dong ? ` · ${r.dong}` : ""}`,
    hrs: "가게에 확인", sub: r.sub_type ?? undefined, approx: r.is_location_approx, fr: r.is_franchise,
    good: r.is_good_price, addr: r.address ?? undefined, live: true, lat: r.lat ?? undefined, lng: r.lng ?? undefined, dong: r.dong ?? undefined,
  };
  LIVE.set(p.id, p);
  return p;
}

const COLS = "id,name,address,gu,dong,category_key,sub_type,is_franchise,is_good_price,is_location_approx";

/** origin을 주면 그 좌표(예: 내 위치) 기준으로 찾아요. 없으면 결제한 가게의 좌표·구·동 기준 */
export async function fetchAlternatives(tx: Tx, u: UpKey | "", limit = 10, origin?: { lat: number; lng: number }): Promise<Place[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const at = txPlace(tx);
  try {
    if (u) {
      const { data, error } = await sb.rpc("recommend_alternatives", {
        p_category: u, p_gu: origin ? null : at.gu, p_dong: origin ? null : at.dong, p_lat: origin?.lat ?? at.lat ?? null, p_lng: origin?.lng ?? at.lng ?? null, p_exclude_id: tx.mid ?? null, p_limit: limit,
      });
      if (error) throw error;
      return (data as Row[]).filter((r) => r.name !== tx.n).map(toPlace);
    }
    let q = sb.from("merchants").select(COLS).eq("is_onnuri", true).eq("is_active", true).eq("gu", at.gu);
    if (at.dong) q = q.eq("dong", at.dong);
    const { data, error } = await q.order("is_franchise").order("is_good_price", { ascending: false }).limit(limit);
    if (error) throw error;
    return (data as Row[]).filter((r) => r.name !== tx.n).map(toPlace);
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

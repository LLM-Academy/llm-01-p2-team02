"use client";

/**
 * 근처 가맹점을 백엔드(Supabase)에서 가져와요.
 * - 좌표가 있으면: nearby_merchants 함수로 1km 안에서 찾아요. 착한가격업소를 앞에(최대 절반), 그다음 가까운 순, 프랜차이즈는 뒤로.
 * - 좌표가 없거나 근처에 없으면: recommend_alternatives 함수(같은 동 → 같은 구), '전체' 업종이면 같은 동 가맹점.
 * - Supabase 설정이 없거나 실패하면 null → 화면은 빈 목록과 안내를 보여 줘요.
 * 캐시백 %는 화면에서 사용자 유형에 맞춰 계산해요(cashback.ts의 placeRate).
 */
import { U2C, UPN, txPlace, type Place, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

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
    d: r.distance_m ?? -1,
    why: `${UPN[u] ?? "기타"} 업종 온통대전 가맹점${r.dong ? ` · ${r.dong}` : ""}`,
    hrs: "가게에 확인", sub: r.sub_type ?? undefined, approx: r.is_location_approx, fr: r.is_franchise,
    good: r.is_good_price, addr: r.address ?? undefined, live: true, lat: r.lat ?? undefined, lng: r.lng ?? undefined, dong: r.dong ?? undefined,
  };
  LIVE.set(p.id, p);
  return p;
}

const COLS = "id,name,address,gu,dong,category_key,sub_type,is_franchise,is_good_price,is_location_approx";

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
  const done = (rows: Row[]) => goodFirst(rows.filter((r) => r.id !== tx.mid && r.name !== tx.n), limit).map(toPlace);
  try {
    if (pt) {
      const { data, error } = await sb.rpc("nearby_merchants", {
        p_lat: pt.lat, p_lng: pt.lng, p_category: u || null, p_max_distance_m: NEAR_M, p_limit: 50, p_prefer_benefit: true,
      });
      if (error) throw error;
      const L = done(data as Row[]);
      if (L.length) return L;
    }
    if (u) {
      const { data, error } = await sb.rpc("recommend_alternatives", {
        p_category: u, p_gu: origin ? null : at.gu, p_dong: origin ? null : at.dong, p_lat: pt?.lat ?? null, p_lng: pt?.lng ?? null, p_exclude_id: tx.mid ?? null, p_limit: 30,
      });
      if (error) throw error;
      return done(data as Row[]);
    }
    let q = sb.from("merchants").select(COLS).eq("is_onnuri", true).eq("is_active", true).eq("gu", at.gu);
    if (at.dong) q = q.eq("dong", at.dong);
    const { data, error } = await q.order("is_good_price", { ascending: false }).order("is_franchise").limit(30);
    if (error) throw error;
    return done(data as Row[]);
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

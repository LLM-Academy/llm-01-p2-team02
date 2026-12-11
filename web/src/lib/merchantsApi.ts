"use client";

/**
 * 대체 가맹점을 백엔드(Supabase)에서 가져와요.
 * - 업종을 고르면: recommend_alternatives 함수(같은 업종 → 가까운 곳/같은 동/같은 구, 프랜차이즈는 뒤로, 착한가격업소 먼저)
 * - '전체'면: 같은 동(없으면 같은 구) 가맹점 10곳 (거리 계산 없이 프랜차이즈 뒤로)
 * - Supabase 설정이 없거나 실패하면 null → 화면은 시연용 데이터를 써요.
 * 캐시백 %는 백엔드에 없어서 앱 규칙(rules.ts)으로 계산해요: 일반 13%, 착한가격업소 15% 중 높은 값.
 */
import { CASHBACK_RULES } from "@/data/rules";
import { U2C, UPN, txPlace, type Place, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";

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

export async function fetchAlternatives(tx: Tx, u: UpKey | "", limit = 10): Promise<Place[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const at = txPlace(tx);
  try {
    if (u) {
      const { data, error } = await sb.rpc("recommend_alternatives", {
        p_category: u, p_gu: at.gu, p_dong: at.dong, p_lat: at.lat ?? null, p_lng: at.lng ?? null, p_exclude_id: tx.mid ?? null, p_limit: limit,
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
    console.warn("[supabase] 대체 가맹점 불러오기 실패 → 시연용 데이터:", e);
    return null;
  }
}

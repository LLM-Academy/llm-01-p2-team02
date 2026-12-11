"use client";

/**
 * 결제 내역은 Supabase 뷰 hangyeol_transactions_geo(가명 사용자 '한결')에서만 가져와요.
 * - 가게 주소·동·좌표(lat, lng)는 이 뷰에 들어 있어요(가맹점이 아닌 스타벅스 등도 좌표가 있어요).
 * - 업종(category_key)은 hangyeol_transactions_categorized에서 같은 tx_id로 붙여요.
 * - 받은·놓친 캐시백은 뷰에 적힌 값을 그대로 써요.
 * - 실패하거나 설정이 없으면 null → 앱은 빈 결제 내역과 안내를 보여 줘요.
 */
import { U2C, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";

interface GeoRow {
  tx_id: string; approved_at: string; merchant_id: number | null; merchant_name: string; amount: number;
  pay_method: string; cashback_received: number | null; cashback_missed: number | null;
  store_address: string | null; store_dong: string | null; lat: number | null; lng: number | null; order_app: string | null;
}

/** '대전 서구 대덕대로 189' → '서구' */
const guOf = (addr: string | null) => (addr ? /대전\S*\s+(\S+구)/.exec(addr)?.[1] : undefined);

export async function fetchDemoTx(): Promise<Tx[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const [geo, cat] = await Promise.all([
    sb.from("hangyeol_transactions_geo")
      .select("tx_id,approved_at,merchant_id,merchant_name,amount,pay_method,cashback_received,cashback_missed,store_address,store_dong,lat,lng,order_app")
      .order("approved_at", { ascending: false })
      .limit(2000),
    sb.from("hangyeol_transactions_categorized").select("tx_id,category_key").limit(2000),
  ]);
  if (geo.error || !geo.data?.length) {
    if (geo.error) console.warn("[supabase] 결제 불러오기 실패 → 빈 결제 내역:", geo.error.message);
    return null;
  }
  if (cat.error) console.warn("[supabase] 업종 뷰를 못 읽어 업종은 기타로 보여요:", cat.error.message);
  const U = new Map((cat.data ?? []).map((r) => [r.tx_id as string, r.category_key as UpKey]));

  return (geo.data as GeoRow[]).map((r) => {
    const k = new Date(new Date(r.approved_at).getTime() + 9 * 3600e3); // 한국 시간
    const u: UpKey = U.get(r.tx_id) ?? "etc";
    const on = r.pay_method.includes("온통");
    return {
      id: r.tx_id, y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(),
      h: `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`,
      n: r.merchant_name, u, c: U2C[u] ?? "life", a: r.amount, p: on ? "on" : "card", mc: !on, x: "",
      gu: guOf(r.store_address), dong: r.store_dong ?? null, lat: r.lat ?? undefined, lng: r.lng ?? undefined,
      addr: r.store_address ?? undefined, app: r.order_app ?? undefined,
      mid: r.merchant_id ?? undefined, cbr: r.cashback_received ?? undefined, cbm: r.cashback_missed ?? undefined,
    };
  });
}

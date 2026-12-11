"use client";

/**
 * 시연용 결제 내역을 Supabase 더미 테이블(hangyeol_transactions, 가명 사용자 '한결')에서 가져와요.
 * - 업종은 업종 뷰(hangyeol_transactions_categorized)에서, 동·좌표는 merchants 테이블과 이어서(merchant_id) 가져와요.
 * - 받은·놓친 캐시백은 더미에 적힌 값을 그대로 써요.
 * - 실패하거나 설정이 없으면 null → 앱은 기존 시연용 결제 18건을 써요.
 */
import { U2C, type Tx, type UpKey } from "@/data/mockup";
import { getSupabase } from "@/lib/supabase";

interface Row {
  tx_id: string; approved_at: string; merchant_id: number | null; merchant_name: string; amount: number;
  pay_method: string; cashback_received: number | null; cashback_missed: number | null;
  /** 업종 뷰(hangyeol_transactions_categorized)에서 온 업종. 가맹점이 아닌 결제(스타벅스·이마트 등)도 규칙으로 업종이 붙어 있어요 */
  category_key?: UpKey | null;
  merchants: { category_key: UpKey | null; gu: string | null; dong: string | null; location: string | null } | null;
}

/** PostGIS 점(EWKB 16진수) → [위도, 경도] */
function point(hex: string | null): [number, number] | null {
  if (!hex || hex.length < 50) return null;
  const b = new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
  const v = new DataView(b.buffer), le = b[0] === 1;
  const type = v.getUint32(1, le), off = type & 0x20000000 ? 9 : 5;
  const lng = v.getFloat64(off, le), lat = v.getFloat64(off + 8, le);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

export async function fetchDemoTx(): Promise<Tx[] | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  const COLS = "tx_id,approved_at,merchant_id,merchant_name,amount,pay_method,cashback_received,cashback_missed";
  // 1순위: 업종이 붙은 뷰. 뷰가 없으면 원래 표로(업종은 가맹점에서)
  let { data, error }: { data: unknown[] | null; error: { message: string } | null } = await sb
    .from("hangyeol_transactions_categorized")
    .select(`${COLS},category_key,merchants!merchant_id(category_key,gu,dong,location)`)
    .order("approved_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.warn("[supabase] 업종 뷰를 못 읽어 원래 표로 읽어요:", error.message);
    ({ data, error } = await sb
      .from("hangyeol_transactions")
      .select(`${COLS},merchants(category_key,gu,dong,location)`)
      .order("approved_at", { ascending: false })
      .limit(1000));
  }
  if (error || !data?.length) {
    if (error) console.warn("[supabase] 더미 결제 불러오기 실패 → 시연용 결제:", error.message);
    return null;
  }
  const L: Tx[] = (data as unknown as Row[]).map((r) => {
    const k = new Date(new Date(r.approved_at).getTime() + 9 * 3600e3); // 한국 시간
    const u: UpKey = r.category_key ?? r.merchants?.category_key ?? "etc";
    const pt = point(r.merchants?.location ?? null);
    const on = r.pay_method.includes("온통");
    return {
      id: r.tx_id, y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(),
      h: `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`,
      n: r.merchant_name, u, c: U2C[u] ?? "life", a: r.amount, p: on ? "on" : "card", mc: !on, x: "",
      gu: r.merchants?.gu ?? undefined, dong: r.merchants?.dong ?? null, lat: pt?.[0], lng: pt?.[1],
      mid: r.merchant_id ?? undefined, cbr: r.cashback_received ?? undefined, cbm: r.cashback_missed ?? undefined,
    };
  });
  // 시연용: 12월에 일반 결제 1건을 더해, 혜택 비교(가맹점 추천)를 바로 볼 수 있게 함(가정: DB에는 넣지 않음)
  const src = L.find((t) => t.id === "H0002") ?? L.find((t) => t.p === "card" && t.lat);
  if (src) L.push({ ...src, id: "DEMO-CARD-1", y: 2026, m: 12, d: 10, h: "12:30", a: 12000, cbr: 0, cbm: Math.round(12000 * 0.13) });
  return L;
}

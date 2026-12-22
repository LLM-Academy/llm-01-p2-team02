"use client";

/**
 * 결제 내역과 캐시백 규칙을 Supabase에서 가져와요.
 * - 결제: 뷰 hangyeol_transactions_geo(가명 사용자 '한결'). 가게 주소·동·좌표, 가맹점·착한가격업소 여부가 들어 있어요.
 * - 업종(category_key): hangyeol_transactions_categorized에서 같은 tx_id로 붙여요.
 * - 규칙: 표 cashback_rules. 챗봇 서버와 같은 표예요. 못 읽으면 rules.ts의 예비 값을 써요.
 * - 오늘(지금 시각)까지의 결제만 가져와요. 챗봇 서버도 그렇게 해서 화면과 챗봇의 숫자가 같아요.
 * - 실패하거나 설정이 없으면 null → 앱은 빈 결제 내역과 안내를 보여 줘요.
 */
import { U2C, type Tx, type UpKey } from "@/data/mockup";
import { setRules, setToday } from "@/data/rules";
import { getSupabase } from "@/lib/supabase";

interface GeoRow {
  tx_id: string; approved_at: string; merchant_id: number | null; merchant_name: string; amount: number; pay_method: string;
  is_onton_merchant: boolean | null; is_good_price: boolean | null;
  store_address: string | null; store_dong: string | null; lat: number | null; lng: number | null; order_app: string | null;
}
interface RuleRow {
  valid_from: string; valid_to: string; rate_citizen: number; rate_youth: number; rate_welfare: number;
  rate_good_price: number; rate_delivery_app: number | null; monthly_limit_krw: number;
}

/** '대전 서구 대덕대로 189' → '서구' */
const guOf = (addr: string | null) => (addr ? /대전\S*\s+(\S+구)/.exec(addr)?.[1] : undefined);
/** 한국 시간 날짜 YYYY-MM-DD */
export const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

export async function fetchDemoTx(): Promise<{ tx: Tx[]; today: string } | null> {
  const now = new Date(), today = kstToday(now);
  setToday(today);
  const sb = await getSupabase();
  if (!sb) return null;
  const [geo, cat, rules] = await Promise.all([
    sb.from("hangyeol_transactions_geo")
      .select("tx_id,approved_at,merchant_id,merchant_name,amount,pay_method,is_onton_merchant,is_good_price,store_address,store_dong,lat,lng,order_app")
      .lte("approved_at", now.toISOString())
      .gt("amount", 0)
      .order("approved_at", { ascending: false })
      .limit(2000),
    sb.from("hangyeol_transactions_categorized").select("tx_id,category_key,rec_group,rec_group_label").limit(2000),
    sb.from("cashback_rules").select("valid_from,valid_to,rate_citizen,rate_youth,rate_welfare,rate_good_price,rate_delivery_app,monthly_limit_krw").eq("status", "active"),
  ]);
  if (geo.error || !geo.data?.length) {
    if (geo.error) console.warn("[supabase] 결제 불러오기 실패 → 빈 결제 내역:", geo.error.message);
    return null;
  }
  if (cat.error) console.warn("[supabase] 업종 뷰를 못 읽어 업종은 기타로 보여요:", cat.error.message);
  if (rules.error) console.warn("[supabase] 캐시백 규칙을 못 읽어 예비 값을 써요:", rules.error.message);
  setRules(((rules.data ?? []) as RuleRow[]).map((x) => ({
    from: x.valid_from, to: x.valid_to, monthlyLimit: x.monthly_limit_krw,
    base: { "일반 시민": Number(x.rate_citizen), 청년: Number(x.rate_youth), 복지대상자: Number(x.rate_welfare) },
    good: Number(x.rate_good_price), delivery: Number(x.rate_delivery_app ?? 15),
  })));
  const U = new Map((cat.data ?? []).map((r) => [r.tx_id as string, r.category_key as UpKey]));
  /** 추천용 세부 그룹(rec_group)과 이름 */
  const G = new Map((cat.data ?? []).map((r) => [r.tx_id as string, { g: (r.rec_group as string | null) ?? undefined, gl: (r.rec_group_label as string | null) ?? undefined }]));

  const tx = (geo.data as GeoRow[]).map((r): Tx => {
    const k = new Date(new Date(r.approved_at).getTime() + 9 * 3600e3); // 한국 시간
    const u: UpKey = U.get(r.tx_id) ?? "etc";
    const on = r.pay_method.includes("온통");
    return {
      id: r.tx_id, y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate(),
      h: `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`,
      n: r.merchant_name, u, c: U2C[u] ?? "life", a: r.amount, p: on ? "on" : "card", mc: !on, x: "",
      mem: !!r.is_onton_merchant, good: !!r.is_good_price,
      gu: guOf(r.store_address), dong: r.store_dong ?? null, lat: r.lat ?? undefined, lng: r.lng ?? undefined,
      addr: r.store_address ?? undefined, app: r.order_app ?? undefined, mid: r.merchant_id ?? undefined,
      g: G.get(r.tx_id)?.g, gl: G.get(r.tx_id)?.gl,
    };
  });
  return { tx, today };
}

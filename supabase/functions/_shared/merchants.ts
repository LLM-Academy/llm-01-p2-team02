// 가맹점 조회. 챗봇 도구와 (나중에) 다른 기능·MCP 서버가 함께 쓰도록 화면·모델과 무관하게 둔다.
// 사용자 좌표는 저장하지 않고 호출 인자로만 쓴다.

import type { SupabaseClient } from "@supabase/supabase-js";
import { categoryLabel, type CategoryKey, type Gu } from "./categories.ts";

export interface Merchant {
  id: number;
  name: string;
  address: string | null;
  gu: string | null;
  dong: string | null;
  category_key: string | null;
  category_label: string | null;
  sub_type: string | null;
  is_franchise: boolean;
  is_good_price: boolean;
  is_location_approx: boolean;
  distance_m: number | null;
  lat: number | null; // 가게 좌표(지도 보기용). 함수가 주지 않으면 null
  lng: number | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** 같은 가게가 중복 등록된 경우(이름·주소가 띄어쓰기·쉼표만 다름)를 하나로 합친다. 먼저 나온 행을 남긴다. */
export function dedupeMerchants<T extends Pick<Merchant, "name" | "address">>(rows: T[]): T[] {
  const seen = new Set<string>();
  const norm = (s: string | null) => (s ?? "").replace(/[\s,]/g, "");
  return rows.filter((r) => {
    const k = `${norm(r.name)}|${norm(r.address)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// deno-lint-ignore no-explicit-any
function toMerchant(row: any): Merchant {
  return {
    id: Number(row.id),
    name: row.name,
    address: row.address ?? null,
    gu: row.gu ?? null,
    dong: row.dong ?? null,
    category_key: row.category_key ?? null,
    category_label: row.category_label ?? categoryLabel(row.category_key),
    sub_type: row.sub_type ?? null,
    is_franchise: Boolean(row.is_franchise),
    is_good_price: Boolean(row.is_good_price),
    is_location_approx: Boolean(row.is_location_approx),
    distance_m: row.distance_m ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
  };
}

/** 내 주변 가맹점 (DB 함수 nearby_merchants). 업종을 비우면 전체. */
export async function findNearbyMerchants(
  db: SupabaseClient,
  at: LatLng,
  opts: { category?: CategoryKey | null; maxDistanceM?: number; limit?: number; preferBenefit?: boolean } = {},
): Promise<Merchant[]> {
  const limit = opts.limit ?? 10;
  const { data, error } = await db.rpc("nearby_merchants", {
    p_lat: at.lat,
    p_lng: at.lng,
    p_category: opts.category ?? null,
    p_max_distance_m: opts.maxDistanceM ?? 1000,
    // 중복을 걸러 낸 뒤에도 개수가 모자라지 않게 넉넉히 받는다.
    p_limit: Math.min(limit * 2, 50),
    p_prefer_benefit: opts.preferBenefit ?? false,
  });
  if (error) throw new Error(`nearby_merchants 실패: ${error.message}`);
  return dedupeMerchants<Merchant>((data ?? []).map(toMerchant)).slice(0, limit);
}

/** 같은 업종(+세부 종류)의 대체 가맹점 (DB 함수 recommend_alternatives). 좌표가 없으면 같은 동 → 같은 구. */
export async function recommendAlternatives(
  db: SupabaseClient,
  opts: {
    category: CategoryKey;
    gu: Gu;
    dong?: string | null;
    subType?: string | null;
    at?: LatLng | null;
    excludeId?: number | null;
    maxDistanceM?: number;
    limit?: number;
  },
): Promise<Merchant[]> {
  const limit = opts.limit ?? 10;
  const { data, error } = await db.rpc("recommend_alternatives", {
    p_category: opts.category,
    p_gu: opts.gu,
    p_dong: opts.dong ?? null,
    p_sub_type: opts.subType ?? null,
    p_lat: opts.at?.lat ?? null,
    p_lng: opts.at?.lng ?? null,
    p_exclude_id: opts.excludeId ?? null,
    p_max_distance_m: opts.maxDistanceM ?? 2000,
    p_limit: Math.min(limit * 2, 120),
  });
  if (error) throw new Error(`recommend_alternatives 실패: ${error.message}`);
  return dedupeMerchants<Merchant>((data ?? []).map(toMerchant)).slice(0, limit);
}

/**
 * 동 이름 → 구. 가맹점이 가장 많은 구를 고른다.
 * 대동(동구·유성구)처럼 두 구에 같은 이름이 있으면 ambiguous 에 다른 구를 담는다. 모르는 동이면 null.
 */
export async function guOfDong(db: SupabaseClient, dong: string): Promise<{ gu: Gu; dong: string; ambiguous: Gu[] } | null> {
  const name = dong.trim().replace(/\s+/g, "");
  const candidates = name.endsWith("동") || name.endsWith("가") ? [name] : [name, `${name}동`];
  for (const d of candidates) {
    const { data, error } = await db.from("merchant_places").select("gu").eq("dong", d).limit(2000);
    if (error) throw new Error(`동 찾기 실패: ${error.message}`);
    if (!data?.length) continue;
    const counts = new Map<string, number>();
    for (const r of data) counts.set(r.gu as string, (counts.get(r.gu as string) ?? 0) + 1);
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g as Gu);
    return { gu: sorted[0], dong: d, ambiguous: sorted.slice(1) };
  }
  return null;
}

/** 가게 이름으로 온통대전 가맹점 찾기. 띄어쓰기가 달라도 찾도록 한 번 더 시도한다. */
export async function searchMerchantsByName(
  db: SupabaseClient,
  name: string,
  opts: { gu?: Gu | null; limit?: number } = {},
): Promise<Merchant[]> {
  const limit = opts.limit ?? 8;
  const escape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
  const run = async (pattern: string) => {
    // merchant_places: 온통대전 가맹점(영업 중)만 담은 팀 뷰. 좌표(lat, lng)도 숫자로 준다
    let q = db
      .from("merchant_places")
      .select("id, name, address, gu, dong, category_key, category_label, sub_type, is_franchise, is_good_price, is_location_approx, lat, lng")
      .ilike("name", pattern)
      .limit(limit * 2);
    if (opts.gu) q = q.eq("gu", opts.gu);
    const { data, error } = await q;
    if (error) throw new Error(`가맹점 이름 검색 실패: ${error.message}`);
    return (data ?? []).map(toMerchant);
  };
  const trimmed = name.trim();
  let rows = await run(`%${escape(trimmed)}%`);
  const compact = trimmed.replace(/\s+/g, "");
  if (rows.length === 0 && compact !== trimmed) rows = await run(`%${escape(compact)}%`);
  return dedupeMerchants(rows).slice(0, limit);
}

/** 지도 검색어용 주소 정리: '대전 서구 갈마로147번길45-18, 1층 (갈마동)' → '대전 서구 갈마로 147번길 45-18' */
export function cleanAddress(address: string): string {
  return address
    .split(/[,(]/)[0]
    .replace(/\s+/g, " ")
    .replace(/(로|길)(\d)/g, "$1 $2")
    .replace(/(번길)(\d)/g, "$1 $2")
    .trim();
}

/** 네이버 지도 검색 링크 (이름 + 주소). 좌표는 내보내지 않는다. */
export function naverMapUrl(name: string, address: string | null): string {
  const q = `${name.trim()} ${address ? cleanAddress(address) : ""}`.trim();
  return `https://map.naver.com/p/search/${encodeURIComponent(q)}`;
}

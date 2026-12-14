// 사용자 소비 분석 = DB 함수 spending_analysis 결과 그대로.
// 소비 분석 화면과 AI 비서가 같은 숫자(받은/놓친 캐시백, 한도, 온통대전 비율)를 쓰도록 계산은 DB 한 곳에서만 한다.
// 업종은 팀의 19개 업종(merchant_categories)을 그대로 쓴다. 여기서 업종을 새로 나누지 않는다.

import { createClient } from "@supabase/supabase-js";

import type { UserType } from "./cashback.ts";

/** spending_analysis 의 jsonb 결과 중 비서가 쓰는 부분 */
export interface SpendingAnalysis {
  has_data: boolean;
  message?: string;
  month?: string; // YYYY-MM
  available_months?: string[];
  user_type?: string;
  is_sample?: boolean;
  payment_count?: number;
  total_krw?: number;
  by_category?: { key: string | null; label: string; total_krw: number; count: number; share_percent: number }[];
  repeats?: {
    merchant_name: string;
    category_key: string | null;
    category_label: string | null;
    count: number;
    total_krw: number;
    is_ontong_merchant: boolean;
    always_paid_with_ontong: boolean;
  }[];
  ontong?: { paid_krw: number; payment_count: number; share_percent: number };
  cashback?: {
    earned_krw: number;
    missed_krw: number;
    monthly_limit_krw: number;
    remaining_limit_krw: number;
    base_rate_percent: number;
    rule_period: string;
    rule_confidence: string;
    non_member_spend_krw: number;
  };
  notes?: string[];
  [key: string]: unknown;
}

const SEGMENT: Record<UserType, "citizen" | "youth" | "welfare"> = {
  "일반 시민": "citizen",
  청년: "youth",
  복지대상자: "welfare",
};

/**
 * 로그인한 사용자 본인의 소비 분석. 사용자 토큰으로 불러서 DB 의 '본인 내역만' 규칙이 그대로 적용된다.
 * 내역이 없으면 has_data=false. 불러오지 못하면 null.
 */
export async function loadSpendingAnalysis(
  userToken: string,
  userType: UserType,
  month?: string | null, // YYYY-MM. 없으면 함수가 고른 달
): Promise<SpendingAnalysis | null> {
  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${userToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userDb.rpc("spending_analysis", {
    p_month: month ? `${month}-01` : null,
    p_user_type: SEGMENT[userType],
  });
  if (error) {
    console.error("소비 분석 불러오기 실패", error.message);
    return null;
  }
  return data as SpendingAnalysis;
}

/** my_spending_preferences 결과 중 비서가 쓰는 부분 */
export interface FavoritePlace {
  merchant_name: string;
  merchant_id: number | null;
  is_ontong_merchant: boolean;
  is_good_price: boolean;
  is_franchise: boolean;
  via_delivery_app: boolean;
  category_key: string | null;
  category_label: string | null;
  sub_type: string | null;
  gu: string | null;
  dong: string | null;
  likely_gu: string | null; // 주소를 모르는 가게는 주로 가는 시간대의 동네로 추정
  likely_dong: string | null;
  visits_per_month: number;
  avg_amount_krw: number;
  monthly_spend_krw: number;
  monthly_not_ontong_krw: number;
  ontong_share_percent: number;
  usual_time: string;
}
export interface SpendingPreferences {
  has_data: boolean;
  message?: string;
  period?: { from: string; to: string; days: number };
  monthly_spend_krw?: number;
  home_area?: { gu: string; dong: string; count: number; share_percent: number }[];
  area_by_time?: { slot: string; gu: string; dong: string }[];
  franchise_share_percent?: number;
  time_pattern?: { slot: string; count: number }[];
  favorite_kinds?: {
    category_key: string | null; category_label: string | null; sub_type: string | null;
    visits_per_month: number; avg_amount_krw: number; monthly_spend_krw: number;
    share_percent: number; franchise_percent: number; usual_time: string;
  }[];
  favorite_places?: FavoritePlace[];
  notes?: string[];
}

/** 로그인한 사용자 본인의 소비 취향 요약(DB 함수 my_spending_preferences). 못 불러오면 null */
export async function loadSpendingPreferences(userToken: string, days = 90): Promise<SpendingPreferences | null> {
  const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: `Bearer ${userToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userDb.rpc("my_spending_preferences", { p_days: days });
  if (error) {
    console.error("소비 취향 불러오기 실패", error.message);
    return null;
  }
  return data as SpendingPreferences;
}

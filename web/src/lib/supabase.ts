"use client";

/**
 * Supabase 연결 (백엔드 브랜치 backend/merchant-data 의 DB를 그대로 씀).
 * - 주소와 공개 키는 web/.env.local 에만 넣어요(.env.example 참고). 키가 없으면 시연용 데이터로 동작해요.
 * - merchants 테이블은 로그인한 사용자(authenticated)만 읽을 수 있어요(백엔드 RLS).
 *   그래서 로그인 화면 없이 쓰려고 '익명 로그인'을 해요. Supabase 대시보드에서 익명 로그인을 켜 둬야 해요.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const hasSupabase = !!(url && key);

let client: SupabaseClient | null = null;
let ready: Promise<SupabaseClient | null> | null = null;

/** 연결된 클라이언트. 설정이 없거나 익명 로그인이 안 되면 null */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!hasSupabase) return Promise.resolve(null);
  if (ready) return ready;
  ready = (async () => {
    client = client ?? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data } = await client.auth.getSession();
    if (!data.session) {
      const { error } = await client.auth.signInAnonymously();
      if (error) {
        console.warn("[supabase] 익명 로그인 실패 → 시연용 데이터로 보여 줘요:", error.message);
        return null;
      }
    }
    return client;
  })();
  return ready;
}

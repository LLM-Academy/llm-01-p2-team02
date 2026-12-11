import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/** 브라우저·서버 어디서든 쓰는 Supabase 연결. 처음 부를 때 한 번만 만든다(설정이 없으면 그때 알려 준다). */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      'Supabase 설정이 없습니다. .env.local 파일에 NEXT_PUBLIC_SUPABASE_URL과 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY를 넣고 개발 서버를 다시 실행하세요.',
    );
  }
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

/** 앱이 처음 열릴 때 로그인 정보가 없으면 '익명 로그인'으로 들어간다(시연용).
 *  Supabase 대시보드에서 Anonymous sign-ins 가 켜져 있어야 한다. 실제 구글·카카오 로그인이 붙으면 이 함수는 없앤다. */
export async function ensureAnonymousSession(): Promise<void> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) console.error('익명 로그인 실패 - Supabase 에서 Anonymous sign-ins 가 켜져 있는지 확인하세요:', error.message);
}

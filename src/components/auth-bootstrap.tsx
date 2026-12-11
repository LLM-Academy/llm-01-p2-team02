'use client';

import { useEffect } from 'react';

import { ensureAnonymousSession } from '@/lib/supabase';

/** 화면에는 아무것도 그리지 않고, 앱이 열릴 때 익명 로그인만 해 둔다. */
export function AuthBootstrap() {
  useEffect(() => {
    ensureAnonymousSession().catch((e) => console.error(e));
  }, []);
  return null;
}

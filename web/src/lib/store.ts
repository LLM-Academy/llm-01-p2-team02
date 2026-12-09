"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Preferences } from "./recommend";

/**
 * 시연용 상태 저장소 (브라우저 localStorage).
 * - 카드번호·계좌번호·인증서 비밀번호는 받지도 저장하지도 않는다.
 * - 계정별로 분리 저장해서 본인 데이터만 보인다.
 * - 탈퇴하면 계정·기록·연동 정보를 모두 지운다.
 */

export type LoginProvider = "phone" | "naver" | "kakao" | "google";

export interface ConsentRecord {
  at: string;
  institutionId: string;
  action: "동의" | "철회";
  scope: string[];
  purpose: string;
}

export interface Connection {
  institutionId: string;
  connectedAt: string;
}

export interface Account {
  id: string;
  provider: LoginProvider;
  displayName: string;
  phoneVerified: boolean;
  pin: string | null; // 시연용. 실제 서비스는 인증 서비스로 검증하고 앱에 저장하지 않음
  biometric: boolean;
  /** 연동 후 불러올 예시 사용자 */
  demoUserId: string;
  connections: Connection[];
  consents: ConsentRecord[];
  prefs: Preferences;
  events: { at: string; name: string; detail?: string }[];
}

interface Root {
  accounts: Record<string, Account>;
  currentId: string | null;
  unlocked: boolean;
}

const KEY = "ontong-demo:v1";
const SESSION_KEY = "ontong-demo:unlocked";
const empty: Root = { accounts: {}, currentId: null, unlocked: false };

function load(): Root {
  if (typeof window === "undefined") return empty;
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Root | null;
    return { ...(r ?? empty), unlocked: sessionStorage.getItem(SESSION_KEY) === "1" };
  } catch {
    return empty;
  }
}

function save(r: Root) {
  localStorage.setItem(KEY, JSON.stringify({ ...r, unlocked: false }));
  sessionStorage.setItem(SESSION_KEY, r.unlocked ? "1" : "0");
  window.dispatchEvent(new Event("ontong-store"));
}

let cache: { key: string; root: Root } | null = null;

function snapshot(): Root {
  const key = (localStorage.getItem(KEY) ?? "") + "|" + sessionStorage.getItem(SESSION_KEY);
  if (cache?.key !== key) cache = { key, root: load() };
  return cache.root;
}

function subscribe(cb: () => void) {
  window.addEventListener("ontong-store", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("ontong-store", cb);
    window.removeEventListener("storage", cb);
  };
}

export function useStore() {
  // 서버 렌더링 때는 null → ready=false
  const snap = useSyncExternalStore<Root | null>(subscribe, snapshot, () => null);
  const ready = snap !== null;
  const root = snap ?? empty;

  const account = root.currentId ? (root.accounts[root.currentId] ?? null) : null;

  const update = useCallback((fn: (r: Root) => Root) => {
    save(fn(load()));
  }, []);

  const updateAccount = useCallback(
    (fn: (a: Account) => Account) =>
      update((r) => {
        if (!r.currentId || !r.accounts[r.currentId]) return r;
        return { ...r, accounts: { ...r.accounts, [r.currentId]: fn(r.accounts[r.currentId]) } };
      }),
    [update],
  );

  const logEvent = useCallback(
    (name: string, detail?: string) =>
      updateAccount((a) => ({ ...a, events: [...a.events, { at: new Date().toISOString(), name, detail }].slice(-200) })),
    [updateAccount],
  );

  return {
    ready,
    account,
    unlocked: root.unlocked,
    accounts: root.accounts,
    /** 로그인: 같은 provider+이름이면 기존 계정, 없으면 새로 만든다 */
    login(acc: Omit<Account, "connections" | "consents" | "events" | "pin" | "biometric" | "prefs"> & { homeDong: string }) {
      update((r) => {
        const existing = r.accounts[acc.id];
        const { homeDong, ...rest } = acc;
        const a: Account = existing ?? {
          ...rest,
          pin: null,
          biometric: false,
          connections: [],
          consents: [],
          events: [],
          prefs: { baseDong: homeDong, maxKm: 3, likedTypes: [] },
        };
        return { ...r, accounts: { ...r.accounts, [a.id]: a }, currentId: a.id, unlocked: true };
      });
    },
    unlock: () => update((r) => ({ ...r, unlocked: true })),
    logout: () => update((r) => ({ ...r, currentId: null, unlocked: false })),
    withdraw: () =>
      update((r) => {
        if (!r.currentId) return r;
        const accounts = { ...r.accounts };
        delete accounts[r.currentId];
        return { accounts, currentId: null, unlocked: false };
      }),
    updateAccount,
    logEvent,
  };
}

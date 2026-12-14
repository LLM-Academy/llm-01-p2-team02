"use client";

/**
 * '홈 화면에 앱으로 설치' 도우미.
 * - 안드로이드 크롬 계열은 브라우저가 주는 설치 창(beforeinstallprompt)을 그대로 띄워요.
 * - 아이폰은 설치 창을 띄울 방법이 없어서 순서만 안내해요.
 * - 카카오톡 같은 앱 안 브라우저에서는 설치가 안 돼서, 휴대폰 기본 브라우저로 다시 열어요.
 */
import { useSyncExternalStore } from "react";

export type InstallEnv = "app" | "kakao" | "inapp" | "ios" | "android" | "pc";
interface PromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

const HIDE_KEY = "chg_install_hide";
let saved: PromptEvent | null = null;
let installed = false;
let hidden = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

if (typeof window !== "undefined") {
  try { hidden = localStorage.getItem(HIDE_KEY) === "1"; } catch { /* 저장소를 못 쓰면 매번 보여 줘요 */ }
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); saved = e as PromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { saved = null; installed = true; emit(); });
}

export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export function installEnv(): InstallEnv {
  const ua = navigator.userAgent;
  if (installed || window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return "app";
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/NAVER\(inapp|Instagram|FBAN|FBAV|\bLine\/|DaumApps|; wv\)/i.test(ua)) return "inapp";
  if (isIos()) return "ios";
  return /Android/.test(ua) ? "android" : "pc";
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const snap = () => `${installEnv()}|${saved ? 1 : 0}|${hidden ? 1 : 0}`;
/** 서버에서 그릴 때와 첫 화면에서는 null */
export function useInstall(): { env: InstallEnv; canPrompt: boolean; hidden: boolean } | null {
  const s = useSyncExternalStore(subscribe, snap, () => "");
  if (!s) return null;
  const [env, p, h] = s.split("|");
  return { env: env as InstallEnv, canPrompt: p === "1", hidden: h === "1" };
}

/** 홈의 설치 안내 줄을 이 기기에서 그만 보여요 */
export function hideInstall() {
  hidden = true;
  try { localStorage.setItem(HIDE_KEY, "1"); } catch { /* 저장 못 해도 지금은 닫혀요 */ }
  emit();
}

/** 브라우저의 설치 창을 띄워요. 설치했으면 true */
export async function promptInstall(): Promise<boolean> {
  const e = saved;
  if (!e) return false;
  saved = null; // 한 번만 쓸 수 있어요
  await e.prompt();
  const { outcome } = await e.userChoice;
  emit();
  return outcome === "accepted";
}

/**
 * 앱 안 브라우저 → 휴대폰 기본 브라우저. 방법이 없으면(아이폰의 다른 앱) false.
 * 카카오톡 주소(kakaotalk://)는 널리 쓰이지만 공식 보장은 없어서, 안드로이드는 intent로 열고 시트에 직접 여는 순서도 적어 둬요.
 */
export function openOutside(): boolean {
  const { host, origin } = window.location;
  if (/Android/.test(navigator.userAgent)) { window.location.href = `intent://${host}/#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`; return true; }
  if (installEnv() === "kakao") { window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(origin)}`; return true; }
  return false;
}

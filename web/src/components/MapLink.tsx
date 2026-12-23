"use client";

/**
 * 카카오맵으로 가는 링크 두 가지. 휴대폰이면 카카오맵 앱을 바로 열고, 앱이 없거나 PC면 웹으로 열어요.
 * 백엔드 브랜치(frontend/nextjs)의 merchant-map-buttons.tsx 를 옮겼어요.
 * - PlaceLink: 지도 보기. 앱 주소를 /api/place?format=json 으로 미리 받아 둬요(누른 순간 바로 넘겨야 브라우저가 막지 않아요).
 * - RouteLink: 길찾기. 고른 이동 수단(move)으로 열어요. 출발지(from)를 모르면 카카오맵이 지금 위치를 출발지로 잡아요.
 */
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { isIos } from "@/lib/install";
import { kakaoCourseUrl, kakaoRouteAppUrl, kakaoRouteUrl, placeLink, type Move, type PlaceHint } from "@/lib/mapLink";

/** 카카오맵 안드로이드 앱 이름(앱이 없으면 browser_fallback_url 로 웹을 열어요) */
const ANDROID_PKG = "net.daum.android.map";
/** 아이폰에서 앱이 안 열렸다고 보고 웹으로 넘어가는 시간 */
const IOS_WAIT_MS = 1500;

const phone = (): "android" | "ios" | null => (/Android/i.test(navigator.userAgent) ? "android" : isIos() ? "ios" : null);

/** 휴대폰이면 앱(app)을 열고 true. PC거나 앱 주소가 없으면 아무것도 안 하고 링크(웹 새 탭)를 그대로 써요 */
function openApp(e: MouseEvent<HTMLAnchorElement>, app: string | null | undefined, web: string) {
  const os = phone();
  if (!os || !app) return;
  e.preventDefault();
  const url = new URL(web, location.href).href;
  if (os === "android") {
    location.href = `intent://${app.slice("kakaomap://".length)}#Intent;scheme=kakaomap;package=${ANDROID_PKG};S.browser_fallback_url=${encodeURIComponent(url)};end`;
    return;
  }
  // 아이폰: 앱으로 넘어가면 화면이 가려져요. 그대로면 앱이 없다고 보고 웹으로 가요
  const t = setTimeout(() => { document.removeEventListener("visibilitychange", stop); if (!document.hidden) location.href = url; }, IOS_WAIT_MS);
  const stop = () => { if (document.hidden) { clearTimeout(t); document.removeEventListener("visibilitychange", stop); } };
  document.addEventListener("visibilitychange", stop);
  location.href = app;
}

type LinkProps = { name: string; className: string; onOpen?: () => void; children: ReactNode };

export function PlaceLink({ name, addr, lat, lng, dong, className, onOpen, children }: LinkProps & PlaceHint & { addr?: string }) {
  const href = placeLink(name, addr, { lat, lng, dong });
  const [to, setTo] = useState<{ href: string; web: string; app: string | null } | null>(null);
  useEffect(() => {
    if (!phone()) return;
    let off = false;
    fetch(`${href}&format=json`).then((r) => (r.ok ? r.json() : null)).then((t) => { if (!off && t) setTo({ href, web: t.web, app: t.app }); }).catch(() => {});
    return () => { off = true; };
  }, [href]);
  const hit = to?.href === href ? to : null;
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} 지도 보기`}
    onClick={(e) => { onOpen?.(); openApp(e, hit?.app, hit?.web ?? href); }}>{children}</a>;
}

export function RouteLink({ name, lat, lng, from, move = "walk", className, onOpen, children }: LinkProps & { lat: number; lng: number; from?: { lat: number; lng: number } | null; move?: Move }) {
  const href = kakaoRouteUrl(name, { lat, lng }, from, move);
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name}까지 길찾기`}
    onClick={(e) => { onOpen?.(); openApp(e, kakaoRouteAppUrl({ lat, lng }, from, move), href); }}>{children}</a>;
}

/** 코스 길찾기: 첫 장소 → (사이 장소 경유) → 마지막 장소.
 *  카카오맵 앱 주소는 경유지를 받지 못해서, 사이 장소가 있으면 휴대폰에서도 경유지가 들어가는 웹 길찾기로 열어요. */
export function CourseRouteLink({ stops, move = "walk", className, children }: { stops: { lat: number; lng: number; name: string }[]; move?: Move; className: string; children: ReactNode }) {
  if (stops.length < 2) return null;
  const first = stops[0], last = stops[stops.length - 1];
  const href = kakaoCourseUrl(stops, move);
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${first.name}에서 ${last.name}까지 코스 길찾기`}
    onClick={(e) => { if (stops.length === 2) openApp(e, kakaoRouteAppUrl(last, first, move), href); }}>{children}</a>;
}

'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { kakaoRouteAppUrl, kakaoRouteUrl, placeLink, type PlaceHint } from '@/lib/map-link';

type Props = { name: string; address: string; from?: { lat: number; lng: number } | null } & PlaceHint;

/** 카카오맵 안드로이드 앱 패키지 이름 (앱이 없으면 browser_fallback_url 로 웹을 연다) */
const KAKAOMAP_ANDROID = 'net.daum.android.map';

const platform = (): 'android' | 'ios' | 'other' => {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
};

/** 가게 상세의 '길찾기' / '지도 보기' 버튼.
 *  - 길찾기: 내 위치 -> 가게. 휴대폰이면 카카오맵 앱 길찾기(도보)를 바로 열고, 앱이 없거나 PC면 카카오맵 웹 길찾기. from 은 앱이 쓰는 위치(시연용 고정 위치를 켜면 고정 위치).
 *            위치를 모르면 카카오맵이 사용자의 현재 위치를 출발지로 잡는다.
 *            가게 좌표가 없으면 길찾기를 만들 수 없어 카카오 매장 상세(지도 보기와 같은 곳)로 보낸다. 거기서 길찾기를 누르면 된다.
 *  - 지도 보기: 휴대폰이면 카카오맵 앱을 바로 연다(kakaomap://place?id=…, 매장 상세가 없으면 좌표 핀).
 *              앱이 없거나 PC면 카카오맵 웹(매장 상세 → 좌표 핀 → 검색 결과 순, /api/place)으로 간다. */
export function MerchantMapButtons({ name, address, lat, lng, dong, from }: Props) {
  const place = placeLink(name, address, { lat, lng, dong });
  const route = kakaoRouteUrl(name, { lat, lng }, from) ?? place;

  // 휴대폰이면 화면이 열릴 때 앱 주소를 미리 받아 둔다. 누른 순간 바로 앱으로 넘겨야 브라우저가 막지 않는다.
  const [target, setTarget] = useState<{ web: string; app: string | null } | null>(null);
  useEffect(() => {
    if (platform() === 'other') return;
    let alive = true;
    fetch(`${place}&format=json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((t) => { if (alive && t) setTarget(t); })
      .catch(() => {});
    return () => { alive = false; };
  }, [place]);

  const routeApp = kakaoRouteAppUrl({ lat, lng }, from);

  /** 휴대폰이면 카카오맵 앱(app)을 바로 열고, 앱이 없으면 웹(web)으로. PC거나 앱 주소가 없으면 링크 그대로(웹 새 탭). */
  const openInApp = (e: MouseEvent<HTMLAnchorElement>, app: string | null | undefined, web: string) => {
    const os = platform();
    if (os === 'other' || !app) return;
    e.preventDefault();
    if (os === 'android') {
      // intent 주소: 앱이 있으면 앱, 없으면 크롬이 알아서 웹 주소로 보낸다.
      const rest = app.slice('kakaomap://'.length);
      location.href = `intent://${rest}#Intent;scheme=kakaomap;package=${KAKAOMAP_ANDROID};S.browser_fallback_url=${encodeURIComponent(new URL(web, location.href).href)};end`;
      return;
    }
    // 아이폰: 앱을 열어 보고, 1.5초 안에 화면이 안 넘어가면(앱 없음) 웹으로.
    const timer = setTimeout(() => { if (!document.hidden) location.href = web; }, 1500);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); }, { once: true });
    location.href = app;
  };

  return (
    <div className="row">
      <a className="btn route" href={route} target="_blank" rel="noopener noreferrer" onClick={(e) => openInApp(e, routeApp, route)} aria-label={`내 위치에서 ${name}까지 길찾기`}>길찾기</a>
      <a className="btn primary" href={place} target="_blank" rel="noopener noreferrer" onClick={(e) => target && openInApp(e, target.app, target.web)} aria-label={`${name} 지도 보기`}>지도 보기</a>
    </div>
  );
}

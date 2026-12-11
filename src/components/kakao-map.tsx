'use client';

import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '@/lib/use-location';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    kakao?: any;
  }
}

const JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
let sdkPromise: Promise<any> | null = null;

/** 카카오 지도 SDK 를 한 번만 불러온다. */
function loadKakao(key: string): Promise<any> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const done = () => window.kakao.maps.load(() => resolve(window.kakao));
    if (window.kakao?.maps) return done();
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    s.async = true;
    s.onload = done;
    s.onerror = () => {
      sdkPromise = null;
      reject(new Error('카카오 지도를 불러오지 못했습니다. JavaScript 키와 등록한 주소(http://localhost:3000)를 확인하세요.'));
    };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

type Props = { name: string; place: LatLng; me: LatLng | null };

/** 앱 안 지도: 가게 핀 + (위치를 알면) 내 위치 파란 점. 키가 없거나 실패하면 이유를 보여 준다. */
export function KakaoMap({ name, place, me }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!JS_KEY) return;
    let cancelled = false;
    loadKakao(JS_KEY)
      .then((kakao) => {
        if (cancelled || !box.current) return;
        const target = new kakao.maps.LatLng(place.lat, place.lng);
        const map = new kakao.maps.Map(box.current, { center: target, level: 4 });
        new kakao.maps.Marker({ map, position: target, title: name });
        if (me) {
          const here = new kakao.maps.LatLng(me.lat, me.lng);
          const dot = document.createElement('div');
          dot.className = 'me-dot';
          dot.title = '내 위치';
          new kakao.maps.CustomOverlay({ map, position: here, content: dot, yAnchor: 0.5, xAnchor: 0.5 });
          const bounds = new kakao.maps.LatLngBounds();
          bounds.extend(target);
          bounds.extend(here);
          map.setBounds(bounds, 60, 60, 60, 60);
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [name, place.lat, place.lng, me]);

  if (!JS_KEY) {
    return <div className="map-note">앱 안 지도는 .env.local 에 NEXT_PUBLIC_KAKAO_JS_KEY 를 넣고 서버를 다시 켜면 보입니다. (아래 버튼은 키 없이도 동작해요.)</div>;
  }
  if (error) return <div className="map-note">{error}</div>;
  return <div ref={box} className="map-box" aria-label={`${name} 위치 지도`} />;
}

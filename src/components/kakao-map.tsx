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

/** 확대해서 볼 때의 지도 레벨 (숫자가 작을수록 가깝게, 1~14) */
const CLOSE_LEVEL = 2;

/** 앱 안 지도: 가게 핀 + (위치를 알면) 내 위치 파란 점.
 *  +/- 확대 버튼과 '결제한 곳 / 내 위치 / 둘 다 보기' 버튼으로 원하는 곳을 크게 볼 수 있다.
 *  키가 없거나 실패하면 이유를 보여 준다. */
export function KakaoMap({ name, place, me }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const meRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1) 지도는 가게가 바뀔 때만 새로 만든다. (내 위치가 바뀌어도 확대 상태가 초기화되지 않게)
  useEffect(() => {
    if (!JS_KEY) return;
    let cancelled = false;
    loadKakao(JS_KEY)
      .then((kakao) => {
        if (cancelled || !box.current) return;
        const target = new kakao.maps.LatLng(place.lat, place.lng);
        const map = new kakao.maps.Map(box.current, { center: target, level: 4 });
        map.setZoomable(true);
        map.setDraggable(true);
        map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
        new kakao.maps.Marker({ map, position: target, title: name });
        mapRef.current = map;
        setReady(true);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      meRef.current?.setMap(null);
      meRef.current = null;
      mapRef.current = null;
      setReady(false);
    };
  }, [name, place.lat, place.lng]);

  // 2) 내 위치 파란 점: 위치가 바뀌면 점만 옮긴다. 처음 위치를 알게 되면 가게와 내 위치가 다 보이게 맞춘다.
  useEffect(() => {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!ready || !map || !kakao) return;
    if (!me) {
      meRef.current?.setMap(null);
      meRef.current = null;
      return;
    }
    const here = new kakao.maps.LatLng(me.lat, me.lng);
    if (meRef.current) {
      meRef.current.setPosition(here);
      return;
    }
    const dot = document.createElement('div');
    dot.className = 'me-dot';
    dot.title = '내 위치';
    meRef.current = new kakao.maps.CustomOverlay({ map, position: here, content: dot, yAnchor: 0.5, xAnchor: 0.5 });
    fitBoth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, me?.lat, me?.lng]);

  function zoomTo(p: LatLng) {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!kakao || !map) return;
    map.setLevel(CLOSE_LEVEL);
    map.panTo(new kakao.maps.LatLng(p.lat, p.lng));
  }

  function fitBoth() {
    const kakao = window.kakao;
    const map = mapRef.current;
    if (!kakao || !map) return;
    if (!me) return zoomTo(place);
    const bounds = new kakao.maps.LatLngBounds();
    bounds.extend(new kakao.maps.LatLng(place.lat, place.lng));
    bounds.extend(new kakao.maps.LatLng(me.lat, me.lng));
    map.setBounds(bounds, 60, 60, 60, 60);
  }

  if (!JS_KEY) {
    return <div className="map-note">앱 안 지도는 .env.local 에 NEXT_PUBLIC_KAKAO_JS_KEY 를 넣고 서버를 다시 켜면 보입니다. (아래 버튼은 키 없이도 동작해요.)</div>;
  }
  if (error) return <div className="map-note">{error}</div>;
  return (
    <>
      <div ref={box} className="map-box" aria-label={`${name} 위치 지도`} />
      <div className="map-focus" role="group" aria-label="지도 확대 위치">
        <button type="button" onClick={() => zoomTo(place)} disabled={!ready}>결제한 곳</button>
        <button type="button" onClick={() => me && zoomTo(me)} disabled={!ready || !me}>내 위치</button>
        <button type="button" onClick={fitBoth} disabled={!ready || !me}>둘 다 보기</button>
      </div>
    </>
  );
}

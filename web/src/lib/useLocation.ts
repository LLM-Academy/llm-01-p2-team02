'use client';

import { useCallback, useEffect, useRef, useState } from "react";

export type LatLng = { lat: number; lng: number };
export type LocationStatus = 'idle' | 'loading' | 'ok' | 'denied' | 'unavailable' | 'unsupported';

/** 예전 '시연용 고정 위치' 설정이 남아 있으면 지운다 */
const OLD_FIXED_KEY = 'chaenggyeosyu.fixedLocation';

/** 현재 위치 훅. 위치는 서버·DB 에 저장하지 않는다(AI 비서에는 가까운 가게를 찾을 때만 보낸다).
 *  - 허용을 거절하거나 실패하면 pos 는 null (화면은 동네 기준 추천으로 돌아간다). */
export function useLocation() {
  const [geo, setGeo] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');

  const watch = useRef<number | null>(null);
  const stop = () => { if (watch.current != null) { navigator.geolocation.clearWatch(watch.current); watch.current = null; } };
  /** 실시간 위치: 브라우저 위치 기능(와이파이·IP·GPS)으로 계속 따라가요. 움직이면 핀도 따라 움직여요 */
  const request = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setStatus("unsupported");
      return;
    }
    stop();
    setStatus("loading");
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        setGeo({ lat: p.coords.latitude, lng: p.coords.longitude });
        setStatus("ok");
      },
      (e) => setStatus(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, []);
  useEffect(() => () => stop(), []);

  useEffect(() => {
    localStorage.removeItem(OLD_FIXED_KEY);
    // 화면이 열리면 위치를 한 번 묻고 따라가기 시작한다(브라우저 위치 기능과 맞추는 일).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    request();
  }, [request]);

  return { pos: geo, status, retry: request };
}

'use client';

import { useCallback, useEffect, useRef, useState } from "react";

export type LatLng = { lat: number; lng: number };
export type LocationStatus = 'idle' | 'loading' | 'ok' | 'denied' | 'unavailable' | 'unsupported';

/** 시연용 고정 위치(대전광역시 서구 갈마로 160, KT인재개발원). 노트북은 GPS 가 없어 위치가 틀릴 수 있어서, 켜 두면 어디서 시연해도 결과가 같다. */
export const FIXED_LOCATION: LatLng & { label: string } = { lat: 36.3397, lng: 127.3705, label: 'KT인재개발원' };

export const FIXED_KEY = 'chaenggyeosyu.fixedLocation';

/** 현재 위치 훅. 위치는 서버·DB 에 저장하지 않는다(AI 비서에는 가까운 가게를 찾을 때만 보낸다).
 *  - fixed 가 켜져 있으면 FIXED_LOCATION 을 쓴다.
 *  - 허용을 거절하거나 실패하면 pos 는 null (화면은 동네 기준 추천으로 돌아간다). */
export function useLocation() {
  const [fixed, setFixedState] = useState(false);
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
    const saved = localStorage.getItem(FIXED_KEY) === '1';
    // 저장된 설정을 처음 한 번만 읽어 온다.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFixedState(saved);
    if (!saved) request();
  }, [request]);

  const setFixed = useCallback(
    (on: boolean) => {
      setFixedState(on);
      localStorage.setItem(FIXED_KEY, on ? "1" : "0");
      if (on) stop(); else request();
    },
    [request],
  );

  const pos: LatLng | null = fixed ? FIXED_LOCATION : geo;
  return { pos, fixed, setFixed, status, retry: request };
}

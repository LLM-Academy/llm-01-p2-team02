'use client';

import { useCallback, useEffect, useState } from 'react';

export type LatLng = { lat: number; lng: number };
export type LocationStatus = 'idle' | 'loading' | 'ok' | 'denied' | 'unavailable' | 'timeout' | 'unsupported';

/** 시연용 고정 위치(대전광역시 서구 갈마로 160, KT인재개발원). 노트북은 GPS 가 없어 위치가 틀릴 수 있어서, 켜 두면 어디서 시연해도 결과가 같다. */
export const FIXED_LOCATION: LatLng & { label: string } = { lat: 36.3397, lng: 127.3705, label: 'KT인재개발원(시연용 고정 위치)' };

const FIXED_KEY = 'chaenggyeosyu.fixedLocation';

/** 현재 위치 훅. 위치는 이 기기 안에서만 쓰고 서버·DB 에 저장하지 않는다.
 *  - fixed 가 켜져 있으면 FIXED_LOCATION 을 쓴다.
 *  - 허용을 거절하거나 실패하면 pos 는 null (화면은 동네 기준 추천으로 돌아간다). */
export function useLocation() {
  const [fixed, setFixedState] = useState(false);
  const [geo, setGeo] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');

  const request = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setStatus('unsupported');
      return;
    }
    setStatus('loading');
    const ok = (p: GeolocationPosition) => {
      setGeo({ lat: p.coords.latitude, lng: p.coords.longitude });
      setStatus('ok');
    };
    // 노트북은 GPS 가 없어서 '정밀 모드(enableHighAccuracy)'로 요청하면 시간 초과로 실패하기 쉽다.
    // 그래서 와이파이·IP 기반의 일반 모드로 먼저 요청하고, 시간 초과일 때만 정밀 모드로 한 번 더 시도한다.
    navigator.geolocation.getCurrentPosition(
      ok,
      (e) => {
        if (e.code === e.PERMISSION_DENIED) return setStatus('denied');
        if (e.code === e.TIMEOUT) {
          navigator.geolocation.getCurrentPosition(ok, () => setStatus('timeout'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
          return;
        }
        setStatus('unavailable');
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 },
    );
  }, []);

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
      localStorage.setItem(FIXED_KEY, on ? '1' : '0');
      if (!on) request();
    },
    [request],
  );

  const pos: LatLng | null = fixed ? FIXED_LOCATION : geo;
  return { pos, fixed, setFixed, status, retry: request };
}

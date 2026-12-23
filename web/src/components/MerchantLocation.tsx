"use client";

/** 가게 상세: 앱 안 지도(가게 + 내 위치 + 도보/차량 경로 선) · 이동 수단 탭 · 고정 위치 스위치 · 길찾기(휴대폰이면 카카오맵 앱).
 *  경로는 서버(/api/directions)가 TMAP 에 물어 와요. 한 번 받은 경로는 탭을 오가도 다시 묻지 않아요.
 *  백엔드 브랜치 merchant-location.tsx를 옮겼어요. */
import { useEffect, useState } from "react";
import { KakaoMap, type Pin } from "@/components/KakaoMap";
import { RouteLink } from "@/components/MapLink";
import { Icon } from "@/components/Icon";
import { fetchRoute, fmtDistance, fmtDuration, MOVE_LABEL, type Move, type Route } from "@/lib/directions";
import { useLocation, type LatLng } from "@/lib/useLocation";

const STATUS_TEXT = {
  idle: "",
  loading: "내 위치를 찾는 중이에요.",
  ok: "내 위치를 사용 중이에요.",
  denied: "위치 사용이 거절되었어요. 주소창 왼쪽 자물쇠에서 허용할 수 있어요.",
  unavailable: "내 위치를 알 수 없어요. 고정 위치를 켜 보세요.",
  unsupported: "이 브라우저는 위치 기능이 없어요.",
} as const;

const MOVES: Move[] = ["walk", "car"];
const LINE_COLOR: Record<Move, string> = { walk: "#1b6ef3", car: "#FF6B00" };

/** 출발·도착 좌표를 약 10m 단위로 묶은 열쇠. 실시간 위치가 조금 흔들려도 길을 다시 묻지 않게 해요 */
const keyOf = (mode: Move, a: LatLng, b: LatLng) => [mode, a.lat.toFixed(4), a.lng.toFixed(4), b.lat.toFixed(4), b.lng.toFixed(4)].join(",");

export function MerchantLocation({ id, name, lat, lng }: { id: string; name: string; lat?: number; lng?: number }) {
  const { pos, fixed, setFixed, status, retry } = useLocation();
  const [mode, setMode] = useState<Move>("walk");
  const [routes, setRoutes] = useState<Record<string, Route | "fail">>({});

  const place = lat != null && lng != null ? { lat, lng } : null;
  const key = place && pos ? keyOf(mode, pos, place) : null;
  const got = key ? routes[key] : undefined;
  const route = got && got !== "fail" ? got : null;

  useEffect(() => {
    if (!key || !place || !pos || routes[key]) return;
    const ctrl = new AbortController();
    fetchRoute(mode, [pos, place], ctrl.signal).then((r) => { if (!ctrl.signal.aborted) setRoutes((m) => ({ ...m, [key]: r ?? "fail" })); });
    return () => ctrl.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!place) return null;
  const pins: Pin[] = [{ id, lat: place.lat, lng: place.lng, label: name, kind: "alt", no: undefined }];
  if (pos) pins.push({ id: "me", lat: pos.lat, lng: pos.lng, label: "내 위치", kind: "me" });
  const sum = route ? null
    : !pos ? "내 위치를 알면 가게까지 가는 길을 보여 드려요."
    : !got ? "길을 찾는 중이에요."
    : "길을 찾지 못했어요. 아래 길찾기로 카카오맵에서 확인해 주세요.";

  return (
    <div className="mloc">
      <div className="mtabs" role="tablist" aria-label="이동 수단">
        {MOVES.map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{MOVE_LABEL[m]}</button>
        ))}
      </div>
      <p className="msum" aria-live="polite">
        {route ? <><b>{fmtDistance(route.m)} · {fmtDuration(route.s)}</b> <span>{MOVE_LABEL[mode]}, 내 위치에서</span></> : sum}
      </p>
      <KakaoMap pins={pins} selId={id} height={240} path={route?.path ?? null} color={LINE_COLOR[mode]} />
      <label className="mloc-t"><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /><span>고정 위치 사용 (KT인재개발원)</span></label>
      <p className="t3 xs">{fixed ? "고정 위치를 사용 중이에요." : STATUS_TEXT[status]}
        {!fixed && (status === "denied" || status === "unavailable") && <button type="button" className="lnk" onClick={retry}> 다시 시도</button>}</p>
      <div className="mloc-r"><RouteLink className="mapgo" name={name} lat={place.lat} lng={place.lng} from={pos} move={mode}><Icon n="route" s={18} /><span>길찾기</span><small>카카오맵</small></RouteLink></div>
    </div>
  );
}

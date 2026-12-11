"use client";

/** 가게 상세: 앱 안 지도(가게 + 내 위치) · 고정 위치 스위치 · 내 위치에서 길찾기. 백엔드 브랜치 merchant-location.tsx를 옮겼어요. */
import { KakaoMap, type Pin } from "@/components/KakaoMap";
import { kakaoRouteUrl } from "@/lib/mapLink";
import { useLocation } from "@/lib/useLocation";

const STATUS_TEXT = {
  idle: "",
  loading: "내 위치를 찾는 중이에요.",
  ok: "내 위치를 사용 중이에요.",
  denied: "위치 사용이 거절되었어요. 주소창 왼쪽 자물쇠에서 허용할 수 있어요.",
  unavailable: "내 위치를 알 수 없어요. 고정 위치를 켜 보세요.",
  unsupported: "이 브라우저는 위치 기능이 없어요.",
} as const;

export function MerchantLocation({ id, name, lat, lng }: { id: string; name: string; lat?: number; lng?: number }) {
  const { pos, fixed, setFixed, status, retry } = useLocation();
  if (lat == null || lng == null) return null;
  const pins: Pin[] = [{ id, lat, lng, label: name, kind: "alt", no: undefined }];
  if (pos) pins.push({ id: "me", lat: pos.lat, lng: pos.lng, label: "내 위치", kind: "me" });
  return (
    <div className="mloc">
      <KakaoMap pins={pins} selId={id} height={180} />
      <label className="mloc-t"><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /><span>고정 위치 사용 (KT인재개발원)</span></label>
      <p className="t3 xs">{fixed ? "고정 위치를 사용 중이에요." : STATUS_TEXT[status]}
        {!fixed && (status === "denied" || status === "unavailable") && <button type="button" className="lnk" onClick={retry}> 다시 시도</button>}</p>
      {pos && <a className="mapgo" style={{ width: "100%", margin: "8px 0 0" }} href={kakaoRouteUrl(pos, name, { lat, lng })} target="_blank" rel="noopener noreferrer">내 위치에서 길찾기<small>카카오맵</small></a>}
    </div>
  );
}

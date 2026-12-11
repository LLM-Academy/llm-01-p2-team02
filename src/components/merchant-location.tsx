'use client';

import { KakaoMap } from '@/components/kakao-map';
import { MerchantMapButtons } from '@/components/merchant-map-buttons';
import { useLocation } from '@/lib/use-location';

type Props = { name: string; address: string; lat?: number; lng?: number; dong?: string };

const STATUS_TEXT = {
  idle: '',
  loading: '내 위치를 찾는 중…',
  ok: '내 위치를 사용 중이에요.',
  denied: '위치 사용이 거절되어 동네 기준으로 보여 드려요. (주소창 왼쪽 자물쇠에서 허용할 수 있어요)',
  unavailable: '내 위치를 알 수 없어요. 윈도우 설정 > 개인정보 및 보안 > 위치에서 "위치 서비스"와 브라우저(Chrome/Edge) 위치 접근을 켜고 다시 시도하세요. 안 되면 고정 위치를 켜세요.',
  timeout: '위치를 찾는 데 시간이 너무 오래 걸려요. 와이파이에 연결돼 있는지 확인하고 다시 시도하거나 고정 위치를 켜세요.',
  unsupported: '이 브라우저는 위치 기능이 없어요.',
} as const;

/** 가게 상세: 지도(가게 + 내 위치) · 위치 고정 스위치 · 길찾기/지도 보기 버튼. */
export function MerchantLocation({ name, address, lat, lng, dong }: Props) {
  const { pos, fixed, setFixed, status, retry } = useLocation();
  const place = lat != null && lng != null ? { lat, lng } : null;
  const route = place && pos
    ? `https://map.kakao.com/link/from/${encodeURIComponent('내 위치')},${pos.lat},${pos.lng}/to/${encodeURIComponent(name)},${place.lat},${place.lng}`
    : null;

  return (
    <>
      {place ? <KakaoMap name={name} place={place} me={pos} /> : <div className="map-note">이 가게는 좌표가 없어 앱 안 지도를 보여 줄 수 없어요.</div>}

      <label className="toggle">
        <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
        <span>시연용 고정 위치 사용 (KT인재개발원)</span>
      </label>
      <p className="hint">
        {fixed ? '고정 위치를 사용 중이에요.' : STATUS_TEXT[status]}
        {!fixed && (status === 'denied' || status === 'unavailable' || status === 'timeout') && (
          <button type="button" className="link" onClick={retry}> 다시 시도</button>
        )}
      </p>

      <MerchantMapButtons name={name} address={address} lat={lat} lng={lng} dong={dong} />
      {route && (
        <a className="btn route" href={route} target="_blank" rel="noopener noreferrer">내 위치에서 길찾기</a>
      )}
    </>
  );
}

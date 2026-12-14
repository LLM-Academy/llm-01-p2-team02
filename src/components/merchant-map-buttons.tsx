import { kakaoRouteUrl, placeLink, type PlaceHint } from '@/lib/map-link';

type Props = { name: string; address: string; from?: { lat: number; lng: number } | null } & PlaceHint;

/** 가게 상세의 '길찾기' / '지도 보기' 버튼.
 *  - 길찾기: 내 위치 -> 가게 (카카오맵 길찾기). from 은 앱이 쓰는 위치(시연용 고정 위치를 켜면 고정 위치).
 *            위치를 모르면 카카오맵이 사용자의 현재 위치를 출발지로 잡는다.
 *            가게 좌표가 없으면 길찾기를 만들 수 없어 카카오 매장 상세(지도 보기와 같은 곳)로 보낸다. 거기서 길찾기를 누르면 된다.
 *  - 지도 보기: 카카오맵 매장 상세가 있으면 상세로, 없으면 우리 좌표 핀 지도(좌표가 없으면 검색 결과)로 (/api/place). */
export function MerchantMapButtons({ name, address, lat, lng, dong, from }: Props) {
  const place = placeLink(name, address, { lat, lng, dong });
  const route = kakaoRouteUrl(name, { lat, lng }, from) ?? place;
  return (
    <div className="row">
      <a className="btn route" href={route} target="_blank" rel="noopener noreferrer" aria-label={`내 위치에서 ${name}까지 길찾기`}>길찾기</a>
      <a className="btn primary" href={place} target="_blank" rel="noopener noreferrer" aria-label={`${name} 지도 보기`}>지도 보기</a>
    </div>
  );
}

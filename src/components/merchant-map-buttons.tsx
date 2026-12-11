import { placeLink, type PlaceHint } from '@/lib/map-link';

type Props = { name: string; address: string } & PlaceHint;

/** 가게 상세의 '길찾기' / '지도 보기' 버튼. 카카오맵으로 열고, 매장 상세가 있으면 상세 페이지로, 없으면 우리 좌표에 핀을 찍은 지도(좌표가 없으면 검색 결과)로 간다(/api/place).
 *  lat·lng·dong 은 merchants 표의 값을 그대로 넘기면 된다(없어도 동작은 한다). */
export function MerchantMapButtons({ name, address, lat, lng, dong }: Props) {
  const href = placeLink(name, address, { lat, lng, dong });
  return (
    <div className="row">
      <a className="btn" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} 길찾기`}>길찾기</a>
      <a className="btn primary" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} 지도 보기`}>지도 보기</a>
    </div>
  );
}

'use client';

import { buildMapQuery, buildMapUrl } from '@/lib/map-link';

type Props = { name: string; address: string };

/** 가게 상세의 '길찾기' / '지도 보기' 버튼. 둘 다 '가맹점명 + 주소' 검색 결과 지도로 연결한다(새 탭).
 *  네이버 지도로 연다(기존 결정 유지). 카카오맵으로 바꾸려면 아래 'naver'를 'kakao'로 고치면 된다. */
export function MerchantMapButtons({ name, address }: Props) {
  const url = buildMapUrl('naver', buildMapQuery(name, address));
  return (
    <div className="row">
      <a className="btn" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} 길찾기`}>길찾기</a>
      <a className="btn primary" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} 지도 보기`}>지도 보기</a>
    </div>
  );
}

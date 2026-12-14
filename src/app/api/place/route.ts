import { findPlaceUrl, kakaoMarkerUrl, kakaoSearchUrl } from '@/lib/kakao-place';

const num = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** GET /api/place?name=가게이름&address=주소[&lat=&lng=&dong=][&format=json]
 *  format=json 이면 이동하지 않고 { web, app } 주소만 돌려준다(app: 카카오맵 앱 주소 kakaomap://…).
 *  카카오맵 매장 상세 페이지로 보낸다. 상세가 없으면 (좌표가 있으면) 그 좌표에 핀을 찍은 지도로, 좌표도 없으면 검색 결과로 보낸다. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get('name') ?? '').trim().slice(0, 100);
  const address = (searchParams.get('address') ?? '').trim().slice(0, 200);
  if (!name) return new Response('name 이 필요합니다.', { status: 400 });
  let lat = num(searchParams.get('lat'));
  let lng = num(searchParams.get('lng'));
  if (lat === undefined || lng === undefined || lat < 33 || lat > 39 || lng < 124 || lng > 132) { lat = undefined; lng = undefined; }   // 한국 밖 좌표는 무시
  const dong = (searchParams.get('dong') ?? '').trim().slice(0, 20) || undefined;

  const place = await findPlaceUrl(name, address, { lat, lng, dong });
  // 보내는 곳은 카카오맵 주소 세 가지뿐이다(남이 만든 링크로 사용자를 보내는 일을 막는다).
  const to = place ?? (lat !== undefined && lng !== undefined ? kakaoMarkerUrl(name, lat, lng) : kakaoSearchUrl(name, address));
  if (searchParams.get('format') === 'json') {
    // 휴대폰에서 카카오맵 앱을 바로 열 때 쓰는 앱 주소. 매장 상세가 있으면 그 장소, 없으면 좌표 핀, 둘 다 없으면 null(웹으로 연다).
    const id = place ? /place\.map\.kakao\.com\/(\d+)/.exec(place)?.[1] : undefined;
    const app = id ? `kakaomap://place?id=${id}` : lat !== undefined && lng !== undefined ? `kakaomap://look?p=${lat},${lng}` : null;
    return Response.json({ web: to, app }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  }
  return Response.redirect(to, 302);
}

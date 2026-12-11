import { MerchantLocation } from '@/components/merchant-location';

type SearchParams = Promise<{ name?: string; address?: string; lat?: string; lng?: string; dong?: string }>;

const num = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** 가게 상세(임시). 목록 화면이 생기면 /merchant?name=&address=&lat=&lng=&dong= 로 이동시키면 된다(lat·lng·dong 은 merchant_places 뷰에 있다). */
export default async function MerchantPage({ searchParams }: { searchParams: SearchParams }) {
  const { name = '', address = '', lat, lng, dong } = await searchParams;
  return (
    <div className="placeholder">
      <h1>{name}</h1>
      <p className="desc">{address}</p>
      <MerchantLocation name={name} address={address} lat={num(lat)} lng={num(lng)} dong={dong} />
    </div>
  );
}

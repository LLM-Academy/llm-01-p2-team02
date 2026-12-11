import { MerchantMapButtons } from '@/components/merchant-map-buttons';

type SearchParams = Promise<{ name?: string; address?: string }>;

/** 가게 상세(임시). 목록 화면이 생기면 /merchant?name=...&address=... 로 이동시키면 된다. */
export default async function MerchantPage({ searchParams }: { searchParams: SearchParams }) {
  const { name = '', address = '' } = await searchParams;
  return (
    <div className="placeholder">
      <h1>{name}</h1>
      <p className="desc">{address}</p>
      <MerchantMapButtons name={name} address={address} />
    </div>
  );
}

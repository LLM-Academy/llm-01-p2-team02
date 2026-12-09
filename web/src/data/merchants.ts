import type { Category, Merchant, MerchantType } from "@/lib/types";

/**
 * ⚠️ 샘플 가맹점 데이터
 * PRD는 공공데이터포털 '대전광역시_온통대전 가맹점 정보'의 실제 가맹점을 쓰도록 정하고 있다.
 * 원본 CSV를 받으면 scripts/import-merchants.mjs 로 src/data/merchants.generated.json 을 만들고
 * 아래 SAMPLE_MERCHANTS 대신 그 파일을 쓰면 된다. 지금 이름·좌표는 시연용으로 지어낸 값이다.
 */

export const DONGS: { name: string; gu: string; lat: number; lng: number }[] = [
  { name: "둔산동", gu: "서구", lat: 36.3518, lng: 127.3785 },
  { name: "은행동", gu: "중구", lat: 36.3285, lng: 127.427 },
  { name: "대흥동", gu: "중구", lat: 36.326, lng: 127.421 },
  { name: "궁동", gu: "유성구", lat: 36.362, lng: 127.35 },
  { name: "봉명동", gu: "유성구", lat: 36.355, lng: 127.342 },
  { name: "관평동", gu: "유성구", lat: 36.427, lng: 127.39 },
  { name: "도마동", gu: "서구", lat: 36.318, lng: 127.378 },
  { name: "중리동", gu: "대덕구", lat: 36.36, lng: 127.425 },
];

type Template = { suffix: string; category: Category; industry: string; type: MerchantType; isOntong: boolean };

const TEMPLATES: Template[] = [
  { suffix: "국밥집", category: "음식", industry: "한식", type: "착한가격업소", isOntong: true },
  { suffix: "칼국수", category: "음식", industry: "한식", type: "골목형상점가", isOntong: true },
  { suffix: "분식", category: "음식", industry: "분식", type: "청년창업", isOntong: true },
  { suffix: "프랜차이즈 버거", category: "음식", industry: "패스트푸드", type: "일반", isOntong: false },
  { suffix: "로스터리 카페", category: "카페", industry: "커피전문점", type: "청년창업", isOntong: true },
  { suffix: "동네 베이커리", category: "카페", industry: "제과점", type: "골목형상점가", isOntong: true },
  { suffix: "대형 커피체인", category: "카페", industry: "커피전문점", type: "일반", isOntong: false },
  { suffix: "독립서점", category: "문화", industry: "서적", type: "청년창업", isOntong: true },
  { suffix: "소극장", category: "문화", industry: "공연", type: "일반", isOntong: true },
  { suffix: "멀티플렉스 영화관", category: "문화", industry: "영화관", type: "일반", isOntong: false },
  { suffix: "시장 옷가게", category: "쇼핑", industry: "의류", type: "전통시장", isOntong: true },
  { suffix: "생활잡화점", category: "쇼핑", industry: "잡화", type: "골목형상점가", isOntong: true },
  { suffix: "대형마트", category: "쇼핑", industry: "대형마트", type: "일반", isOntong: false },
  { suffix: "동네 미용실", category: "생활", industry: "미용", type: "착한가격업소", isOntong: true },
  { suffix: "세탁소", category: "생활", industry: "세탁", type: "착한가격업소", isOntong: true },
  { suffix: "약국", category: "생활", industry: "약국", type: "일반", isOntong: true },
];

function jitter(seed: number) {
  // 결정적 좌표 흔들기 (약 ±500m)
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 0.009;
}

export const SAMPLE_MERCHANTS: Merchant[] = DONGS.flatMap((dong, di) =>
  TEMPLATES.map((t, ti) => {
    const seed = di * 100 + ti;
    return {
      id: `m-${di}-${ti}`,
      name: `${dong.name.replace(/동$/, "")} ${t.suffix}`,
      category: t.category,
      industry: t.industry,
      dong: dong.name,
      address: `대전광역시 ${dong.gu} ${dong.name} (샘플 주소)`,
      lat: dong.lat + jitter(seed),
      lng: dong.lng + jitter(seed + 7),
      isOntong: t.isOntong,
      type: t.type,
    };
  }),
);

export const MERCHANTS = SAMPLE_MERCHANTS;
export const MERCHANT_BY_ID = new Map(MERCHANTS.map((m) => [m.id, m]));

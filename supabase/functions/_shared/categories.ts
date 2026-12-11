// 가맹점 업종 19개. DB 표 public.merchant_categories 와 같은 목록·순서.
// '전체'는 업종을 비워 두는 것이라 여기에 없다.

export const CATEGORIES = [
  { key: "hospital", label: "병원/약국" },
  { key: "mart", label: "슈퍼/마트" },
  { key: "sports", label: "스포츠/헬스" },
  { key: "beauty", label: "미용/뷰티/위생" },
  { key: "leisure", label: "레저" },
  { key: "academy", label: "학원/교육" },
  { key: "home", label: "주방/가전/인테리어" },
  { key: "stay", label: "숙박/캠핑" },
  { key: "culture", label: "도서/문화/공연" },
  { key: "restaurant", label: "일반음식점" },
  { key: "snack", label: "분식" },
  { key: "cafe", label: "카페/베이커리" },
  { key: "baby", label: "산모/육아" },
  { key: "fashion", label: "의류/잡화/안경" },
  { key: "car", label: "자동차/자전거" },
  { key: "gas", label: "주유소" },
  { key: "appliance", label: "가전/통신" },
  { key: "etc", label: "기타" },
  { key: "realty", label: "부동산" },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];

export function categoryLabel(key: string | null | undefined): string | null {
  return CATEGORIES.find((c) => c.key === key)?.label ?? null;
}

export const GU_LIST = ["동구", "중구", "서구", "유성구", "대덕구"] as const;
export type Gu = (typeof GU_LIST)[number];

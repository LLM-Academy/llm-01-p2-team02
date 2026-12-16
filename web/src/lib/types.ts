export type Category = "음식" | "카페" | "문화" | "쇼핑" | "생활";
export const CATEGORIES: Category[] = ["음식", "카페", "문화", "쇼핑", "생활"];

/** 가맹점 유형: 우대 요율 판단에 사용 */
export type MerchantType = "일반" | "골목형상점가" | "전통시장" | "청년창업" | "착한가격업소";

export type UserType = "일반 시민" | "복지대상자" | "청년";

export interface Merchant {
  id: string;
  name: string;
  category: Category;
  /** 공공데이터 원본 업종명 */
  industry: string;
  dong: string;
  address: string;
  lat: number;
  lng: number;
  isOntong: boolean;
  type: MerchantType;
}

export interface Transaction {
  id: string;
  /** ISO 날짜시간 */
  paidAt: string;
  merchantId: string;
  merchantName: string;
  industry: string;
  category: Category;
  amount: number;
  institutionId: string;
}

export interface DummyUser {
  id: string;
  label: string;
  userType: UserType;
  homeDong: string;
  ageGroup: string;
  transactions: Transaction[];
}

export interface Institution {
  id: string;
  name: string;
  kind: "지역화폐" | "카드사" | "은행";
}

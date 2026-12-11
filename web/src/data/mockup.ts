/**
 * 챙겼슈? 앱의 업종·분류표와 화면 타입. 결제·가맹점 데이터는 여기 없고 Supabase에서만 와요.
 * 사람 이름은 가명("한결 님")만 써요.
 * 캐시백률과 월 한도는 팀원이 만든 rules.ts 표에서 가져와요.
 */
import { CASHBACK_RULES } from "@/data/rules";

/** 큰 분류 5개 + 미분류 */
export type CatKey = "food" | "shop" | "culture" | "life" | "cafe" | "none";
export interface CatInfo { n: string; ic: string; col: string; place: string }
export const CAT: Record<CatKey, CatInfo> = {
  food: { n: "음식", ic: "food", col: "#FF6B00", place: "음식점" },
  shop: { n: "쇼핑", ic: "bag", col: "#FFA463", place: "가게" },
  culture: { n: "문화", ic: "ticket", col: "#4E5968", place: "문화 공간" },
  life: { n: "생활", ic: "box", col: "#8B95A1", place: "생활 가게" },
  cafe: { n: "카페", ic: "coffee", col: "#D1D6DB", place: "카페" },
  none: { n: "미분류", ic: "help", col: "#E5E8EB", place: "가게" },
};
export const CO: Exclude<CatKey, "none">[] = ["food", "shop", "culture", "life", "cafe"];

/** 업종 19개(사용자가 정한 순서) */
export const UP = [
  ["hospital", "병원/약국"], ["mart", "슈퍼/마트"], ["sports", "스포츠/헬스"], ["beauty", "미용/뷰티/위생"],
  ["leisure", "레저"], ["academy", "학원/교육"], ["home", "주방/가전/인테리어"], ["stay", "숙박/캠핑"],
  ["culture", "도서/문화/공연"], ["restaurant", "일반음식점"], ["snack", "분식"], ["cafe", "카페/베이커리"],
  ["baby", "산모/육아"], ["fashion", "의류/잡화/안경"], ["car", "자동차/자전거"], ["gas", "주유소"],
  ["appliance", "가전/통신"], ["etc", "기타"], ["realty", "부동산"],
] as const;
export type UpKey = (typeof UP)[number][0];
export const UPN = Object.fromEntries(UP) as Record<UpKey, string>;
/** 업종 → 큰 분류 */
export const U2C: Record<UpKey, CatKey> = {
  hospital: "life", mart: "shop", sports: "life", beauty: "life", leisure: "culture", academy: "life", home: "life",
  stay: "culture", culture: "culture", restaurant: "food", snack: "food", cafe: "cafe", baby: "shop", fashion: "shop",
  car: "life", gas: "life", appliance: "shop", etc: "life", realty: "life",
};
/** 챗봇 질문에서 업종을 찾는 낱말 */
export const KWU: Record<UpKey, RegExp> = {
  hospital: /병원|약국|의원|치과/, mart: /마트|슈퍼|시장|장보기/, sports: /헬스|운동|스포츠|볼링/,
  beauty: /미용|뷰티|헤어|네일|세탁|빨래/, leisure: /레저|놀거리|클라이밍|보드게임/, academy: /학원|교육|공부/,
  home: /주방|인테리어|생활용품|철물/, stay: /숙박|캠핑|호텔|숙소/, culture: /도서|서점|책|문화|공연|영화/,
  restaurant: /음식|식당|밥|맛집|한식|국밥/, snack: /분식|떡볶이|김밥/, cafe: /카페|커피|빵|베이커리|디저트/,
  baby: /육아|산모|아기|키즈/, fashion: /옷|의류|잡화|안경/, car: /자동차|자전거|카센터/, gas: /주유/,
  appliance: /통신|휴대폰|가전/, etc: /꽃집|사진관|기타/, realty: /부동산|중개/,
};

/** 결제 한 건. p: on=온통대전, card=다른 결제. mc: 근처에 같은 업종 가맹점이 있어 비교할 수 있음 */
export interface Tx {
  id: string; y: number; m: number; d: number; h: string; n: string; c: CatKey; u: UpKey;
  a: number; p: "on" | "card"; mc: boolean; x: string;
  /** Supabase 더미(hangyeol_transactions)에서 온 칸: 가게 위치, 가맹점 id, 받은·놓친 캐시백 */
  gu?: string; dong?: string | null; lat?: number; lng?: number; mid?: number; cbr?: number; cbm?: number; addr?: string; /** 배달 주문 앱(예: 배달의민족, 땡겨요). 없으면 매장 결제 */ app?: string;
}
// 결제 내역은 Supabase(hangyeol_transactions)에서만 가져와요. 앱 안에 만든 가상 결제는 없어요.

/** 일반 캐시백률·월 한도: 팀원 rules.ts의 현재 규칙(2026-11-16~12-31) */
export const RATE = CASHBACK_RULES[0].baseRate["일반 시민"];
export const LIMIT = CASHBACK_RULES[0].monthlyLimit;


export interface Place {
  id: string; n: string; c: CatKey; u: UpKey; t: string; d: number; r: number; fit: number; why: string; hrs: string; amt?: number;
  /** 백엔드 칸: 세부 종류, 대략 위치, 프랜차이즈, 착한가격업소, 주소 */
  sub?: string; approx?: boolean; fr?: boolean; good?: boolean; addr?: string; live?: boolean; lat?: number; lng?: number; dong?: string;
}
// 가맹점은 Supabase(merchants, recommend_alternatives)에서만 가져와요. 앱 안에 만든 가상 가게는 없어요.

export type NoticeKind = "benefit" | "limit" | "rec" | "report";
export interface Notice { id: string; k: NoticeKind; ic: string; t: string; b: string; time: string; today: boolean; go: string }
export const NK: Record<NoticeKind, string> = { benefit: "혜택", limit: "한도", rec: "추천", report: "리포트" };

export const SUG = ["내 주변 캐시백 높은 가게 알려줘.", "카페 가맹점 추천해 줘.", "이번 달 한도 얼마나 남았어?", "이번 달 소비 분석해 줘."];
export const GU = ["동구", "중구", "서구", "유성구", "대덕구"];
export const UT: [string, string][] = [
  ["일반 사용자", "일반 캐시백 13%가 적용돼요"],
  ["복지대상자", "우대 캐시백이 적용될 수 있어요"],
  ["청년", "청년 대상 혜택을 함께 안내해요"],
];

/** 결제한 가게의 위치: 가맹점과 이어진 결제는 가맹점의 구·동·좌표. 가맹점이 아닌 결제(백화점 등)는 위치가 없어 서구로 봐요(가정: 한결의 주 생활권 둔산동) */
export function txPlace(tx: Tx): { gu: string; dong: string | null; lat?: number; lng?: number } {
  return { gu: tx.gu ?? "서구", dong: tx.dong ?? null, lat: tx.lat, lng: tx.lng };
}

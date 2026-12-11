/**
 * 챙겼슈? 앱 시안(챙겼슈_앱시안.html)의 시연용 데이터.
 * 가게·결제·금액은 모두 가상이에요. 사람 이름은 가명("한결 님")만 써요.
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
  gu?: string; dong?: string | null; lat?: number; lng?: number; mid?: number; cbr?: number; cbm?: number;
}
const T = (id: string, d: number, h: string, n: string, c: CatKey, u: UpKey, a: number, p: "on" | "card", mc = 0, x = ""): Tx =>
  ({ id, y: 2026, m: 12, d, h, n, c, u, a, p, mc: !!mc, x });
export const TX0: Tx[] = [
  T("t1", 1, "21:30", "온라인 쇼핑몰", "shop", "etc", 29000, "card", 0, "온라인 결제"),
  T("t2", 1, "15:20", "궁동 옷가게", "shop", "fashion", 58000, "card", 1),
  T("t3", 1, "12:30", "유성 패밀리레스토랑", "food", "restaurant", 27000, "card", 0, "주변 대체 가맹점 없음"),
  T("t4", 1, "10:40", "봉명동 철물점", "life", "home", 11000, "card", 1),
  T("t5", 2, "20:10", "배달앱 주문", "food", "restaurant", 26000, "card", 0, "앱 결제"),
  T("t6", 2, "12:20", "어은동 국밥", "food", "restaurant", 9000, "on"),
  T("t7", 2, "08:50", "어은동 세탁소", "life", "beauty", 9900, "card", 1),
  T("t8", 3, "18:30", "하나로마트", "shop", "mart", 32000, "card", 1),
  T("t9", 3, "17:10", "유성 독립서점", "culture", "culture", 22000, "card", 1),
  T("t10", 3, "09:10", "궁동 카페", "cafe", "cafe", 4500, "card", 1),
  T("t11", 3, "08:40", "어은동 약국", "life", "hospital", 14500, "on"),
  T("t12", 4, "19:20", "봉명동 고깃집", "food", "restaurant", 46000, "card", 1),
  T("t13", 4, "17:05", "영화관 예매", "culture", "culture", 30000, "card", 0, "온라인 예매"),
  T("t14", 4, "12:10", "궁동 분식", "food", "snack", 12500, "card", 1),
  T("t15", 4, "08:30", "궁동 무인카페", "cafe", "cafe", 900, "card", 1),
  T("t16", 5, "16:40", "유성문화회관 카페", "cafe", "cafe", 20000, "card", 1),
  T("t17", 5, "14:00", "유성문화회관 공연", "culture", "culture", 18000, "on"),
  T("t18", 5, "13:20", "택시 앱 결제", "life", "etc", 9000, "card", 0, "앱 결제"),
];

/** 일반 캐시백률·월 한도: 팀원 rules.ts의 현재 규칙(2026-11-16~12-31) */
export const RATE = CASHBACK_RULES[0].baseRate["일반 시민"];
export const LIMIT = CASHBACK_RULES[0].monthlyLimit;

/** 7~11월 월 합계(시연용 가정 금액) */
export const MONTHS = [{ m: 7, v: 318400 }, { m: 8, v: 352900 }, { m: 9, v: 341200 }, { m: 10, v: 365800 }, { m: 11, v: 337500 }];
export const MONTHS_ON = [{ m: 7, v: 46200 }, { m: 8, v: 52800 }, { m: 9, v: 39500 }, { m: 10, v: 61300 }, { m: 11, v: 48700 }];

export interface Place {
  id: string; n: string; c: CatKey; u: UpKey; t: string; d: number; r: number; fit: number; why: string; hrs: string; amt?: number;
  /** 백엔드 칸: 세부 종류, 대략 위치, 프랜차이즈, 착한가격업소, 주소 */
  sub?: string; approx?: boolean; fr?: boolean; good?: boolean; addr?: string; live?: boolean; lat?: number; lng?: number; dong?: string;
}
/** 추천 가맹점(시연용 가상 가게) */
export const MER: Place[] = [
  { id: "m1", n: "어은동 국밥", c: "food", u: "restaurant", t: "일반음식점", d: 800, r: 13, fit: 96, why: "자주 가는 음식점과 같은 업종", hrs: "10:00~21:00" },
  { id: "m2", n: "궁동 개인카페", c: "cafe", u: "cafe", t: "카페/베이커리", d: 1200, r: 13, fit: 93, why: "이번 달 카페 결제 3건이 캐시백 없음", hrs: "08:00~22:00" },
  { id: "m3", n: "유성전통시장", c: "shop", u: "mart", t: "슈퍼/마트", d: 1500, r: 15, fit: 90, why: "우대 캐시백 15% 가맹점", hrs: "09:00~19:00" },
  { id: "m4", n: "어은동 분식", c: "food", u: "snack", t: "분식", d: 600, r: 13, fit: 84, why: "궁동·어은동 결제가 많아요", hrs: "11:00~20:30" },
  { id: "m5", n: "궁동 동네서점", c: "culture", u: "culture", t: "도서/문화/공연", d: 900, r: 13, fit: 78, why: "서점 결제와 같은 업종", hrs: "11:00~20:00" },
  { id: "m6", n: "봉명동 생활잡화", c: "life", u: "home", t: "주방/가전/인테리어", d: 1100, r: 13, fit: 70, why: "생활 결제가 꾸준해요", hrs: "10:00~21:00" },
  { id: "m7", n: "카페 유성점", c: "cafe", u: "cafe", t: "카페/베이커리", d: 300, r: 13, fit: 66, why: "자주 가는 카페와 가까워요", hrs: "08:00~22:00" },
  { id: "m8", n: "유성로스터스", c: "cafe", u: "cafe", t: "카페/베이커리", d: 800, r: 10, fit: 60, why: "카페 결제와 같은 업종", hrs: "09:00~21:00" },
];
const MP = (id: string, n: string, u: UpKey, d: number, r: number, hrs: string): Place =>
  ({ id, n, u, c: U2C[u], t: UPN[u], d, r, fit: 0, why: `${UPN[u]} 업종 온통대전 가맹점`, hrs });
/** 대체 가맹점 후보 전체(가상 가게 34곳). 업종마다 2곳 안팎 */
export const PL: Place[] = MER.concat([
  MP("p1", "궁동 약국", "hospital", 450, 13, "09:00~20:00"), MP("p2", "어은동 내과의원", "hospital", 800, 13, "09:00~18:00"),
  MP("p3", "궁동 동네마트", "mart", 400, 13, "08:00~23:00"),
  MP("p4", "궁동 헬스장", "sports", 500, 13, "06:00~23:00"), MP("p5", "유성 볼링장", "sports", 1100, 13, "10:00~24:00"),
  MP("p6", "어은동 빨래방", "beauty", 300, 13, "24시간"), MP("p7", "궁동 미용실", "beauty", 650, 13, "10:00~20:00"),
  MP("p8", "어은동 보드게임카페", "leisure", 700, 13, "13:00~24:00"), MP("p9", "유성 실내클라이밍", "leisure", 1200, 13, "12:00~23:00"),
  MP("p10", "궁동 영어학원", "academy", 600, 13, "14:00~22:00"), MP("p11", "어은동 피아노학원", "academy", 750, 13, "13:00~21:00"),
  MP("p12", "유성 주방용품점", "home", 800, 13, "10:00~20:00"),
  MP("p13", "유성 게스트하우스", "stay", 1300, 13, "체크인 15:00"), MP("p14", "갑천 캠핑장", "stay", 2400, 13, "09:00~18:00"),
  MP("p15", "어은동 소극장", "culture", 700, 13, "공연 시간별"),
  MP("p16", "궁동 한식당", "restaurant", 500, 13, "11:00~21:00"), { ...MP("p17", "유성전통시장 먹거리", "restaurant", 900, 15, "09:00~19:00"), good: true },
  MP("p18", "궁동 떡볶이", "snack", 350, 13, "11:00~21:00"),
  MP("p19", "어은동 카페", "cafe", 600, 13, "09:00~22:00"), MP("p20", "궁동 베이커리", "cafe", 450, 13, "08:00~21:00"),
  MP("p21", "궁동 아기용품점", "baby", 950, 13, "10:00~20:00"), MP("p22", "봉명동 키즈 옷가게", "baby", 1300, 13, "10:30~20:00"),
  MP("p23", "궁동 의류잡화", "fashion", 350, 13, "11:00~21:00"), MP("p24", "어은동 안경원", "fashion", 550, 13, "10:00~21:00"),
  MP("p25", "궁동 자전거 수리점", "car", 500, 13, "10:00~19:00"), MP("p26", "봉명동 카센터", "car", 1300, 13, "09:00~19:00"),
  MP("p27", "유성 셀프주유소", "gas", 1000, 13, "24시간"), MP("p28", "봉명동 주유소", "gas", 1600, 13, "06:00~24:00"),
  MP("p29", "궁동 휴대폰 대리점", "appliance", 450, 13, "10:00~21:00"), MP("p30", "유성 가전 매장", "appliance", 1200, 13, "10:00~21:00"),
  MP("p31", "어은동 꽃집", "etc", 400, 13, "09:00~20:00"), MP("p32", "궁동 사진관", "etc", 700, 13, "10:00~20:00"),
  MP("p33", "궁동 공인중개사무소", "realty", 550, 13, "09:00~19:00"), MP("p34", "어은동 부동산", "realty", 800, 13, "09:00~19:00"),
]);

export type NoticeKind = "benefit" | "limit" | "rec" | "report";
export interface Notice { id: string; k: NoticeKind; ic: string; t: string; b: string; time: string; today: boolean; go: string }
export const NT: Notice[] = [
  { id: "n1", k: "benefit", ic: "coins", t: "놓친 캐시백이 있어요.", b: "최근 카페 결제에서 2,600원을 더 받을 수 있었어요.", time: "방금 전", today: true, go: "/recommend/t16" },
  { id: "n2", k: "benefit", ic: "percent", t: "이번 달 캐시백 안내", b: "현재 적용되는 캐시백 혜택을 확인해 보세요.", time: "오전 10:00", today: true, go: "/benefit" },
  { id: "n3", k: "rec", ic: "pin", t: "자주 가는 곳 주변의 추천 가맹점", b: "최근 방문한 카페 주변에 추천 가맹점이 있어요.", time: "오전 9:00", today: true, go: "/assistant" },
  { id: "n4", k: "report", ic: "doc", t: "월간 소비 리포트가 준비됐어요.", b: "지난달 소비와 캐시백 현황을 확인해 보세요.", time: "12월 1일", today: false, go: "/report" },
];
export const NK: Record<NoticeKind, string> = { benefit: "혜택", limit: "한도", rec: "추천", report: "리포트" };

export const SUG = ["내 주변 캐시백 높은 가게 알려줘.", "카페 가맹점 추천해 줘.", "이번 달 한도 얼마나 남았어?", "이번 달 소비 분석해 줘."];
export const GU = ["동구", "중구", "서구", "유성구", "대덕구"];
export const UT: [string, string][] = [
  ["일반 사용자", "일반 캐시백 13%가 적용돼요"],
  ["복지대상자", "우대 캐시백이 적용될 수 있어요"],
  ["청년", "청년 대상 혜택을 함께 안내해요"],
];

/** 파일 업로드 "예시 파일로 해 보기"에 쓰는 CSV */
export const SAMPLE_CSV =
  "결제일,가맹점명,금액,결제수단\n2026-11-28 18:20,궁동 카페,4800,신용카드\n2026-11-27 12:10,어은동 국밥,9000,온통대전\n2026-11-25 19:40,봉명동 꽃집,15000,신용카드\n2026-11-22 15:05,유성 독립서점,18000,신용카드\n2026-11-20 18:30,하나로마트,27500,신용카드\n2026-11-18 08:50,어은동 세탁소,8000,온통대전\n2026-12-05 16:40,유성문화회관 카페,20000,신용카드\n";

/** 결제한 가게의 위치(시연용 결제라서 가게 이름의 동으로 정해요, 가정). 동 중심 좌표는 대략값이에요. */
const DONG_PT: Record<string, [number, number]> = {
  궁동: [36.362, 127.35], 어은동: [36.3668, 127.3586], 봉명동: [36.355, 127.342],
};
export function txPlace(tx: Tx): { gu: string; dong: string | null; lat?: number; lng?: number } {
  if (tx.gu) return { gu: tx.gu, dong: tx.dong ?? null, lat: tx.lat, lng: tx.lng };
  const dong = Object.keys(DONG_PT).find((d) => tx.n.startsWith(d)) ?? null;
  const [lat, lng] = DONG_PT[dong ?? "봉명동"];
  return { gu: "유성구", dong, lat, lng };
}

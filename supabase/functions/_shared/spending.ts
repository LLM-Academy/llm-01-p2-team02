// 사용자 결제 내역 요약 (소비 패턴 분석용).
// 결제 내역은 DB(transactions) 또는 앱이 보낸 예시 내역에서 온다. 지금은 금융 연동 전이라 모두 예시 데이터다.

import { CATEGORIES, categoryLabel, type CategoryKey } from "./categories.ts";
import { rateFor, ruleFor, type UserType } from "./cashback.ts";

export interface Payment {
  date: string; // YYYY-MM-DD 또는 ISO 날짜
  merchant: string;
  amount: number; // 원
  category?: string | null; // 업종 키 또는 한글 업종 이름. 없으면 가게 이름으로 분류
  paid_with_ontong?: boolean | null; // 온통대전으로 결제했는지. 모르면 null
}

// 가게 이름 낱말로 업종 추정 (시안 web/ 의 분류 규칙과 같은 방향). 앞에 있는 규칙이 먼저 적용된다.
const NAME_RULES: [CategoryKey | "online", RegExp][] = [
  ["online", /온라인|쇼핑몰|배달앱|앱 결제|택시|인터넷|네이버페이|쿠팡/],
  ["leisure", /골프|노래|PC방|피시방|당구|클라이밍|레저|보드게임|볼링/],
  ["cafe", /카페|까페|커피|로스터|베이커리|제과|빵|디저트|빙수|아이스크림/],
  ["snack", /분식|김밥|떡볶이|순대|토스트/],
  ["restaurant", /국밥|식당|치킨|고기|반점|버거|피자|족발|냉면|횟집|레스토랑|칼국수|짜장|짬뽕|초밥|돈까스/],
  ["mart", /마트|슈퍼|편의점|시장|씨유|CU|GS25|세븐일레븐|이마트/],
  ["hospital", /약국|병원|의원|치과|한의원/],
  ["beauty", /미용|헤어|네일|세탁|빨래|목욕|화장품/],
  ["sports", /헬스|피트니스|요가|필라테스|수영|태권도/],
  ["academy", /학원|교습|스터디/],
  ["home", /철물|인테리어|가구|주방|생활잡화|생활용품|다이소/],
  ["stay", /호텔|모텔|펜션|캠핑|게스트하우스|숙박/],
  ["culture", /서점|문고|도서|영화|공연|극장|문화/],
  ["baby", /육아|유아|키즈|산모|베이비/],
  ["fashion", /옷|의류|잡화|신발|안경|가방/],
  ["car", /자동차|카센터|정비|자전거|세차/],
  ["gas", /주유|충전소/],
  ["appliance", /통신|휴대폰|전자|가전/],
  ["realty", /부동산|공인중개/],
];

/** 업종 키 또는 'online'(온라인·앱 결제: 대체 가맹점 비교 대상 아님) 또는 'etc'. */
export function classifyPayment(p: Payment): CategoryKey | "online" {
  const c = (p.category ?? "").trim();
  if (c) {
    const byKey = CATEGORIES.find((x) => x.key === c);
    if (byKey) return byKey.key;
    const byLabel = CATEGORIES.find((x) => x.label === c || x.label.split("/").includes(c));
    if (byLabel) return byLabel.key;
  }
  for (const [key, re] of NAME_RULES) if (re.test(p.merchant)) return key;
  return "etc";
}

export interface SpendingSummary {
  source: string;
  is_sample: boolean;
  period: { from: string; to: string } | null;
  payment_count: number;
  total_krw: number;
  by_category: { category: string; amount_krw: number; count: number; share_percent: number }[];
  frequent_merchants: { name: string; category: string; count: number; amount_krw: number }[];
  ontong: { known: boolean; amount_krw: number; share_percent: number };
  missed_cashback_estimate_krw: number | null;
  notes: string[];
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

export function summarizeSpending(
  payments: Payment[],
  userType: UserType,
  opts: { source: string; isSample: boolean },
): SpendingSummary {
  const rows = payments.filter((p) => Number.isFinite(p.amount) && p.amount > 0);
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const label = (k: CategoryKey | "online") => (k === "online" ? "온라인·앱 결제" : categoryLabel(k) ?? "기타");

  const byCat = new Map<string, { amount: number; count: number }>();
  const byMerchant = new Map<string, { category: string; count: number; amount: number }>();
  for (const p of rows) {
    const cat = label(classifyPayment(p));
    const c = byCat.get(cat) ?? { amount: 0, count: 0 };
    c.amount += p.amount;
    c.count += 1;
    byCat.set(cat, c);
    const name = p.merchant.trim();
    const m = byMerchant.get(name) ?? { category: cat, count: 0, amount: 0 };
    m.count += 1;
    m.amount += p.amount;
    byMerchant.set(name, m);
  }

  const known = rows.filter((p) => typeof p.paid_with_ontong === "boolean");
  const ontongAmount = known.filter((p) => p.paid_with_ontong).reduce((s, p) => s + p.amount, 0);
  // 놓친 예상 캐시백: 온통대전이 아닌 결제 중 온라인·앱 결제를 뺀 금액 × 기본 요율 (가맹점 여부는 확인하지 않은 상한값)
  const { rule } = ruleFor();
  const missedBase = known
    .filter((p) => !p.paid_with_ontong && classifyPayment(p) !== "online")
    .reduce((s, p) => s + p.amount, 0);

  const dates = rows.map((p) => p.date.slice(0, 10)).sort();
  const notes = [
    "놓친 예상 캐시백은 온통대전이 아닌 오프라인 결제에 기본 요율을 적용한 최대 예상치이며 지급된 돈이 아님",
  ];
  if (opts.isSample) notes.push("예시 데이터임을 답에 밝힐 것");
  if (known.length < rows.length) notes.push("일부 결제는 결제 수단을 알 수 없어 온통대전 비율 계산에서 뺐음");

  return {
    source: opts.source,
    is_sample: opts.isSample,
    period: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
    payment_count: rows.length,
    total_krw: total,
    by_category: [...byCat.entries()]
      .map(([category, v]) => ({ category, amount_krw: v.amount, count: v.count, share_percent: pct(v.amount, total) }))
      .sort((a, b) => b.amount_krw - a.amount_krw),
    frequent_merchants: [...byMerchant.entries()]
      .map(([name, v]) => ({ name, category: v.category, count: v.count, amount_krw: v.amount }))
      .sort((a, b) => b.count - a.count || b.amount_krw - a.amount_krw)
      .slice(0, 5),
    ontong: { known: known.length > 0, amount_krw: ontongAmount, share_percent: pct(ontongAmount, known.reduce((s, p) => s + p.amount, 0)) },
    missed_cashback_estimate_krw: known.length > 0 ? Math.floor(Math.min(missedBase, rule.monthlyLimit) * rateFor(rule, userType, false)) : null,
    notes,
  };
}

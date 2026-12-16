// AI 비서 첫 화면의 추천 질문. 퍼소나(일반 시민·청년·복지대상자)와 사용자 상태(결제 내역·위치·시간대)로 고른다.
// Claude 를 부르지 않는 규칙이라 빠르고 비용이 들지 않는다. 버튼을 누르면 message 를 그대로 비서에게 보낸다.

import type { UserType } from "../_shared/cashback.ts";
import type { SpendingAnalysis } from "../_shared/spending.ts";

export interface Suggestion {
  label: string; // 버튼에 보이는 글
  message: string; // 눌렀을 때 비서에게 보내는 질문
}

export interface SuggestionInput {
  userType: UserType;
  hasLocation: boolean;
  spending: SpendingAnalysis | null; // 소비 분석(spending_analysis). 못 불러오면 null
  hourKst: number; // 0~23
}

const MAX = 6;

/** 받침에 맞춰 은/는을 붙인다. 한글로 끝나지 않으면(예: GS25) '은(는)' */
function withTopic(word: string): string {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return `${word}은(는)`;
  return `${word}${code % 28 ? "은" : "는"}`;
}

/** 자주 간 가게(3번 이상) 중 아직 온통대전으로 다 내지 않은 곳: 대체 가맹점을 물어볼 만한 곳 */
function frequentPlace(s: SpendingAnalysis | null) {
  return s?.repeats?.find((m) => !m.always_paid_with_ontong) ?? null;
}

export function buildSuggestions(input: SuggestionInput): { greeting: string; suggestions: Suggestion[] } {
  const out: Suggestion[] = [];
  const add = (label: string, message = label) => {
    if (out.length < MAX && !out.some((s) => s.label === label)) out.push({ label, message });
  };
  const hasSpending = Boolean(input.spending?.has_data && (input.spending.payment_count ?? 0) > 0);
  const fav = frequentPlace(input.spending);

  // 1. 내 소비: 결제 내역이 있으면 분석·대체 가게, 없으면 연결 방법
  if (hasSpending) {
    add("내 소비 패턴 분석", "이번 달 내 소비 패턴 분석해 줘");
    if (fav) {
      const word = fav.category_key === "cafe" ? "카페" : fav.merchant_name;
      add(`자주 가던 ${withTopic(word)} 어디로 대체해?`, `자주 가던 ${fav.merchant_name} 대신 갈 만한 온통대전 가맹점 알려줘`);
    }
  } else {
    add("결제 내역은 어떻게 연결해?", "내 결제 내역은 어떻게 연결해?");
  }

  // 2. 퍼소나별 질문
  if (input.userType === "복지대상자") {
    add("복지대상자 우대 캐시백 받으려면?", "복지대상자 우대 캐시백은 얼마고, 받으려면 뭘 해야 해?");
  } else if (input.userType === "청년") {
    add("청년이 받을 수 있는 혜택은?", "청년이 온통대전으로 받을 수 있는 혜택 알려줘");
  }

  // 3. 위치·시간대
  if (input.hasLocation) {
    const h = input.hourKst;
    if (h >= 11 && h < 14) add("근처 점심 먹을 가맹점", "근처에서 점심 먹을 만한 온통대전 가맹점 추천해 줘");
    else if (h >= 17 && h < 21) add("근처 저녁 먹을 가맹점", "근처에서 저녁 먹을 만한 온통대전 가맹점 추천해 줘");
    else add("내 주변 캐시백 높은 가게", "내 주변에서 캐시백 많이 주는 가맹점 알려줘");
  }

  // 4. 누구에게나 필요한 기본 질문
  add("이 앱은 어떻게 쓰나요?");
  add("온통대전 충전 방법", "온통대전 충전은 어떻게 해?");
  if (hasSpending && (input.spending?.cashback?.missed_krw ?? 0) > 0) {
    add("놓친 캐시백이 얼마야?", "이번 달 놓친 캐시백이 얼마인지 알려줘");
  }
  add("캐시백 계산해 줘", "2만 원 결제하면 캐시백 얼마 받아?");

  const greeting = hasSpending
    ? "무엇을 챙겨드릴까요? 내 소비 내역으로 맞춤 가맹점과 놓친 캐시백을 찾아 드릴게요."
    : "무엇을 챙겨드릴까요? 소비 내역 분석부터 가맹점 찾기까지 물어보세요.";
  return { greeting, suggestions: out };
}

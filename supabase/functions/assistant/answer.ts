// 질문 하나에 답을 만드는 부분. 서버(index.ts)와 골든셋 채점(evals/assistant/run.ts)이 같은 코드를 쓴다.
// 사용자 확인·하루 질문 수·대화 저장은 index.ts 가 맡고, 여기서는 Claude 호출과 답 정리만 한다.

import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { kstDate, type UserType } from "../_shared/cashback.ts";
import { loadSpendingAnalysis, loadSpendingPreferences, type SpendingAnalysis, type SpendingPreferences } from "../_shared/spending.ts";
import type { LatLng } from "../_shared/merchants.ts";
import { loadCurrentCourse } from "../_shared/course.ts";
import { MEAL_ROUTE_BUTTON, needsMealRouteButton, pickQuestions, wantsCourse } from "./course_intent.ts";
import { SKILL_TEXT } from "./skill_text.ts";
import { createTools, type CourseCard, type Evidence, type PlaceCard } from "./tools.ts";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** 챗봇 모델. 비밀값 ASSISTANT_MODEL 로 바꿀 수 있다 */
export const DEFAULT_MODEL = Deno.env.get("ASSISTANT_MODEL") ?? "claude-haiku-5-5";
export const DEFAULT_EFFORT = (Deno.env.get("ASSISTANT_EFFORT") ?? "medium") as Effort;
const MAX_ITERATIONS = 6; // 한 질문에 Claude 를 부르는 최대 횟수


export const REFUSAL_ANSWER = "이 질문에는 답하기 어려워요. 온통대전 가맹점이나 캐시백에 대해 물어봐 주세요.";
export const FORMAT_ERROR_ANSWER = "답을 정리하지 못했어요. 질문을 조금 바꿔서 다시 물어봐 주세요.";

// Claude 가 돌려줄 최종 답의 모양: 답 글 + 이어서 물어볼 만한 질문
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", description: "사용자에게 보여 줄 답 글. 답변 형식 지침을 그대로 따른다. 목록은 항목마다 줄을 바꾼다(\\n)" },
    next_questions: {
      type: "array",
      items: { type: "string" },
      description: "이 답에 이어서 사용자가 누를 만한 질문 3개. '이어질 질문' 지침을 따른다. 알맞은 것이 없으면 빈 배열",
    },
  },
  required: ["answer", "next_questions"],
  additionalProperties: false,
};
const NEXT_MAX = 3;
const AnswerShape = z.object({ answer: z.string(), next_questions: z.array(z.string()) });

/**
 * 답에 줄바꿈이 하나도 없는데 목록이 한 줄에 이어 붙어 있으면 줄을 나눈다.
 * Haiku 가 가끔 "1. … 2. …"나 "· … · …"를 한 줄로 써서 화면에서 읽기 어려워지는 것을 막는 안전장치.
 * 예: "코스예요. 1. 점심 … 2. 카페 …" → "코스예요.\n1. 점심 …\n2. 카페 …"
 */
export function splitListLines(answer: string): string {
  if (answer.includes("\n")) return answer;
  let out = answer;
  // 번호 목록이면 번호 앞에서만 나눈다(줄 안의 "점심 · 가게"는 그대로). 번호 앞 " · " 구분자는 지운다.
  if (/(^|\s)1\.\s/.test(out) && /\s2\.\s/.test(out)) out = out.replace(/\s*(?:·\s*)?\s(?=[1-9]\.\s)/g, "\n");
  else if ((out.match(/\s·\s/g) ?? []).length >= 2) out = out.replace(/\s+·\s+/g, "\n· ");
  return out;
}

/** 이어질 질문이 비었을 때 쓰는 기본 질문. 코스면 코스에 이어지게 */
export function defaultNext(cards: PlaceCard[], isCourse: boolean): string[] {
  const won = (c: PlaceCard) => (c.category_key === "cafe" ? "1만 원" : "3만 원");
  const first = cards[0], last = cards[cards.length - 1];
  const L = [`${first.name} ${won(first)} 쓰면 캐시백은?`];
  if (isCourse) {
    L.push("카페 빼고 점심·저녁만 짜 줘");
    if (last !== first) L.push(`${last.name} ${won(last)} 쓰면 캐시백은?`);
  } else if (cards[1]) {
    L.push(`${cards[1].name} ${won(cards[1])} 쓰면 캐시백은?`);
  }
  return L;
}

/**
 * 계산·가맹점 확인 답에서 누구나 아는 결제 방법 설명을 지운다(지침으로도 막지만 Haiku 가 가끔 넣는다).
 * 예: "20,000원을 온통대전으로 결제하면 …" → "20,000원을 쓰면 …", "온통대전 카드로 결제해야 캐시백이 붙어요." → 문장째 삭제
 * 소비 분석("250,000원을 온통대전으로 결제해서 17.6%")에는 쓰지 않는다.
 */
export function dropObviousPayment(answer: string): string {
  const OBLIGE = /결제해야\s?캐시백|결제했을 때 기준|결제 기준이며|결제할 때만 캐시백/;
  return answer.split("\n").map((line) => line
    .split(/(?<=[.!?])\s+/)
    .filter((sent) => !OBLIGE.test(sent))
    .join(" ")
    .replace(/([을를])\s?온통대전\s?(?:카드\s?)?(?:으로|로)\s?(?:결제하면|쓰면)/g, "$1 쓰면")
    .replace(/온통대전\s?(?:카드\s?)?(?:으로|로)\s?(?:결제하면|쓰면)\s?/g, "")
    .trim()).filter(Boolean).join("\n");
}

/** 묻지 않은 영업시간·메뉴·가격 같은 정보가 "자료에 없어요"라고 덧붙인 문장을 뺀다.
 *  사용자가 그것을 물었으면(예: "몇 시까지 해? 맛있어?") 그대로 둔다. */
const UNASKED_TOPIC = /영업\s?시간|메뉴|가격|주차|맛|후기|평점|예약|전화/;
const ASKED_TOPIC = /영업|몇\s?시|문\s?(열|닫)|메뉴|가격|얼마짜리|주차|맛|후기|평점|예약|전화/;
const NO_DATA = /(자료|정보|데이터)[^.!?]*(없|모르)|확인하지 못|지도에서 확인|직접 확인/;
/** 그 말 뒤에 홀로 남는 "지도에서 확인해 주세요." 같은 문장 */
const CHECK_ELSEWHERE = /^(자세한 (건|내용은) )?(지도|가게|매장|카카오맵|네이버)[^.!?]{0,15}(확인|문의)해\s?주세요[.!]?$/;
export function dropUnaskedInfo(answer: string, question: string): string {
  if (ASKED_TOPIC.test(question)) return answer;
  return answer.split("\n").map((line) => line
    .split(/(?<=[.!?])\s+/)
    .filter((sent) => !(UNASKED_TOPIC.test(sent) && NO_DATA.test(sent)) && !CHECK_ELSEWHERE.test(sent.trim()))
    .join(" ")
    .trim()).filter(Boolean).join("\n");
}

/** 지도·카드로 보여 주는 답(가게 추천·코스)을 만드는 도구 */
const MAP_TOOLS = new Set(["plan_course", "edit_course", "suggest_course_options", "recommend_alternative_merchants", "recommend_near_place", "recommend_for_me", "find_nearby_merchants"]);

/** 답의 첫 줄(목록이 아닌 첫 문장 줄). 없으면 답 전체 */
export function headlineOf(answer: string): string {
  const lines = answer.split("\n").map((l) => l.trim()).filter(Boolean);
  const head = lines.find((l) => !/^(·|-|•|\d+\.)\s?/.test(l));
  return head ?? answer;
}

/** 최종 답(JSON)을 읽는다. 중간에 잘려 JSON 이 깨졌으면 null */
export function readAnswer(text: string, asked: string[]): { answer: string; next: string[] } | null {
  try {
    const out = AnswerShape.parse(JSON.parse(text));
    const key = (s: string) => s.replace(/[\s?.!~]/g, "");
    const seen = new Set(asked.map(key)); // 이미 한 질문은 다시 권하지 않는다
    const next: string[] = [];
    // 답에 없는 영어 소문자 낱말이 섞인 질문은 뺀다(예: "카페만 more 추천해 줘". 가게 이름의 영어는 답에 있어서 남는다)
    const strayEnglish = (q: string) => (q.match(/[a-z]{2,}/g) ?? []).some((w) => !out.answer.toLowerCase().includes(w));
    for (const q of out.next_questions.map((s) => s.trim())) {
      if (!q || q.length > 60 || seen.has(key(q)) || next.length >= NEXT_MAX || strayEnglish(q)) continue;
      seen.add(key(q));
      next.push(q);
    }
    return { answer: splitListLines(out.answer.trim()), next };
  } catch {
    return null;
  }
}

/** 도구를 부르기 전에 "확인해 볼게요"처럼 할 일만 예고하고 끝난 짧은 답인지 */
export function isPromiseOnly(answer: string): boolean {
  const a = answer.trim();
  if (/주시면|주세요|하시면/.test(a)) return false; // "동네를 알려 주시면 찾아 드릴게요"처럼 되묻는 답은 정상
  return a.length > 0 && a.length <= 80 && /(볼|드릴|할|찾아볼|알아볼|살펴볼|정리할|확인할)게요[.!~]?$/.test(a);
}

/** 사용자 토큰으로 소비 분석·취향을 한 번씩만 불러오는 함수 */
export function spendingLoaders(token: string, userType: UserType) {
  const spendingCache = new Map<string, Promise<SpendingAnalysis | null>>();
  const loadSpending = (month?: string | null) => {
    const key = month ?? "";
    if (!spendingCache.has(key)) spendingCache.set(key, loadSpendingAnalysis(token, userType, month));
    return spendingCache.get(key)!;
  };
  let prefCache: Promise<SpendingPreferences | null> | null = null;
  const loadPreferences = () => (prefCache ??= loadSpendingPreferences(token));
  return { loadSpending, loadPreferences };
}

/** 앱이 다시 보내는 지금 코스: 출발점과 가게 번호만. 가게 정보는 DB 에서 다시 읽는다 */
export interface CourseState {
  start: { name: string; lat: number; lng: number };
  stops: { slot: string; place_id: number }[];
}

export interface AnswerInput {
  anthropic: Anthropic;
  db: SupabaseClient;
  userType: UserType;
  location: LatLng | null;
  regionGu?: string | null;
  message: string;
  /** 같은 채팅창의 이전 대화(오래된 것부터, user 로 시작하고 assistant 로 끝남) */
  history: Anthropic.Beta.BetaMessageParam[];
  /** 이 채팅창에서 이미 한 질문(이어질 질문에서 뺀다) */
  askedBefore: string[];
  loaders: ReturnType<typeof spendingLoaders>;
  /** 앱 화면에 있는 마지막 코스(한 곳만 고칠 때 쓴다) */
  currentCourse?: CourseState | null;
  model?: string;
  effort?: Effort;
}

export interface AnswerResult {
  /** 사용자에게 보여 줄 글. 가게 추천·코스 답이면 첫 줄 한 줄만(그 아래는 앱이 지도·카드로 보여 준다) */
  answer: string;
  /** 모델이 쓴 답 전체. 대화 기록(다음 질문의 맥락)과 채점에 쓴다 */
  fullAnswer: string;
  nextQuestions: string[];
  places: PlaceCard[];
  /** 코스를 짰으면 순서대로(앱이 지도에 이동 선을 그린다). 아니면 null */
  course: CourseCard | null;
  evidence: Evidence[];
  /** 부른 도구 이름과 입력(부른 순서). 채점과 기록용 */
  toolCalls: { name: string; input: unknown }[];
  stopReason: string | null;
  formatOk: boolean;
  /** 형식이 깨졌을 때 Claude 가 보낸 글(앞 500자). 원인 확인용이며 사용자에게 보내지 않는다 */
  rawText?: string;
  model: string;
  /** Claude 를 부른 횟수와 토큰 합계 */
  usage: { requests: number; input: number; output: number; cacheRead: number; cacheWrite: number };
}

/** Claude 로 답을 만든다. Claude API 오류는 그대로 던진다(index.ts 가 상태 코드로 바꾼다). */
export async function answerQuestion(input: AnswerInput): Promise<AnswerResult> {
  const model = input.model ?? DEFAULT_MODEL;
  const effort = input.effort ?? DEFAULT_EFFORT;

  const currentCourse = input.currentCourse ? await loadCurrentCourse(input.db, input.currentCourse) : null;
  const text0 = (m?: Anthropic.Beta.BetaMessageParam) => (typeof m?.content === "string" ? m.content : "");
  const courseAllowed = wantsCourse(input.message, input.history.length >= 2
    ? { question: text0(input.history.at(-2)), answer: text0(input.history.at(-1)) } : null);

  // 이번 질문 (앱이 아는 정보를 앞에 붙인다. 스킬 지침은 바뀌지 않게 두어 캐시가 잘 걸리게 한다.)
  const appInfo = [
    `오늘(한국 시간): ${kstDate()}`,
    `사용자 위치: ${input.location ? "있음(앱이 도구에 넘김)" : "없음"}`,
    `사용자 유형: ${input.userType}`,
    input.regionGu ? `설정한 지역: 대전 ${input.regionGu}` : null,
    currentCourse ? `지금 코스: ${currentCourse.stops.map((s, i) => `${i + 1}. ${s.slot} ${s.merchant.name}`).join(" → ")}` : null,
  ].filter(Boolean).join(" · ");
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...input.history,
    { role: "user", content: `[앱 정보] ${appInfo}\n\n${input.message}` },
  ];

  const places = new Map<number, PlaceCard>();
  const evidence: Evidence[] = [];
  const toolCalls: AnswerResult["toolCalls"] = [];
  let course: CourseCard | null = null;
  let optionSlot: string | null = null;
  const tools = createTools({
    db: input.db, location: input.location, userType: input.userType, places, evidence,
    loadSpending: input.loaders.loadSpending, loadPreferences: input.loaders.loadPreferences,
    setCourse: (c) => { course = c; },
    message: input.message, courseAllowed, currentCourse,
    setCourseOptions: (slot) => { optionSlot = slot; },
  }).map((t) => {
    // 도구가 불린 순서를 기록만 하고 그대로 실행한다
    const run = t.run as (args: unknown, ...rest: unknown[]) => unknown;
    return {
      ...t,
      run: (args: unknown, ...rest: unknown[]) => {
        toolCalls.push({ name: t.name, input: args });
        return run(args, ...rest);
      },
    };
  }) as unknown as ReturnType<typeof createTools>;

  const usage = { requests: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  /** 도구 반복은 SDK tool runner 가 맡는다. 매 요청의 토큰을 더하려고 하나씩 받는다. */
  const ask = async (msgs = messages): Promise<Anthropic.Beta.BetaMessage | null> => {
    const runner = input.anthropic.beta.messages.toolRunner({
      model,
      max_tokens: 16000,
      output_config: { effort, format: { type: "json_schema", schema: ANSWER_SCHEMA } },
      system: [{ type: "text", text: SKILL_TEXT, cache_control: { type: "ephemeral" } }],
      tools,
      messages: msgs,
      max_iterations: MAX_ITERATIONS,
      thread: false,
    });
    let last: Anthropic.Beta.BetaMessage | null = null;
    for await (const message of runner) {
      last = message;
      usage.requests += 1;
      usage.input += message.usage.input_tokens ?? 0;
      usage.output += message.usage.output_tokens ?? 0;
      usage.cacheRead += message.usage.cache_read_input_tokens ?? 0;
      usage.cacheWrite += message.usage.cache_creation_input_tokens ?? 0;
    }
    return last;
  };
  const textOf = (m: Anthropic.Beta.BetaMessage) =>
    m.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("").trim();

  let final = await ask();
  // 가끔 답이 정해진 형식(JSON)으로 오지 않는다(골든셋에서 Haiku 약 2%). 그때는 한 번만 다시 묻는다.
  if (final && final.stop_reason !== "refusal" && !readAnswer(textOf(final), [])?.answer) {
    console.warn("답 형식 오류로 한 번 더 묻습니다", final.stop_reason);
    // 도구도 안 부르고 빈 답을 낸 경우, 똑같이 다시 물으면 같은 빈 답이 나오기 쉬워(2026-12-23 골든셋 G-25) 한 줄을 덧붙인다
    final = (await ask(toolCalls.length === 0 ? [
      ...input.history,
      { role: "user", content: `[앱 정보] ${appInfo}\n\n${input.message}\n\n(필요한 도구를 먼저 불러 그 결과로 answer 를 채울 것. answer 를 비우지 말 것)` },
    ] : undefined)) ?? final;
  }
  // 가끔 도구를 부르지 않고 "확인해 볼게요" 같은 예고만 답한다(2026-12-22 실제 서버에서 확인).
  // 그때는 도구를 먼저 쓰라는 말을 덧붙여 한 번만 다시 묻는다.
  // 도구 없이 "고깃집 세 곳을 찾았어요"처럼 찾은 척만 하는 답도 같다(2026-12-24 골든셋 G-56: 지도·카드 없이 말만 나감).
  const claimsFound = (a: string) => /찾았어요|찾아봤어요|추천해 드릴게요|바꾼 코스|뺀 코스/.test(a);
  const firstAnswer = final ? readAnswer(textOf(final), [])?.answer ?? "" : "";
  if (final && final.stop_reason !== "refusal" && toolCalls.length === 0 && (isPromiseOnly(firstAnswer) || claimsFound(firstAnswer))) {
    console.warn("예고만 한 답이라 한 번 더 묻습니다");
    final = (await ask([
      ...input.history,
      { role: "user", content: `[앱 정보] ${appInfo}\n\n${input.message}\n\n(필요한 도구를 먼저 불러 그 결과로 답할 것. "확인해 볼게요" 같은 예고나 도구 없이 "찾았어요"라고만 쓰지 말 것)` },
    ])) ?? final;
  }
  if (!final) throw new Error("Claude 응답이 없어요");

  const text = textOf(final);

  let answer: string;
  let nextQuestions: string[] = [];
  let formatOk = true;
  if (final.stop_reason === "refusal") {
    answer = REFUSAL_ANSWER;
  } else {
    const parsed = readAnswer(text, [...input.askedBefore, input.message]);
    if (!parsed?.answer) {
      formatOk = false;
      console.error("답 형식 오류", final.stop_reason, text.length);
    }
    answer = parsed?.answer || FORMAT_ERROR_ANSWER;
    nextQuestions = parsed?.answer ? parsed.next : [];
  }

  // 답에 이름이 나온 가게만 카드로 돌려준다 (답에 나온 순서대로)
  // 띄어쓰기·괄호가 달라도 같은 가게로 본다(예: '카페오가다 롯데시네마' / '카페오가다롯데시네마')
  const squash = (s: string) => s.replace(/[\s()（）·,.]/g, "");
  const flat = squash(answer);
  const cards = [...places.values()]
    .filter((p) => flat.includes(squash(p.name)))
    .sort((a, b) => flat.indexOf(squash(a.name)) - flat.indexOf(squash(b.name)))
    // 이름이 같은(띄어쓰기·괄호만 다른) 가게가 같은 동에 두 건 있으면 카드는 하나만
    .filter((p, i, all) => all.findIndex((q) => squash(q.name) === squash(p.name) && q.dong === p.dong) === i)
    .slice(0, 10); // "10곳 보여 줘"처럼 많이 원하면 10곳까지
  // 코스는 답에 이름이 다 안 나와도 코스 순서대로 카드를 보낸다
  const courseCard = course as CourseCard | null;
  const placeCards = courseCard
    ? courseCard.stops.map((s) => places.get(s.place_id)).filter((p): p is PlaceCard => Boolean(p))
    : cards;

  // 가게 추천·코스 답은 첫 줄(예: "용문역 근처 약속 코스를 추천해 드릴게요.")만 보여 준다.
  // 가게마다의 이유·요율 목록은 앱이 지도와 카드로 보여 주므로 글로 되풀이하지 않는다.
  // 계산을 한 답(estimate_cashback)은 글이 답 자체라 그대로 둔다.
  const mapAnswer = placeCards.length > 0 &&
    toolCalls.some((t) => MAP_TOOLS.has(t.name)) && !toolCalls.some((t) => t.name === "estimate_cashback");
  const calcAnswer = toolCalls.some((t) => t.name === "estimate_cashback" || t.name === "search_merchants_by_name") &&
    !toolCalls.some((t) => t.name === "get_my_spending_summary");
  if (calcAnswer) answer = dropObviousPayment(answer) || answer;
  answer = dropUnaskedInfo(answer, input.message) || answer;
  const shown = mapAnswer ? headlineOf(answer) : answer;
  // 가게·코스를 보여 줬는데 이어질 질문이 비었으면 기본 질문을 붙인다(빈 채로 두면 앱이 처음 화면의 추천 질문을 보여 줘 엉뚱해 보인다)
  if (formatOk && nextQuestions.length === 0 && placeCards.length > 0) nextQuestions = defaultNext(placeCards, Boolean(courseCard));
  // 코스 한 곳의 후보를 보여 줬으면, 누르는 대로 그 가게로 바뀐 동선이 나오게 한다
  if (formatOk && optionSlot && !courseCard && placeCards.length > 0) nextQuestions = pickQuestions(optionSlot, placeCards.map((p) => p.name));
  else if (formatOk && !courseCard && placeCards.length > 0 && needsMealRouteButton(input.message)) {
    nextQuestions = [...nextQuestions.filter((q) => !/동선|코스/.test(q)).slice(0, NEXT_MAX - 1), MEAL_ROUTE_BUTTON];
  }

  return {
    answer: shown, fullAnswer: answer, nextQuestions, places: placeCards, course: courseCard, evidence, toolCalls,
    stopReason: final.stop_reason ?? null, formatOk, model, usage,
    ...(formatOk ? {} : { rawText: text.slice(0, 500) }),
  };
}

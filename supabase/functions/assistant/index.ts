// 챙겼슈? AI 비서 Edge Function
//
// POST /functions/v1/assistant
//   헤더: Authorization: Bearer <로그인(익명 포함) 사용자의 access token>
//   본문: { mode?: "chat" | "suggestions", message, location?: { lat, lng }, user_type?, region_gu? }
//   소비 분석은 DB 함수 spending_analysis 결과를 그대로 쓴다(소비 분석 화면과 같은 숫자).
//   실제 결제 내역이 없는 사용자는 원본 더미 데이터(hangyeol_transactions)를 그대로 분석한다(payment_rows).
//   응답(chat): { answer, places: PlaceCard[], evidence: Evidence[], next_questions: string[] }
//   응답(suggestions): { greeting, suggestions: { label, message }[] }
//
// 흐름: 사용자 확인 → 최근 7일 대화 불러오기 → Claude(스킬 지침 + 도구 4개)로 답 만들기 → 대화 저장
// 비밀값: ANTHROPIC_API_KEY (supabase secrets set), SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY (Supabase가 자동 제공)

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { kstDate, loadCashbackRules, USER_TYPES, type UserType } from "../_shared/cashback.ts";
import { GU_LIST } from "../_shared/categories.ts";
import { loadSpendingAnalysis, loadSpendingPreferences, type SpendingAnalysis, type SpendingPreferences } from "../_shared/spending.ts";
import { SKILL_TEXT } from "./skill_text.ts";
import { buildSuggestions } from "./suggestions.ts";
import { createTools, type Evidence, type PlaceCard } from "./tools.ts";

const MODEL = "claude-opus-5-5";
const HISTORY_LIMIT = 20; // 이전 대화에서 불러올 최대 메시지 수
const DAILY_LIMIT = Number(Deno.env.get("ASSISTANT_DAILY_LIMIT") ?? "50"); // 사용자당 하루 질문 수

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("ASSISTANT_ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RequestBody = z.object({
  // chat: 질문에 답하기 / suggestions: 첫 화면 추천 질문 (Claude 를 부르지 않음)
  mode: z.enum(["chat", "suggestions"]).default("chat"),
  message: z.string().trim().min(1).max(500).optional(),
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .nullish(),
  user_type: z.enum(USER_TYPES).nullish(),
  region_gu: z.enum(GU_LIST).nullish(),
  // 채팅창 번호. 같은 채팅창의 대화만 기억한다. 없으면(예전 앱) 최근 7일 대화를 기억한다
  conversation_id: z.string().uuid().nullish(),
});

// Claude 가 돌려줄 최종 답의 모양: 답 글 + 이어서 물어볼 만한 질문
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", description: "사용자에게 보여 줄 답 글. 답변 형식 지침을 그대로 따른다" },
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

/** 최종 답(JSON)을 읽는다. 중간에 잘려 JSON 이 깨졌으면 null */
function readAnswer(text: string, asked: string[]): { answer: string; next: string[] } | null {
  try {
    const out = AnswerShape.parse(JSON.parse(text));
    const key = (s: string) => s.replace(/[\s?.!~]/g, "");
    const seen = new Set(asked.map(key)); // 이미 한 질문은 다시 권하지 않는다
    const next: string[] = [];
    for (const q of out.next_questions.map((s) => s.trim())) {
      if (!q || q.length > 40 || seen.has(key(q)) || next.length >= NEXT_MAX) continue;
      seen.add(key(q));
      next.push(q);
    }
    return { answer: out.answer.trim(), next };
  } catch {
    return null;
  }
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

const anthropic = new Anthropic(); // ANTHROPIC_API_KEY 를 읽는다
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "POST 만 받아요." });

  // 1. 사용자 확인 (익명 로그인 사용자도 됨)
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "로그인 정보가 없어요." });
  const { data: userData, error: userError } = await db.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "로그인 정보를 확인하지 못했어요." });
  const userId = userData.user.id;

  // 2. 요청 확인
  let body: z.infer<typeof RequestBody>;
  try {
    body = RequestBody.parse(await req.json());
  } catch {
    return reply(400, { error: "요청 형식이 맞지 않아요." });
  }
  const userType: UserType = body.user_type ?? "일반 시민";
  // 캐시백 규칙은 DB 표(cashback_rules)에서 읽는다. 못 읽으면 코드의 예비 값
  await loadCashbackRules(db);
  const location = body.location ?? null;
  const spendingCache = new Map<string, Promise<SpendingAnalysis | null>>();
  const getSpending = (month?: string | null) => {
    const key = month ?? "";
    if (!spendingCache.has(key)) spendingCache.set(key, loadSpendingAnalysis(token, userType, month));
    return spendingCache.get(key)!;
  };
  let prefCache: Promise<SpendingPreferences | null> | null = null;
  const getPreferences = () => (prefCache ??= loadSpendingPreferences(token));

  // 첫 화면 추천 질문: 퍼소나와 상태로 고르고 바로 돌려준다
  if (body.mode === "suggestions") {
    const hourKst = (new Date().getUTCHours() + 9) % 24;
    return reply(200, buildSuggestions({ userType, hasLocation: Boolean(location), spending: await getSpending(), hourKst }));
  }
  if (!body.message) return reply(400, { error: "질문은 1~500자로 보내 주세요." });
  const message = body.message;

  // 3. 하루 질문 수 제한 (Claude API 비용 보호)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: todayCount, error: countError } = await db
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("role", "user")
    .gte("created_at", since);
  if (countError) return reply(500, { error: "잠시 후 다시 시도해 주세요." });
  if ((todayCount ?? 0) >= DAILY_LIMIT) {
    return reply(429, { error: `하루 질문 수(${DAILY_LIMIT}개)를 다 썼어요. 내일 다시 물어봐 주세요.` });
  }

  // 4. 같은 채팅창(conversation_id)의 최근 7일 대화만 불러온다 (오래된 것부터)
  //    채팅창 번호가 없으면(번호를 보내지 않는 예전 앱) 이전 대화를 넣지 않는다.
  //    넣으면 다른 때 한 질문까지 한 대화로 섞여, 앞 질문에 다시 답하는 문제가 생긴다.
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const conversationId = body.conversation_id ?? null;
  let historyRows: { id: number; role: string; content: string }[] = [];
  if (conversationId) {
    const { data, error: historyError } = await db
      .from("chat_messages")
      .select("id, role, content")
      .eq("user_id", userId)
      .eq("conversation_id", conversationId)
      .gte("created_at", weekAgo)
      // 질문과 답은 한 번에 저장돼 시각(created_at)이 같다 → 저장 순서(id)로 한 번 더 정렬해야 질문 → 답 순서가 지켜진다
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(HISTORY_LIMIT);
    if (historyError) return reply(500, { error: "잠시 후 다시 시도해 주세요." });
    historyRows = data ?? [];
  }
  const history: Anthropic.Beta.BetaMessageParam[] = [];
  for (const r of [...historyRows].reverse()) {
    const role = r.role as "user" | "assistant";
    if (history.length === 0 && role !== "user") continue; // 첫 메시지는 user 여야 함
    if (history.at(-1)?.role === role) history.pop(); // 같은 쪽이 연달아 나오면(답이 저장 안 된 질문 등) 앞의 것을 버린다
    history.push({ role, content: r.content as string });
  }
  // 답 없이 끝난 질문이 남아 있으면 버린다(이번 질문과 섞여 두 질문에 한꺼번에 답하지 않게)
  if (history.at(-1)?.role === "user") history.pop();

  // 5. 이번 질문 (앱이 아는 정보를 앞에 붙인다. 스킬 지침은 바뀌지 않게 두어 캐시가 잘 걸리게 한다.)
  const appInfo = [
    `오늘(한국 시간): ${kstDate()}`,
    `사용자 위치: ${location ? "있음(앱이 도구에 넘김)" : "없음"}`,
    `사용자 유형: ${userType}`,
    body.region_gu ? `설정한 지역: 대전 ${body.region_gu}` : null,
  ].filter(Boolean).join(" · ");
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...history,
    { role: "user", content: `[앱 정보] ${appInfo}\n\n${message}` },
  ];

  // 6. Claude 호출 (도구 반복은 SDK tool runner 가 맡는다)
  const places = new Map<number, PlaceCard>();
  const evidence: Evidence[] = [];
  const tools = createTools({ db, location, userType, places, evidence, loadSpending: getSpending, loadPreferences: getPreferences });

  let answer: string;
  let nextQuestions: string[] = [];
  try {
    const final = await anthropic.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium", format: { type: "json_schema", schema: ANSWER_SCHEMA } },
      // 안전 분류기가 거절하면 서버가 다른 모델로 다시 시도한다.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SKILL_TEXT, cache_control: { type: "ephemeral" } }],
      tools,
      messages,
      max_iterations: 6,
      thread: false,
    });

    const text = final.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

    if (final.stop_reason === "refusal") {
      answer = "이 질문에는 답하기 어려워요. 온통대전 가맹점이나 캐시백에 대해 물어봐 주세요.";
    } else {
      const asked = [...historyRows.filter((r) => r.role === "user").map((r) => r.content), message];
      const parsed = readAnswer(text, asked);
      if (!parsed?.answer) console.error("답 형식 오류", final.stop_reason, text.length);
      answer = parsed?.answer || "답을 정리하지 못했어요. 질문을 조금 바꿔서 다시 물어봐 주세요.";
      nextQuestions = parsed?.answer ? parsed.next : [];
    }
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return reply(429, { error: "지금 질문이 많아요. 잠시 후 다시 물어봐 주세요." });
    } else if (err instanceof Anthropic.AuthenticationError) {
      console.error("Claude API 키 오류", err.message);
      return reply(500, { error: "비서 설정에 문제가 있어요. 관리자에게 알려 주세요." });
    } else if (err instanceof Anthropic.APIError) {
      console.error(`Claude API 오류 ${err.status}`, err.message);
      return reply(502, { error: "비서가 잠시 응답하지 않아요. 잠시 후 다시 시도해 주세요." });
    }
    console.error("비서 처리 오류", err);
    return reply(500, { error: "답을 만들다 문제가 생겼어요. 잠시 후 다시 시도해 주세요." });
  }

  // 7. 대화 저장 (질문 원문과 답만. 위치·앱 정보는 저장하지 않는다)
  const { error: saveError } = await db.from("chat_messages").insert([
    { user_id: userId, role: "user", content: message, conversation_id: conversationId },
    { user_id: userId, role: "assistant", content: answer, conversation_id: conversationId },
  ]);
  if (saveError) console.error("대화 저장 실패", saveError.message);

  // 8. 답에 이름이 나온 가게만 카드로 돌려준다 (답에 나온 순서대로)
  // 띄어쓰기·괄호가 달라도 같은 가게로 본다(예: '카페오가다 롯데시네마' / '카페오가다롯데시네마')
  const squash = (s: string) => s.replace(/[\s()（）·,.]/g, "");
  const flat = squash(answer);
  const cards = [...places.values()]
    .filter((p) => flat.includes(squash(p.name)))
    .sort((a, b) => flat.indexOf(squash(a.name)) - flat.indexOf(squash(b.name)))
    // 이름이 같은(띄어쓰기·괄호만 다른) 가게가 같은 동에 두 건 있으면 카드는 하나만
    .filter((p, i, all) => all.findIndex((q) => squash(q.name) === squash(p.name) && q.dong === p.dong) === i)
    .slice(0, 5);

  return reply(200, { answer, places: cards, evidence, next_questions: nextQuestions });
});

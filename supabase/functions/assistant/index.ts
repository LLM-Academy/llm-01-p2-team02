// 챙겼슈? AI 비서 Edge Function
//
// POST /functions/v1/assistant
//   헤더: Authorization: Bearer <로그인(익명 포함) 사용자의 access token>
//   본문: { mode?: "chat" | "suggestions", message, location?: { lat, lng }, user_type?, region_gu?, course?: 지금 화면의 코스 }
//   소비 분석은 DB 함수 spending_analysis 결과를 그대로 쓴다(소비 분석 화면과 같은 숫자).
//   실제 결제 내역이 없는 사용자는 원본 더미 데이터(hangyeol_transactions)를 그대로 분석한다(payment_rows).
//   응답(chat): { answer, places: PlaceCard[], evidence: Evidence[], next_questions: string[] }
//   응답(suggestions): { greeting, suggestions: { label, message }[] }
//
// 흐름: 사용자 확인 → 최근 7일 대화 불러오기 → Claude(스킬 지침 + 도구 12개)로 답 만들기(answer.ts) → 대화 저장
// 비밀값: ANTHROPIC_API_KEY (supabase secrets set), SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY (Supabase가 자동 제공)

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { loadCashbackRules, USER_TYPES, type UserType } from "../_shared/cashback.ts";
import { GU_LIST } from "../_shared/categories.ts";
import { answerQuestion, spendingLoaders, type AnswerResult } from "./answer.ts";
import { buildSuggestions } from "./suggestions.ts";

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
  // 화면에 있는 마지막 코스. '카페만 바꿔 줘'처럼 한 곳만 고칠 때 쓴다. 저장하지 않는다
  course: z.object({
    start: z.object({ name: z.string().max(60), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
    stops: z.array(z.object({ slot: z.string().max(20), place_id: z.number().int().positive() })).min(1).max(7),
  }).nullish().catch(null),
});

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
  const loaders = spendingLoaders(token, userType);

  // 첫 화면 추천 질문: 퍼소나와 상태로 고르고 바로 돌려준다
  if (body.mode === "suggestions") {
    const hourKst = (new Date().getUTCHours() + 9) % 24;
    return reply(200, buildSuggestions({ userType, hasLocation: Boolean(location), spending: await loaders.loadSpending(), hourKst }));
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

  // 5. Claude 로 답 만들기 (answer.ts: 앱 정보 붙이기, 도구 반복, 답 형식 확인, 가게 카드)
  let result: AnswerResult;
  try {
    result = await answerQuestion({
      anthropic, db, userType, location, regionGu: body.region_gu ?? null, message, history,
      askedBefore: historyRows.filter((r) => r.role === "user").map((r) => r.content),
      loaders, currentCourse: body.course ?? null,
    });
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
  const answer = result.answer;

  // 6. 대화 저장 (질문 원문과 답만. 위치·앱 정보는 저장하지 않는다)
  const { error: saveError } = await db.from("chat_messages").insert([
    { user_id: userId, role: "user", content: message, conversation_id: conversationId },
    // 기록에는 답 전체를 남긴다(다음 질문에서 "첫 번째 가게"처럼 가리켜도 알아듣게). 화면에는 answer(첫 줄)만 보낸다
    { user_id: userId, role: "assistant", content: result.fullAnswer, conversation_id: conversationId },
  ]);
  if (saveError) console.error("대화 저장 실패", saveError.message);

  return reply(200, { answer, places: result.places, course: result.course, evidence: result.evidence, next_questions: result.nextQuestions });
});

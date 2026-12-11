// 챙겼슈? AI 비서 Edge Function
//
// POST /functions/v1/assistant
//   헤더: Authorization: Bearer <로그인(익명 포함) 사용자의 access token>
//   본문: { mode?: "chat" | "suggestions", message, location?: { lat, lng }, user_type?, region_gu?, transactions? }
//   응답(chat): { answer, places: PlaceCard[], evidence: Evidence[] }
//   응답(suggestions): { greeting, suggestions: { label, message }[] }
//
// 흐름: 사용자 확인 → 최근 7일 대화 불러오기 → Claude(스킬 지침 + 도구 4개)로 답 만들기 → 대화 저장
// 비밀값: ANTHROPIC_API_KEY (supabase secrets set), SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY (Supabase가 자동 제공)

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { kstDate, loadCashbackRules, USER_TYPES, type UserType } from "../_shared/cashback.ts";
import { GU_LIST } from "../_shared/categories.ts";
import { summarizeSpending, type Payment, type SpendingSummary } from "../_shared/spending.ts";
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

const PaymentSchema = z.object({
  date: z.string().min(8).max(30),
  merchant: z.string().trim().min(1).max(60),
  amount: z.number().int().min(1).max(100_000_000),
  category: z.string().max(30).nullish(),
  paid_with_ontong: z.boolean().nullish(),
});

const RequestBody = z.object({
  // chat: 질문에 답하기 / suggestions: 첫 화면 추천 질문 (Claude 를 부르지 않음)
  mode: z.enum(["chat", "suggestions"]).default("chat"),
  message: z.string().trim().min(1).max(500).optional(),
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .nullish(),
  user_type: z.enum(USER_TYPES).nullish(),
  region_gu: z.enum(GU_LIST).nullish(),
  // 금융 연동 전 시연용: 앱이 가진 예시 결제 내역. DB(transactions)에 내역이 있으면 DB 를 먼저 쓴다.
  transactions: z.array(PaymentSchema).max(500).nullish(),
});

/** 사용자 결제 내역 요약: DB 최근 31일 → 없으면 앱이 보낸 예시 내역. 둘 다 없으면 null. */
async function loadSpending(
  userId: string,
  userType: UserType,
  fromApp: Payment[] | null | undefined,
): Promise<SpendingSummary | null> {
  const since = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("transactions")
    .select("merchant_name, category, amount_krw, paid_at, is_sample")
    .eq("user_id", userId)
    .gte("paid_at", since)
    .order("paid_at", { ascending: false })
    .limit(500);
  if (error) console.error("결제 내역 조회 실패", error.message);
  if (data && data.length > 0) {
    const payments: Payment[] = data.map((r) => ({
      date: String(r.paid_at),
      merchant: String(r.merchant_name),
      amount: Number(r.amount_krw),
      // DB 의 category 는 예전 6분류라 가게 이름으로 다시 분류한다.
      category: null,
      paid_with_ontong: null,
    }));
    return summarizeSpending(payments, userType, {
      source: "연결한 결제 내역(최근 31일)",
      isSample: data.some((r) => r.is_sample),
    });
  }
  if (fromApp && fromApp.length > 0) {
    return summarizeSpending(fromApp, userType, { source: "앱의 예시 결제 내역", isSample: true });
  }
  return null;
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
  let spendingCache: Promise<SpendingSummary | null> | null = null;
  const getSpending = () => (spendingCache ??= loadSpending(userId, userType, body.transactions));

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

  // 4. 최근 7일 대화 불러오기 (오래된 것부터)
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: historyRows, error: historyError } = await db
    .from("chat_messages")
    .select("role, content")
    .eq("user_id", userId)
    .gte("created_at", weekAgo)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  if (historyError) return reply(500, { error: "잠시 후 다시 시도해 주세요." });
  const history: Anthropic.Beta.BetaMessageParam[] = (historyRows ?? [])
    .reverse()
    .map((r) => ({ role: r.role as "user" | "assistant", content: r.content as string }));
  while (history.length > 0 && history[0].role !== "user") history.shift(); // 첫 메시지는 user 여야 함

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
  const tools = createTools({ db, location, userType, places, evidence, loadSpending: getSpending });

  let answer: string;
  try {
    const final = await anthropic.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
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
    } else if (!text) {
      answer = "답을 정리하지 못했어요. 질문을 조금 바꿔서 다시 물어봐 주세요.";
    } else {
      answer = text;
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
    { user_id: userId, role: "user", content: message },
    { user_id: userId, role: "assistant", content: answer },
  ]);
  if (saveError) console.error("대화 저장 실패", saveError.message);

  // 8. 답에 이름이 나온 가게만 카드로 돌려준다 (답에 나온 순서대로)
  const cards = [...places.values()]
    .filter((p) => answer.includes(p.name))
    .sort((a, b) => answer.indexOf(a.name) - answer.indexOf(b.name))
    .slice(0, 5);

  return reply(200, { answer, places: cards, evidence });
});

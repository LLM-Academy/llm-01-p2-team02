// 슬랙 [적용]/[거절] 버튼을 받는 함수
//
// 슬랙 앱 설정 → Interactivity & Shortcuts → Request URL 에 이 함수 주소를 넣는다:
//   https://<프로젝트>.supabase.co/functions/v1/rule-review
//
// 환경변수(Supabase secrets)
//   SLACK_SIGNING_SECRET  필수. 슬랙 앱 Basic Information → Signing Secret. 진짜 슬랙 요청인지 확인한다
//   SLACK_TEAM_ID         선택. 우리 워크스페이스 id(T로 시작). 다른 워크스페이스에서 온 요청은 거절
//   SLACK_APPROVER_IDS    선택. 버튼을 누를 수 있는 사람의 슬랙 id(U로 시작)를 쉼표로. 비우면 채널의 누구나
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (자동)
//
// 배포: supabase functions deploy rule-review --no-verify-jwt   (슬랙은 로그인 토큰을 보내지 않는다. 대신 서명으로 확인)
import { createClient } from "@supabase/supabase-js";

import { APPLY, markDecided, REJECT, verifySlackRequest, type Block } from "../_shared/slack.ts";
import { decide, type CandidateRule, type ReviewStore } from "./review.ts";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const store: ReviewStore = {
  async getRule(id) {
    const { data, error } = await db
      .from("cashback_rules")
      .select("id, valid_from, valid_to, status, reviewed_by")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`cashback_rules 읽기 실패: ${error.message}`);
    return data as CandidateRule | null;
  },
  async decideIfPending(id, status, reviewer, today) {
    const patch: Record<string, unknown> = { status, reviewed_by: reviewer, reviewed_at: new Date().toISOString() };
    if (status === "active") patch.verified_at = today;
    const { data, error } = await db
      .from("cashback_rules")
      .update(patch)
      .eq("id", id)
      .eq("status", "pending")
      .select("id");
    if (error) throw new Error(`cashback_rules 수정 실패: ${error.message}`);
    return (data ?? []).length > 0;
  },
  async retireSameStart(validFrom, exceptId, reviewer) {
    const { data, error } = await db
      .from("cashback_rules")
      .update({ status: "retired", reviewed_by: reviewer, reviewed_at: new Date().toISOString() })
      .eq("status", "active")
      .eq("valid_from", validFrom)
      .neq("id", exceptId)
      .select("id");
    if (error) throw new Error(`기존 규칙 보관 실패: ${error.message}`);
    return (data ?? []).map((r) => r.id as string);
  },
  async closeFindingIfDone(ruleId, note) {
    const { data: findings } = await db
      .from("rule_watch_findings")
      .select("id, candidate_rule_ids")
      .contains("candidate_rule_ids", [ruleId]);
    for (const f of findings ?? []) {
      const ids = f.candidate_rule_ids as string[];
      const { count } = await db
        .from("cashback_rules")
        .select("id", { count: "exact", head: true })
        .in("id", ids)
        .eq("status", "pending");
      if ((count ?? 0) === 0) {
        await db.from("rule_watch_findings")
          .update({ status: "reviewed", reviewed_at: new Date().toISOString(), review_note: note })
          .eq("id", f.id);
      }
    }
  },
};

interface SlackActionPayload {
  type: string;
  user?: { id: string; username?: string; name?: string };
  team?: { id: string };
  actions?: { action_id: string; value: string }[];
  response_url?: string;
  message?: { text?: string; blocks?: Block[] };
}

async function respond(url: string | undefined, body: unknown) {
  if (!url?.startsWith("https://hooks.slack.com/")) return; // 슬랙 주소로만 보낸다
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
  } catch (e) {
    console.error("슬랙 메시지 고치기 실패:", e);
  }
}

const ok = () => new Response("", { status: 200 });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const secret = Deno.env.get("SLACK_SIGNING_SECRET");
  if (!secret) return new Response("SLACK_SIGNING_SECRET 이 설정되지 않았어요.", { status: 500 });

  // 1. 진짜 슬랙 요청인지(서명) 확인. 서명은 받은 글자 그대로 계산해야 해서 먼저 text 로 읽는다
  const raw = await req.text();
  const check = await verifySlackRequest(
    raw,
    req.headers.get("x-slack-request-timestamp"),
    req.headers.get("x-slack-signature"),
    secret,
  );
  if (!check.ok) return new Response(`unauthorized: ${check.reason}`, { status: 401 });

  let payload: SlackActionPayload;
  try {
    payload = JSON.parse(new URLSearchParams(raw).get("payload") ?? "");
  } catch {
    return new Response("bad payload", { status: 400 });
  }
  if (payload.type !== "block_actions" || !payload.actions?.length || !payload.user) return ok();

  const action = payload.actions[0];
  if (action.action_id !== APPLY && action.action_id !== REJECT) return ok();

  // 2. 우리 워크스페이스, 허용된 사람인지 확인
  const teamId = Deno.env.get("SLACK_TEAM_ID");
  if (teamId && payload.team?.id !== teamId) return new Response("wrong workspace", { status: 403 });
  const approvers = (Deno.env.get("SLACK_APPROVER_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (approvers.length && !approvers.includes(payload.user.id)) {
    await respond(payload.response_url, {
      response_type: "ephemeral",
      replace_original: false,
      text: "이 버튼은 규칙 담당자만 누를 수 있어요.",
    });
    return ok();
  }

  // 3. 적용/거절하고, 메시지의 버튼 자리를 결과 한 줄로 바꾼다
  try {
    const result = await decide(store, {
      ruleId: action.value,
      action: action.action_id === APPLY ? "apply" : "reject",
      slackUserId: payload.user.id,
      slackUserName: payload.user.name ?? payload.user.username ?? "",
    });
    const blocks = payload.message?.blocks;
    if (blocks?.length) {
      await respond(payload.response_url, {
        replace_original: true,
        text: payload.message?.text ?? "캐시백 규칙 확인",
        blocks: markDecided(blocks, action.value, result.line),
      });
    } else {
      await respond(payload.response_url, { response_type: "ephemeral", replace_original: false, text: result.line });
    }
  } catch (e) {
    console.error("규칙 처리 실패:", e);
    await respond(payload.response_url, {
      response_type: "ephemeral",
      replace_original: false,
      text: "⚠️ 처리 중 오류가 났어요. Supabase cashback_rules 표에서 직접 확인해 주세요.",
    });
  }
  return ok();
});

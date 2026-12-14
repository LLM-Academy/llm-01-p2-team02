// 캐시백 규칙 주간 감시 (매주 월요일 오전 9시, pg_cron 이 부른다)
//
// 환경변수(Supabase secrets)
//   RULE_WATCH_SECRET       필수. cron 이 x-watch-secret 헤더로 같은 값을 보낸다(아무나 부르지 못하게)
//   ANTHROPIC_API_KEY       선택. 있으면 찾은 글에서 요율을 뽑아 cashback_rules 에 후보(pending)로 넣는다
//   RULE_WATCH_WEBHOOK_URL  선택. 알릴 것이 있으면 이 슬랙 웹훅으로 보낸다. 후보 규칙에는 [적용][거절] 버튼이 붙는다
//                           (버튼 클릭은 rule-review 함수가 받는다)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (Supabase 가 자동으로 넣어 줌)
//
// 배포: supabase functions deploy rule-watch --no-verify-jwt   (로그인 토큰 대신 RULE_WATCH_SECRET 으로 확인)
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

import { watchMessage } from "../_shared/slack.ts";
import { formatReport, runWatch, type Finding, type PendingRule, type RuleRow, type WatchStore } from "./watch.ts";

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const store: WatchStore = {
  async seenKeys(source) {
    const { data, error } = await db.from("rule_watch_findings").select("item_key, version").eq("source", source);
    if (error) throw new Error(`rule_watch_findings 읽기 실패: ${error.message}`);
    return new Set((data ?? []).map((r) => `${r.item_key}|${r.version}`));
  },
  async insertFinding(f: Finding) {
    const { data, error } = await db
      .from("rule_watch_findings")
      .upsert(f, { onConflict: "source,item_key,version", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(`rule_watch_findings 저장 실패: ${error.message}`);
    return data?.[0]?.id ?? null;
  },
  async updateFinding(id, patch) {
    const { error } = await db.from("rule_watch_findings").update(patch).eq("id", id);
    if (error) throw new Error(`rule_watch_findings 수정 실패: ${error.message}`);
  },
  async rules() {
    const { data, error } = await db
      .from("cashback_rules")
      .select("id, valid_from, valid_to, rate_citizen, rate_youth, rate_welfare, rate_good_price, monthly_limit_krw, status")
      .in("status", ["active", "pending"]);
    if (error) throw new Error(`cashback_rules 읽기 실패: ${error.message}`);
    return (data ?? []).map((r) => ({
      ...r,
      rate_citizen: Number(r.rate_citizen),
      rate_youth: Number(r.rate_youth),
      rate_welfare: Number(r.rate_welfare),
      rate_good_price: Number(r.rate_good_price),
    })) as RuleRow[];
  },
  async insertPendingRules(rows: PendingRule[]) {
    const { error } = await db.from("cashback_rules").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(`후보 규칙 저장 실패: ${error.message}`);
  },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

/** 길이가 달라도 시간 차이로 비밀값이 새지 않게 비교 */
function sameSecret(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST 만 받아요." });
  const secret = Deno.env.get("RULE_WATCH_SECRET");
  if (!secret) return json(500, { error: "RULE_WATCH_SECRET 이 설정되지 않았어요." });
  if (!sameSecret(req.headers.get("x-watch-secret") ?? "", secret)) return json(401, { error: "권한이 없어요." });

  const { data: run } = await db
    .from("sync_runs")
    .insert({ job: "cashback_rules_watch" })
    .select("id")
    .single();

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  const claude = apiKey ? new Anthropic({ apiKey }) : null;

  try {
    const report = await runWatch({ store, claude });
    const text = formatReport(report);

    const webhook = Deno.env.get("RULE_WATCH_WEBHOOK_URL");
    let notified = false;
    if (webhook && report.should_notify) {
      try {
        const res = await fetch(webhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(watchMessage(text, report.candidate_rules.map((r) => ({ ...r, changes: report.changes[r.id] })))),
          signal: AbortSignal.timeout(10_000),
        });
        notified = res.ok;
      } catch (e) {
        console.error("알림 보내기 실패:", e);
      }
    }

    const sourceErrors = Object.entries(report.sources).filter(([, s]) => s.error);
    if (run?.id) {
      await db.from("sync_runs").update({
        finished_at: new Date().toISOString(),
        success: sourceErrors.length === 0,
        row_count: report.new_findings.length,
        error: sourceErrors.length ? sourceErrors.map(([n, s]) => `${n}: ${s.error}`).join(" / ") : null,
      }).eq("id", run.id);
    }
    return json(200, { ...report, notified, message: text });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("규칙 감시 실패:", msg);
    if (run?.id) {
      await db.from("sync_runs").update({ finished_at: new Date().toISOString(), success: false, error: msg }).eq("id", run.id);
    }
    return json(500, { error: "규칙 감시 중 오류가 났어요.", detail: msg });
  }
});

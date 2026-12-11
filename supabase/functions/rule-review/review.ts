// 슬랙 [적용]/[거절] 버튼을 눌렀을 때 하는 일(저장소를 바꿔 끼워 시험할 수 있게 분리)

export interface CandidateRule {
  id: string;
  valid_from: string;
  valid_to: string;
  status: "active" | "pending" | "retired";
  reviewed_by: string | null;
}

export interface ReviewStore {
  getRule(id: string): Promise<CandidateRule | null>;
  /** status 가 pending 일 때만 바꾼다. 바꿨으면 true (동시에 두 명이 눌러도 한 번만 처리) */
  decideIfPending(id: string, status: "active" | "retired", reviewer: string, today: string): Promise<boolean>;
  /** 같은 날 시작하는 다른 적용 중 규칙을 보관(retired)하고 그 id 목록을 돌려준다 */
  retireSameStart(validFrom: string, exceptId: string, reviewer: string): Promise<string[]>;
  /** 이 후보를 만든 감시 기록의 후보가 모두 처리됐으면 '확인 끝(reviewed)'으로 표시 */
  closeFindingIfDone(ruleId: string, note: string): Promise<void>;
}

export interface Decision {
  ok: boolean;
  line: string; // 슬랙 메시지에서 버튼 대신 보여 줄 한 줄
}

const kst = (now: Date) => {
  const d = new Date(now.getTime() + 9 * 3600_000).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
};

export async function decide(
  store: ReviewStore,
  input: { ruleId: string; action: "apply" | "reject"; slackUserId: string; slackUserName: string; now?: Date },
): Promise<Decision> {
  const now = input.now ?? new Date();
  const { date, time } = kst(now);
  const who = `<@${input.slackUserId}>`;
  const reviewer = `slack:${input.slackUserId} ${input.slackUserName}`.trim();

  const rule = await store.getRule(input.ruleId);
  if (!rule) return { ok: false, line: `⚠️ 후보 \`${input.ruleId}\`를 찾지 못했어요. Supabase에서 지워졌을 수 있어요.` };
  if (rule.status !== "pending") {
    const by = rule.reviewed_by ? ` (${rule.reviewed_by.replace(/^slack:\S+\s*/, "")})` : "";
    const state = rule.status === "active" ? "적용" : "거절";
    return { ok: false, line: `ℹ️ 이미 ${state}된 후보예요${by}.` };
  }

  const status = input.action === "apply" ? "active" : "retired";
  const changed = await store.decideIfPending(rule.id, status, reviewer, date);
  if (!changed) return { ok: false, line: "ℹ️ 방금 다른 사람이 먼저 처리했어요." };

  let extra = "";
  if (status === "active") {
    const replaced = await store.retireSameStart(rule.valid_from, rule.id, reviewer);
    if (replaced.length) extra = ` · 같은 날 시작하던 규칙 ${replaced.map((x) => `\`${x}\``).join(", ")}은 보관 처리`;
  }
  await store.closeFindingIfDone(rule.id, `슬랙에서 ${status === "active" ? "적용" : "거절"}: ${input.slackUserName}`);

  return status === "active"
    ? { ok: true, line: `✅ *적용됨* — ${who} (${date} ${time})${extra}. 앱·소비 분석은 바로, AI 비서는 10분 안에 이 규칙을 써요.` }
    : { ok: true, line: `🚫 *거절됨* — ${who} (${date} ${time})` };
}

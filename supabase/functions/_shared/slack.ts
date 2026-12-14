// 슬랙 메시지(버튼 포함) 만들기와 슬랙 요청 서명 확인.
// 버튼 흐름: rule-watch 가 웹훅으로 [적용][거절] 버튼이 달린 메시지를 올림
//          → 팀원이 누르면 슬랙이 rule-review 함수로 알려 줌 → 표를 바꾸고 메시지를 '처리됨'으로 고침

// deno-lint-ignore no-explicit-any
export type Block = Record<string, any>;

export interface RuleForSlack {
  id: string;
  valid_from: string;
  valid_to: string;
  rate_citizen: number;
  rate_youth: number;
  rate_welfare: number;
  rate_good_price: number;
  monthly_limit_krw: number;
  sources: string[];
  note: string;
  changes?: string[]; // 지금 규칙과 달라진 점
}

export const APPLY = "rule_apply";
export const REJECT = "rule_reject";
export const ruleBlockId = (id: string) => `rule:${id}`;

const won = (n: number) => `${Math.round(n / 10_000).toLocaleString("ko-KR")}만 원`;
const mrkdwnEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 후보 규칙 하나 = 설명 + [적용][거절] 버튼 */
export function ruleBlocks(r: RuleForSlack): Block[] {
  const changes = r.changes?.length
    ? r.changes.map((c) => `• ${mrkdwnEscape(c)}`).join("\n")
    : `• ${r.valid_from} ~ ${r.valid_to}: 일반 ${r.rate_citizen}%, 복지대상자 ${r.rate_welfare}%, 월 충전한도 ${won(r.monthly_limit_krw)}`;
  const unsure = r.note.split(" · ").find((x) => x.startsWith("불확실:"));
  const text = `*바뀐 점*\n${changes}` + (r.sources[0] ? `\n<${r.sources[0]}|공식 글 보기>` : "");
  return [
    { type: "section", text: { type: "mrkdwn", text } },
    ...(unsure
      ? [{ type: "context", elements: [{ type: "mrkdwn", text: `확인할 점: ${mrkdwnEscape(unsure.slice(4).trim()).slice(0, 300)}` }] }]
      : []),
    {
      type: "actions",
      block_id: ruleBlockId(r.id),
      elements: [
        {
          type: "button",
          action_id: APPLY,
          value: r.id,
          style: "primary",
          text: { type: "plain_text", text: "적용" },
          confirm: {
            title: { type: "plain_text", text: "이 규칙을 적용할까요?" },
            text: { type: "mrkdwn", text: "공식 글과 숫자가 같은지 확인하셨나요? 적용하면 앱·소비 분석·AI 비서가 이 규칙으로 계산해요." },
            confirm: { type: "plain_text", text: "적용" },
            deny: { type: "plain_text", text: "취소" },
          },
        },
        {
          type: "button",
          action_id: REJECT,
          value: r.id,
          style: "danger",
          text: { type: "plain_text", text: "거절" },
        },
      ],
    },
  ];
}

/** 주간 확인 메시지: 요약 글 + 후보마다 버튼 (블록은 최대 50개라 후보는 10개까지) */
export function watchMessage(summaryText: string, candidates: RuleForSlack[]): { text: string; blocks: Block[] } {
  const blocks: Block[] = [
    { type: "section", text: { type: "mrkdwn", text: mrkdwnEscape(summaryText).slice(0, 2900) } },
  ];
  for (const r of candidates.slice(0, 10)) {
    blocks.push({ type: "divider" }, ...ruleBlocks(r));
  }
  if (candidates.length > 10) {
    blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `후보가 ${candidates.length - 10}개 더 있어요. Supabase cashback_rules 표에서 확인해 주세요.` }] });
  }
  return { text: summaryText.slice(0, 3000), blocks };
}

/** 처리한 후보의 버튼 자리를 '처리됨' 글로 바꾼 새 블록 목록 */
export function markDecided(blocks: Block[], ruleId: string, line: string): Block[] {
  return blocks.map((b) =>
    b.type === "actions" && b.block_id === ruleBlockId(ruleId)
      ? { type: "context", block_id: `done:${ruleId}`, elements: [{ type: "mrkdwn", text: line }] }
      : b
  );
}

// ---------------------------------------------------------------- 서명 확인

const enc = new TextEncoder();

function timingSafeEqual(a: string, b: string): boolean {
  const ea = enc.encode(a);
  const eb = enc.encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/**
 * 슬랙이 보낸 요청인지 확인한다(Signing Secret 으로 만든 서명 비교).
 * 5분보다 오래된 요청은 다시 보내기 공격일 수 있어 거절한다.
 */
export async function verifySlackRequest(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  signingSecret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<{ ok: boolean; reason?: string }> {
  if (!timestamp || !signature) return { ok: false, reason: "서명 헤더 없음" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 60 * 5) return { ok: false, reason: "시각이 맞지 않음" };
  const key = await crypto.subtle.importKey("raw", enc.encode(signingSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`v0:${timestamp}:${rawBody}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(`v0=${hex}`, signature) ? { ok: true } : { ok: false, reason: "서명이 다름" };
}

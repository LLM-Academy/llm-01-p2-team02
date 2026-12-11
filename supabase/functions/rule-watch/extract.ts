// 찾은 공식 글에서 캐시백 규칙(기간·요율·한도)을 Claude로 뽑는다.
// ANTHROPIC_API_KEY 가 등록돼 있을 때만 쓴다. 결과는 '후보'일 뿐이고, 사람이 확인해야 적용된다.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

import { fetchImage, type ImageData, type SourceDetail, type SourceItem } from "../_shared/rule_sources.ts";

const Pct = z.number().min(0).max(50).nullable();

export const ExtractedRules = z.object({
  is_rule_announcement: z.boolean().describe("이 글이 온통대전 캐시백 요율·충전한도·적용 기간을 새로 알리거나 바꾸는 글인가"),
  rules: z.array(z.object({
    valid_from: z.string().describe("적용 시작일 YYYY-MM-DD. 글에 없으면 빈 문자열"),
    valid_to: z.string().describe("적용 종료일 YYYY-MM-DD. 글에 없으면 빈 문자열"),
    rate_citizen: Pct.describe("일반 시민 캐시백 %. 글에 없으면 null"),
    rate_youth: Pct.describe("청년(사용자) 캐시백 %. 따로 없고 일반 시민과 같다고 적혀 있지 않으면 null"),
    rate_welfare: Pct.describe("복지대상자 캐시백 %(최대값). 없으면 null"),
    rate_good_price: Pct.describe("착한가격업소 캐시백 %. 없으면 null"),
    monthly_limit_krw: z.number().int().nullable().describe("월 충전한도(원). 없으면 null"),
    evidence_quote: z.string().describe("근거가 된 글의 문장을 그대로 짧게 인용"),
  })),
  uncertain_points: z.array(z.string()).describe("글만으로 확정할 수 없는 점(시작일 불명확, 대상 범위 등)"),
});
export type ExtractedRules = z.infer<typeof ExtractedRules>;

const SYSTEM = `너는 대전 지역화폐 '온통대전'의 캐시백 규칙을 공식 글에서 옮겨 적는 일을 한다.
- 글(과 그림)에 실제로 적힌 숫자만 옮긴다. 추측하거나 다른 기간 값을 끌어오지 않는다. 없으면 null 이나 빈 문자열.
- 날짜는 글의 작성일(아래에 준다)을 기준으로 연도를 정한다. '11월 15일까지'처럼 시작일이 없으면 valid_from 은 빈 문자열.
- 'n월부터 m월까지'는 n월 1일 ~ m월 말일로 적는다.
- 규칙이 기간마다 다르면 기간별로 나눠 rules 에 여러 개 넣는다.
- 이벤트성 추첨 캐시백, 마일리지, 가맹점 모집 안내는 규칙이 아니다.`;

export async function extractRules(
  client: Anthropic,
  item: SourceItem,
  detail: SourceDetail,
): Promise<{ result: ExtractedRules | null; error?: string; usage?: unknown }> {
  // 그림은 직접 내려받아 넣는다(주소만 주면 Claude 가 대전시 서버에서 못 받아 올 때가 있음)
  const images = (await Promise.all(detail.imageUrls.slice(0, 3).map(fetchImage)))
    .filter((x): x is ImageData => x !== null);
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = [
    ...images.map((img) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: img.media_type, data: img.data },
    })),
    {
      type: "text",
      text: `출처: ${item.source === "daejeon_story" ? "대전광역시 누리집 Story대전" : "온통대전 누리집 공지사항"}\n` +
        `제목: ${item.title}\n작성일: ${item.postedAt ?? "알 수 없음"}\n\n본문:\n${detail.text.slice(0, 6000)}`,
    },
  ];

  try {
    const res = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      system: SYSTEM,
      messages: [{ role: "user", content }],
      output_config: { effort: "low", format: zodOutputFormat(ExtractedRules) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (res.stop_reason === "refusal") return { result: null, error: "모델이 처리를 거절함", usage: res.usage };
    if (!res.parsed_output) return { result: null, error: `결과를 읽지 못함(stop_reason=${res.stop_reason})`, usage: res.usage };
    return { result: res.parsed_output, usage: res.usage };
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `Claude API 오류 ${e.status}: ${e.message}` : String(e);
    return { result: null, error: msg };
  }
}

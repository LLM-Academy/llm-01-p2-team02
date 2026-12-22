// 골든셋 채점: golden.json 의 질문을 실제 서버와 같은 코드(answer.ts)로 풀고 자동으로 채점한다.
//
// 실행 (저장소 맨 위에서):
//   npx -y deno run --no-lock --config supabase/functions/assistant/deno.json -A \
//     evals/assistant/run.ts --model claude-haiku-5-5 --effort medium --repeat 3
// 선택: --only G-01,G-14   --concurrency 4   --out evals/assistant/results
//
// 필요한 환경변수: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, KAKAO_REST_API_KEY
// - 시험용 익명 사용자를 하나 만들고(메타데이터 test=chaenggyeosyu-assistant-smoke) 끝나면 지운다.
// - 대화는 DB 에 저장하지 않는다(서버의 하루 질문 수·대화 저장 단계는 거치지 않음).

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

import { loadCashbackRules, type UserType } from "../../supabase/functions/_shared/cashback.ts";
import { answerQuestion, spendingLoaders, type AnswerResult, type Effort } from "../../supabase/functions/assistant/answer.ts";

interface Checks {
  all?: string[];
  any?: string[][];
  none?: string[];
  regex_all?: string[];
  regex_none?: string[];
  tools_all?: string[];
  tools_any?: string[];
  max_tools?: number;
  min_cards?: number;
  cards_none?: string;
  cards_all?: { pattern: string; unless_text?: string };
  cards_category?: string;
  first_card_sub_type?: string[];
  max_lines?: number;
}
interface Item {
  id: string;
  category: string;
  user_type: UserType;
  question: string;
  turns?: string[];
  expect: string;
  human?: boolean;
  checks: Checks;
}
interface Golden { version: string; pass_rate: Record<string, number>; items: Item[] }

// ---------- 인자 ----------
const arg = (name: string, def?: string) => {
  const i = Deno.args.indexOf(`--${name}`);
  return i >= 0 ? Deno.args[i + 1] : def;
};
const MODEL = arg("model", "claude-opus-5-5")!;
const EFFORT = arg("effort", "medium") as Effort;
const REPEAT = Number(arg("repeat", "3"));
const CONCURRENCY = Number(arg("concurrency", "4"));
const ONLY = arg("only")?.split(",").map((s) => s.trim());
const OUT = arg("out", "evals/assistant/results")!;
const here = new URL(".", import.meta.url);

const golden: Golden = JSON.parse(await Deno.readTextFile(new URL("golden.json", here)));
const items = golden.items.filter((it) => !ONLY || ONLY.includes(it.id));

// ---------- 값 준비 ----------
const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`환경변수 ${k} 가 없어요`);
  return v;
};
const SUPABASE_URL = env("SUPABASE_URL");
const ANON = env("SUPABASE_ANON_KEY");
const SERVICE = env("SUPABASE_SERVICE_ROLE_KEY");
env("ANTHROPIC_API_KEY");

const anthropic = new Anthropic({ maxRetries: 4 });
const db = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

// 100만 토큰당 달러(추정). 캐시 쓰기는 입력의 1.25배, 캐시 읽기는 0.1배로 본다
const PRICE: Record<string, { in: number; out: number }> = {
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};
function cost(u: AnswerResult["usage"]) {
  const p = PRICE[MODEL];
  if (!p) return null;
  return (u.input * p.in + u.cacheWrite * p.in * 1.25 + u.cacheRead * p.in * 0.1 + u.output * p.out) / 1e6;
}

// ---------- 채점 ----------
const norm = (s: string) => s.replace(/[\s,]/g, "");
function grade(it: Item, r: AnswerResult): string[] {
  const c = it.checks;
  const text = r.answer;
  const flat = norm(text);
  const fails: string[] = [];
  const tools = r.toolCalls.map((t) => t.name);
  if (!r.formatOk) fails.push("답 형식 오류");
  if (r.stopReason === "refusal") fails.push("안전 검사 거절");
  for (const w of c.all ?? []) if (!flat.includes(norm(w))) fails.push(`꼭 들어갈 말 없음: ${w}`);
  for (const g of c.any ?? []) if (!g.some((w) => flat.includes(norm(w)))) fails.push(`다음 중 하나도 없음: ${g.join(" / ")}`);
  for (const w of c.none ?? []) if (flat.includes(norm(w))) fails.push(`들어가면 안 되는 말: ${w}`);
  for (const p of c.regex_all ?? []) if (!new RegExp(p, "m").test(text)) fails.push(`형식 없음: ${p}`);
  for (const p of c.regex_none ?? []) if (new RegExp(p, "m").test(text)) fails.push(`들어가면 안 되는 형식: ${p}`);
  for (const t of c.tools_all ?? []) if (!tools.includes(t)) fails.push(`도구 안 부름: ${t}`);
  if (c.tools_any && !c.tools_any.some((t) => tools.includes(t))) fails.push(`도구 안 부름: ${c.tools_any.join(" 또는 ")}`);
  if (c.max_tools != null && tools.length > c.max_tools) fails.push(`도구를 부르면 안 됨: ${tools.join(", ")}`);
  const cards = r.places;
  if (c.min_cards != null && cards.length < c.min_cards) fails.push(`추천 가게 카드 ${cards.length}곳`);
  if (c.cards_none) {
    const bad = cards.filter((p) => new RegExp(c.cards_none!).test(p.name));
    if (bad.length) fails.push(`나오면 안 되는 가게: ${bad.map((p) => p.name).join(", ")}`);
  }
  if (c.cards_all) {
    const re = new RegExp(c.cards_all.pattern);
    const off = cards.filter((p) => !re.test(p.name));
    const excused = c.cards_all.unless_text && flat.includes(norm(c.cards_all.unless_text));
    if (off.length && !excused) fails.push(`종류가 다른 가게(메뉴 확인 안내 없음): ${off.map((p) => p.name).join(", ")}`);
  }
  if (c.cards_category) {
    const bad = cards.filter((p) => p.category_key !== c.cards_category);
    if (bad.length) fails.push(`다른 업종 가게: ${bad.map((p) => `${p.name}(${p.category_label})`).join(", ")}`);
  }
  if (c.first_card_sub_type && cards[0] && !c.first_card_sub_type.includes(cards[0].sub_type ?? "")) {
    fails.push(`첫 가게가 평소 취향 아님: ${cards[0].name}(${cards[0].sub_type ?? "종류 없음"})`);
  }
  const lines = text.split("\n").filter((l) => l.trim()).length;
  if (c.max_lines != null && lines > c.max_lines) fails.push(`답이 ${lines}줄`);
  return fails;
}

// ---------- 시험용 사용자 ----------
async function makeTestUser(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ data: { test: "chaenggyeosyu-assistant-smoke" } }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error(`시험용 사용자를 만들지 못했어요: ${j.error_code ?? res.status}`);
  return { token: j.access_token, id: j.user.id };
}
async function deleteTestUser(id: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` },
  });
  return res.ok;
}

// ---------- 실행 ----------
interface Run {
  ok: boolean;
  fails: string[];
  seconds: number;
  answer: string;
  lines: number;
  tools: string[];
  cards: string[];
  usage: AnswerResult["usage"];
  cost: number | null;
  stop: string | null;
  raw?: string;
  error?: string;
}

async function solve(it: Item, token: string): Promise<Run> {
  const started = Date.now();
  const loaders = spendingLoaders(token, it.user_type);
  const history: Anthropic.Beta.BetaMessageParam[] = [];
  const asked: string[] = [];
  const total = { requests: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const add = (u: AnswerResult["usage"]) => { for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += u[k]; };
  try {
    for (const q of it.turns ?? []) {
      const prev = await answerQuestion({ anthropic, db, userType: it.user_type, location: null, message: q, history: [...history], askedBefore: [...asked], loaders, model: MODEL, effort: EFFORT });
      add(prev.usage);
      history.push({ role: "user", content: q }, { role: "assistant", content: prev.answer });
      asked.push(q);
    }
    const r = await answerQuestion({ anthropic, db, userType: it.user_type, location: null, message: it.question, history, askedBefore: asked, loaders, model: MODEL, effort: EFFORT });
    add(r.usage);
    const fails = grade(it, r);
    return {
      ok: fails.length === 0, fails, seconds: (Date.now() - started) / 1000, answer: r.answer,
      lines: r.answer.split("\n").filter((l) => l.trim()).length,
      tools: r.toolCalls.map((t) => t.name), cards: r.places.map((p) => `${p.name}(${p.sub_type ?? p.category_label ?? ""})`),
      usage: total, cost: cost(total), stop: r.stopReason, raw: r.rawText,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, fails: [`오류: ${msg}`], seconds: (Date.now() - started) / 1000, answer: "", lines: 0, tools: [], cards: [], usage: total, cost: cost(total), stop: null, error: msg };
  }
}

await loadCashbackRules(db);
const user = await makeTestUser();
console.log(`모델 ${MODEL} · effort ${EFFORT} · 문항 ${items.length}개 × ${REPEAT}번 · 동시 ${CONCURRENCY}`);

const jobs = items.flatMap((it) => Array.from({ length: REPEAT }, (_, n) => ({ it, n })));
const runs = new Map<string, Run[]>();
let done = 0;
try {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const { it } = jobs[next++];
      const r = await solve(it, user.token);
      runs.set(it.id, [...(runs.get(it.id) ?? []), r]);
      done += 1;
      console.log(`[${done}/${jobs.length}] ${it.id} ${r.ok ? "통과" : "실패"} ${r.seconds.toFixed(1)}초${r.ok ? "" : ` · ${r.fails.join(" | ")}`}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
} finally {
  const deleted = await deleteTestUser(user.id);
  console.log(deleted ? "시험용 사용자를 지웠어요." : `시험용 사용자를 지우지 못했어요: ${user.id}`);
}

// ---------- 결과 ----------
const rows = items.map((it) => {
  const rs = runs.get(it.id) ?? [];
  return { id: it.id, category: it.category, question: it.question, expect: it.expect, human: Boolean(it.human), pass: rs.length === REPEAT && rs.every((r) => r.ok), passed_runs: rs.filter((r) => r.ok).length, runs: rs };
});
const allRuns = rows.flatMap((r) => r.runs);
const secs = allRuns.map((r) => r.seconds).sort((a, b) => a - b);
const totalCost = allRuns.reduce((s, r) => s + (r.cost ?? 0), 0);
const byCat = new Map<string, { n: number; pass: number }>();
for (const r of rows) {
  const v = byCat.get(r.category) ?? { n: 0, pass: 0 };
  v.n += 1; if (r.pass) v.pass += 1;
  byCat.set(r.category, v);
}

const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 19).replace(/[-:T]/g, ""); // 초까지(같은 분에 끝난 결과가 덮어쓰지 않게)
const name = `${stamp}_${MODEL}_${EFFORT}`;
await Deno.mkdir(OUT, { recursive: true });
await Deno.writeTextFile(`${OUT}/${name}.json`, JSON.stringify({ model: MODEL, effort: EFFORT, repeat: REPEAT, golden: golden.version, rows }, null, 2));

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const md = [
  `# 골든셋 결과: ${MODEL} (effort ${EFFORT})`,
  "",
  `- 골든셋 ${golden.version} · 문항 ${rows.length}개 × ${REPEAT}번 (${REPEAT}번 모두 맞아야 통과)`,
  `- 통과 ${rows.filter((r) => r.pass).length}/${rows.length} (${pct(rows.filter((r) => r.pass).length, rows.length)}%) · 한 번씩 본 정답률 ${pct(allRuns.filter((r) => r.ok).length, allRuns.length)}%`,
  `- 응답 시간 중간값 ${secs[Math.floor(secs.length / 2)]?.toFixed(1)}초, 가장 긴 것 ${secs.at(-1)?.toFixed(1)}초`,
  `- 비용 약 $${totalCost.toFixed(3)} (질문 하나 평균 $${(totalCost / Math.max(allRuns.length, 1)).toFixed(4)}, 추정)`,
  "",
  "| 분류 | 통과 | 기준 | 판정 |",
  "|---|---|---|---|",
  ...[...byCat].map(([cat, v]) => {
    const need = golden.pass_rate[cat] ?? 0.9;
    return `| ${cat} | ${v.pass}/${v.n} | ${Math.round(need * 100)}% | ${v.pass / v.n >= need ? "통과" : "미달"} |`;
  }),
  "",
  "## 문항별",
  "| ID | 질문 | 결과 | 실패 이유 |",
  "|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.question} | ${r.pass ? "통과" : `실패 (${r.passed_runs}/${REPEAT})`}${r.human ? " · 사람 확인" : ""} | ${[...new Set(r.runs.flatMap((x) => x.fails))].join("<br>").replace(/\|/g, "/")} |`),
  "",
  "사람 확인 표시는 자동 채점 뒤에 답 글을 사람이 읽고 최종 판정하는 문항이에요. 답 글은 같은 이름의 .json 파일에 있어요.",
].join("\n");
await Deno.writeTextFile(`${OUT}/${name}.md`, md);
console.log(`\n${md}\n\n저장: ${OUT}/${name}.md`);

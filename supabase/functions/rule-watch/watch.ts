// 캐시백 규칙 감시: 공식 출처에서 새 글·바뀐 공지를 찾아 기록하고, 규칙 기간이 끝나 가면 알린다.
// Claude 키가 있으면 찾은 글에서 요율을 뽑아 cashback_rules 에 '후보(pending)'로 넣는다. 적용은 사람이 한다.
import type Anthropic from "@anthropic-ai/sdk";

import {
  extractHints,
  listCityPosts,
  listOntongNotices,
  looksRuleRelated,
  readCityPost,
  readOntongNotice,
  type SourceDetail,
  type SourceItem,
} from "../_shared/rule_sources.ts";
import { extractRules, type ExtractedRules } from "./extract.ts";

export interface Finding {
  source: "daejeon_story" | "ontong_notice" | "expiry";
  item_key: string;
  version: string;
  title: string;
  url: string | null;
  posted_at: string | null;
  hints: string[];
  image_urls: string[];
  is_relevant: boolean;
  status: "baseline" | "new" | "extracted" | "ignored";
  candidate_rule_ids?: string[];
  extract_error?: string | null;
}

export interface RuleRow {
  id: string;
  valid_from: string;
  valid_to: string;
  rate_citizen: number;
  rate_youth: number;
  rate_welfare: number;
  rate_good_price: number;
  monthly_limit_krw: number;
  status: "active" | "pending" | "retired";
}

export interface PendingRule extends Omit<RuleRow, "status"> {
  status: "pending";
  confidence: "official";
  sources: string[];
  note: string;
  verified_at: string;
}

/** 저장소(팀 DB). 시험할 때는 메모리 저장소로 바꿔 끼운다. */
export interface WatchStore {
  seenKeys(source: Finding["source"]): Promise<Set<string>>; // `${item_key}|${version}`
  insertFinding(f: Finding): Promise<number | null>; // 이미 있으면 null
  updateFinding(id: number, patch: Partial<Finding>): Promise<void>;
  rules(): Promise<RuleRow[]>; // active + pending
  insertPendingRules(rows: PendingRule[]): Promise<void>;
}

export interface Sources {
  listCityPosts: typeof listCityPosts;
  readCityPost: typeof readCityPost;
  listOntongNotices: typeof listOntongNotices;
  readOntongNotice: typeof readOntongNotice;
}
export const liveSources: Sources = { listCityPosts, readCityPost, listOntongNotices, readOntongNotice };

export interface WatchReport {
  checked_at: string;
  sources: Record<string, { items: number; new: number; error?: string }>;
  new_findings: { source: string; title: string; url: string | null; posted_at: string | null; relevant: boolean; hints: string[]; candidates: string[]; extract_error?: string | null }[];
  expiry: { latest_rule_ends: string; days_left: number; next_rule_registered: boolean } | null;
  claude: "used" | "no_key";
  candidates_added: number;
  candidate_rules: PendingRule[]; // 이번에 만든 후보(슬랙 버튼용)
  changes: Record<string, string[]>; // 후보 id → 지금 규칙과 달라진 점
  should_notify: boolean; // 매주 알린다(변동 없음도 알림)
}

const CITY_KEYWORDS = ["온통대전", "캐시백"];
const EXPIRY_WARN_DAYS = 21;

const kstToday = (now: Date) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

const FIELDS = [
  ["rate_citizen", "일반"],
  ["rate_youth", "청년"],
  ["rate_welfare", "복지대상자"],
  ["rate_good_price", "착한가격업소"],
  ["monthly_limit_krw", "월 충전한도"],
] as const;
type Field = (typeof FIELDS)[number][0];

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const fmt = (f: Field, v: number) => f === "monthly_limit_krw" ? `${Math.round(v / 10_000)}만 원` : `${Number(v)}%`;
const nextDay = (d: string) => new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10);

/**
 * 후보가 지금 적용 중인 규칙과 무엇이 다른지. 글에서 실제로 찾은 값(found)만 비교한다.
 * 다른 점이 없고 기간도 모두 덮여 있으면 null(=변동 없음).
 */
export function describeChanges(
  c: Pick<RuleRow, "valid_from" | "valid_to" | Field>,
  found: Set<Field>,
  active: RuleRow[],
): string[] | null {
  const overlaps = active
    .filter((r) => r.valid_from <= c.valid_to && r.valid_to >= c.valid_from)
    .sort((a, b) => a.valid_from.localeCompare(b.valid_from));
  if (!overlaps.length) {
    const vals = FIELDS.filter(([f]) => found.has(f)).map(([f, label]) => `${label} ${fmt(f, c[f])}`);
    return [`새 기간 ${md(c.valid_from)}~${md(c.valid_to)}: ${vals.join(", ")} (지금은 등록된 규칙이 없어요)`];
  }
  const lines: string[] = [];
  let cursor = c.valid_from;
  let gap = false;
  for (const r of overlaps) {
    if (r.valid_from > cursor) gap = true;
    const from = r.valid_from > c.valid_from ? r.valid_from : c.valid_from;
    const to = r.valid_to < c.valid_to ? r.valid_to : c.valid_to;
    const diffs = FIELDS
      .filter(([f]) => found.has(f) && Number(r[f]) !== Number(c[f]))
      .map(([f, label]) => `${label} ${fmt(f, r[f])} → ${fmt(f, c[f])}`);
    if (diffs.length) lines.push(`${md(from)}~${md(to)}: ${diffs.join(", ")}`);
    if (nextDay(r.valid_to) > cursor) cursor = nextDay(r.valid_to);
  }
  if (gap || cursor <= c.valid_to) lines.push("이 기간 중 등록된 규칙이 없던 날이 있어요");
  return lines.length ? lines : null;
}

/** 후보 규칙 만들기. 글에 없는 값은 그 날짜에 적용 중인 규칙 값으로 채우고 메모에 남긴다. */
export function toPendingRules(
  findingId: number,
  item: SourceItem,
  extracted: ExtractedRules,
  existing: RuleRow[],
  today: string,
): { rows: PendingRule[]; skipped: string[]; changes: Record<string, string[]> } {
  const rows: PendingRule[] = [];
  const changes: Record<string, string[]> = {};
  const skipped: string[] = [];
  const active = existing.filter((r) => r.status === "active").sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  extracted.rules.forEach((x, i) => {
    if (!isDate(x.valid_from) || !isDate(x.valid_to) || x.valid_from > x.valid_to) {
      skipped.push(`기간이 분명하지 않음: "${x.evidence_quote}"`);
      return;
    }
    if (x.rate_citizen == null && x.rate_welfare == null) {
      skipped.push(`요율이 없음: "${x.evidence_quote}"`);
      return;
    }
    const base = active.find((r) => r.valid_from <= x.valid_from && x.valid_from <= r.valid_to) ?? active[0];
    const filled: string[] = [];
    const pick = (v: number | null, name: string, fallback: number | undefined) => {
      if (v != null) return v;
      filled.push(name);
      return fallback ?? 0;
    };
    const citizen = pick(x.rate_citizen, "일반 요율", base?.rate_citizen);
    const found = new Set<Field>();
    if (x.rate_citizen != null) found.add("rate_citizen");
    if (x.rate_youth != null) found.add("rate_youth");
    if (x.rate_welfare != null) found.add("rate_welfare");
    if (x.rate_good_price != null) found.add("rate_good_price");
    if (x.monthly_limit_krw != null) found.add("monthly_limit_krw");
    const id = `pending-${findingId}-${i + 1}`;
    const candidate = {
      valid_from: x.valid_from,
      valid_to: x.valid_to,
      rate_citizen: citizen,
      rate_youth: x.rate_youth ?? citizen,
      rate_welfare: pick(x.rate_welfare, "복지대상자 요율", base?.rate_welfare),
      rate_good_price: pick(x.rate_good_price, "착한가격업소 요율", base?.rate_good_price),
      monthly_limit_krw: pick(x.monthly_limit_krw, "월 한도", base?.monthly_limit_krw),
    };
    const diff = describeChanges(candidate, found, active);
    if (!diff) {
      skipped.push(`이미 등록된 규칙과 같음: ${x.valid_from}~${x.valid_to}`);
      return;
    }
    changes[id] = diff;
    rows.push({
      id,
      ...candidate,
      status: "pending",
      confidence: "official",
      sources: [item.url],
      note: [
        `자동 추출 후보(${item.title}, ${item.postedAt ?? "날짜 미상"}). 근거: "${x.evidence_quote}"`,
        filled.length ? `글에 없어 기존 규칙 값으로 채움: ${filled.join(", ")}` : "",
        extracted.uncertain_points.length ? `불확실: ${extracted.uncertain_points.join(" / ")}` : "",
      ].filter(Boolean).join(" · "),
      verified_at: today,
    });
  });
  return { rows, skipped, changes };
}

export async function runWatch(opts: {
  store: WatchStore;
  sources?: Sources;
  claude?: Anthropic | null;
  now?: Date;
}): Promise<WatchReport> {
  const { store, claude = null } = opts;
  const sources = opts.sources ?? liveSources;
  const now = opts.now ?? new Date();
  const today = kstToday(now);
  const report: WatchReport = {
    checked_at: now.toISOString(),
    sources: {},
    new_findings: [],
    expiry: null,
    claude: claude ? "used" : "no_key",
    candidates_added: 0,
    candidate_rules: [],
    changes: {},
    should_notify: true,
  };

  // 1. 목록 모으기 (한 출처가 실패해도 나머지는 계속)
  const lists: { source: "daejeon_story" | "ontong_notice"; load: () => Promise<SourceItem[]> }[] = [
    {
      source: "daejeon_story",
      load: async () => {
        const all: SourceItem[] = [];
        for (const kw of CITY_KEYWORDS) {
          for (const it of await sources.listCityPosts(kw)) if (!all.some((x) => x.key === it.key)) all.push(it);
        }
        return all;
      },
    },
    { source: "ontong_notice", load: () => sources.listOntongNotices() },
  ];

  for (const { source, load } of lists) {
    const stat: { items: number; new: number; error?: string } = { items: 0, new: 0 };
    report.sources[source] = stat;
    let items: SourceItem[];
    try {
      items = await load();
    } catch (e) {
      stat.error = String(e instanceof Error ? e.message : e);
      continue;
    }
    stat.items = items.length;
    const seen = await store.seenKeys(source);
    // 처음 돌릴 때는 지금 있는 글을 '기준선'으로만 저장하고 알리지 않는다
    const firstRun = seen.size === 0;

    for (const item of items) {
      if (seen.has(`${item.key}|${item.version}`)) continue;
      let detail: SourceDetail = { text: "", imageUrls: [] };
      let readError: string | null = null;
      if (!firstRun) {
        try {
          detail = item.source === "daejeon_story"
            ? await sources.readCityPost(item.key)
            : await sources.readOntongNotice(item.key);
        } catch (e) {
          readError = `본문을 읽지 못함: ${e instanceof Error ? e.message : e}`;
        }
      }
      const relevant = looksRuleRelated(`${item.title}\n${detail.text}`);
      const finding: Finding = {
        source: item.source,
        item_key: item.key,
        version: item.version,
        title: item.title,
        url: item.url,
        posted_at: item.postedAt,
        hints: extractHints(detail.text),
        image_urls: detail.imageUrls,
        is_relevant: relevant,
        status: firstRun ? "baseline" : relevant ? "new" : "ignored",
        extract_error: readError,
      };
      const id = await store.insertFinding(finding);
      if (id == null || firstRun) continue;
      stat.new++;

      // 2. Claude 로 요율 뽑기 (키가 있을 때만)
      let candidates: string[] = [];
      let extractError: string | null = readError; // 진짜 오류(못 읽음)
      let skippedNote: string | null = null; // 후보로 안 만든 이유(같음·기간 불분명 등)
      if (relevant && claude && !readError) {
        const { result, error } = await extractRules(claude, item, detail);
        if (error) extractError = error;
        else if (result?.is_rule_announcement && result.rules.length) {
          const { rows, skipped, changes } = toPendingRules(id, item, result, await store.rules(), today);
          Object.assign(report.changes, changes);
          if (rows.length) {
            await store.insertPendingRules(rows);
            candidates = rows.map((r) => r.id);
            report.candidates_added += rows.length;
            report.candidate_rules.push(...rows);
          }
          if (skipped.length) skippedNote = skipped.join(" / ");
        }
        await store.updateFinding(id, {
          status: candidates.length ? "extracted" : "new",
          candidate_rule_ids: candidates,
          extract_error: [extractError, skippedNote].filter(Boolean).join(" / ") || null,
        });
      }
      report.new_findings.push({
        source: item.source,
        title: item.title,
        url: item.url,
        posted_at: item.postedAt,
        relevant,
        hints: finding.hints,
        candidates,
        extract_error: extractError,
      });
    }
  }

  // 3. 규칙 기간 만료 확인: 적용 중인 마지막 규칙이 곧 끝나는데 다음 규칙(적용·후보)이 없으면 알린다
  const rules = await store.rules();
  const active = rules.filter((r) => r.status === "active");
  if (active.length) {
    const lastEnd = active.map((r) => r.valid_to).sort().at(-1)!;
    const nextRegistered = rules.some((r) => r.valid_from > lastEnd);
    const daysLeft = daysBetween(today, lastEnd);
    if (daysLeft <= EXPIRY_WARN_DAYS) {
      report.expiry = { latest_rule_ends: lastEnd, days_left: daysLeft, next_rule_registered: nextRegistered };
      if (!nextRegistered) {
        await store.insertFinding({
          source: "expiry",
          item_key: lastEnd,
          version: "",
          title: `등록된 캐시백 규칙이 ${lastEnd}에 끝남`,
          url: null,
          posted_at: today,
          hints: [],
          image_urls: [],
          is_relevant: true,
          status: "new",
        });
      }
    }
  }

  // 매주 한 번 꼭 알린다: 바뀐 게 없으면 '변동 없음'
  report.should_notify = true;
  return report;
}

/**
 * 팀 알림용 짧은 글. 바뀐 점만 알린다.
 *   - 후보가 있으면: 몇 건 바뀌었는지(자세한 내용과 버튼은 후보마다 따로 붙음)
 *   - 새 글이 있는데 자동으로 못 읽었으면: 사람이 볼 링크
 *   - 그 밖에는: 이번 주 변동 없음
 */
export function formatReport(r: WatchReport): string {
  const day = kstToday(new Date(r.checked_at));
  const lines: string[] = [];
  const relevant = r.new_findings.filter((f) => f.relevant);
  const unread = relevant.filter((f) => !f.candidates.length && (r.claude === "no_key" || f.extract_error));

  if (r.candidate_rules.length) {
    lines.push(`🔔 *캐시백 규칙이 바뀌었어요* (${day} 주간 확인)`);
    lines.push(`바뀐 점 ${r.candidate_rules.length}건이에요. 공식 글과 같은지 확인하고 [적용] 또는 [거절]을 눌러 주세요.`);
  } else if (unread.length) {
    lines.push(`👀 *새 공식 글이 있어요. 직접 확인해 주세요* (${day} 주간 확인)`);
  } else {
    lines.push(`✅ *이번 주는 캐시백 규칙 변동이 없어요* (${day} 주간 확인)`);
    if (relevant.length) lines.push(`새 공식 글 ${relevant.length}건을 읽었는데 규칙 변동은 없었어요.`);
  }
  for (const f of unread) {
    lines.push(`• ${f.posted_at ?? ""} ${f.title}${f.url ? ` ${f.url}` : ""}`);
    lines.push(r.claude === "no_key" ? "   Claude 키가 없어 자동으로 읽지 못했어요." : `   자동으로 읽지 못했어요: ${f.extract_error}`);
  }
  if (r.expiry && !r.expiry.next_rule_registered) {
    lines.push(`⚠ 지금 규칙은 ${md(r.expiry.latest_rule_ends)}에 끝나요(${r.expiry.days_left}일 남음). 그다음 규칙은 아직 공식 발표가 없어요.`);
  }
  for (const [name, s] of Object.entries(r.sources)) if (s.error) lines.push(`⚠ ${name} 읽기 실패: ${s.error}`);
  return lines.join("\n");
}

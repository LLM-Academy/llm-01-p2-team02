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
  should_notify: boolean;
}

const CITY_KEYWORDS = ["온통대전", "캐시백"];
const EXPIRY_WARN_DAYS = 21;

const kstToday = (now: Date) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** 후보 규칙 만들기. 글에 없는 값은 그 날짜에 적용 중인 규칙 값으로 채우고 메모에 남긴다. */
export function toPendingRules(
  findingId: number,
  item: SourceItem,
  extracted: ExtractedRules,
  existing: RuleRow[],
  today: string,
): { rows: PendingRule[]; skipped: string[] } {
  const rows: PendingRule[] = [];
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
    const sameAsActive = active.some((r) =>
      r.valid_from === x.valid_from && r.valid_to === x.valid_to && Number(r.rate_citizen) === citizen &&
      (x.rate_welfare == null || Number(r.rate_welfare) === x.rate_welfare)
    );
    if (sameAsActive) {
      skipped.push(`이미 등록된 규칙과 같음: ${x.valid_from}~${x.valid_to}`);
      return;
    }
    rows.push({
      id: `pending-${findingId}-${i + 1}`,
      valid_from: x.valid_from,
      valid_to: x.valid_to,
      rate_citizen: citizen,
      rate_youth: x.rate_youth ?? citizen,
      rate_welfare: pick(x.rate_welfare, "복지대상자 요율", base?.rate_welfare),
      rate_good_price: pick(x.rate_good_price, "착한가격업소 요율", base?.rate_good_price),
      monthly_limit_krw: pick(x.monthly_limit_krw, "월 한도", base?.monthly_limit_krw),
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
  return { rows, skipped };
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
    should_notify: false,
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
      let extractError: string | null = readError;
      if (relevant && claude && !readError) {
        const { result, error } = await extractRules(claude, item, detail);
        if (error) extractError = error;
        else if (result?.is_rule_announcement && result.rules.length) {
          const { rows, skipped } = toPendingRules(id, item, result, await store.rules(), today);
          if (rows.length) {
            await store.insertPendingRules(rows);
            candidates = rows.map((r) => r.id);
            report.candidates_added += rows.length;
          }
          if (skipped.length) extractError = skipped.join(" / ");
        }
        await store.updateFinding(id, {
          status: candidates.length ? "extracted" : "new",
          candidate_rule_ids: candidates,
          extract_error: extractError,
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

  report.should_notify =
    report.new_findings.some((f) => f.relevant) ||
    Boolean(report.expiry && !report.expiry.next_rule_registered) ||
    Object.values(report.sources).some((s) => s.error);
  return report;
}

/** 팀 알림용 짧은 글 */
export function formatReport(r: WatchReport): string {
  const lines = [`[챙겼슈] 캐시백 규칙 주간 확인 (${kstToday(new Date(r.checked_at))})`];
  const relevant = r.new_findings.filter((f) => f.relevant);
  if (relevant.length) {
    lines.push(`새 공식 글 ${relevant.length}건:`);
    for (const f of relevant) {
      lines.push(`- ${f.posted_at ?? ""} ${f.title}${f.url ? ` ${f.url}` : ""}`);
      for (const h of f.hints.slice(0, 3)) lines.push(`    · ${h}`);
      if (f.candidates.length) lines.push(`    → 후보 규칙 ${f.candidates.join(", ")} 저장됨. 확인 후 적용해 주세요.`);
      else if (r.claude === "no_key") lines.push("    → Claude 키가 없어 요율은 사람이 확인해야 해요.");
      if (f.extract_error) lines.push(`    ! ${f.extract_error}`);
    }
  } else {
    lines.push("새 공식 글 없음.");
  }
  if (r.expiry && !r.expiry.next_rule_registered) {
    lines.push(`⚠ 등록된 마지막 규칙이 ${r.expiry.latest_rule_ends}에 끝나요(${r.expiry.days_left}일 남음). 다음 규칙이 아직 없어요.`);
  }
  for (const [name, s] of Object.entries(r.sources)) if (s.error) lines.push(`⚠ ${name} 읽기 실패: ${s.error}`);
  return lines.join("\n");
}

// 캐시백 규칙 변동을 감시할 공식 출처 읽기.
//  ① 대전시 누리집 'Story대전'(공보담당관 글): 요율·한도가 글자로 적혀 있다. 제목 검색으로 목록을 받는다.
//  ② 온통대전 누리집 공지사항: 공지 목록 데이터(JSON). 본문은 주로 그림이다.
// 글 전문은 저장하지 않는다(공공누리 조건). 요율·한도가 들어간 짧은 문장과 링크만 남긴다.

const UA = "chaenggyeosyu-rule-watch/1.0";
const TIMEOUT_MS = 20_000;

const CITY = "https://www.daejeon.go.kr";
const CITY_LIST = `${CITY}/drh/drhStoryDaejeonList.do`;
export const cityPostUrl = (seq: string) =>
  `${CITY}/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=${seq}`;

const ONTONG = "https://ontongdaejeoncard.kr";

export interface SourceItem {
  source: "daejeon_story" | "ontong_notice";
  key: string; // 글 번호
  version: string; // 수정되면 바뀌는 값(공지 수정 시각 등). 없으면 ''
  title: string;
  url: string;
  postedAt: string | null; // YYYY-MM-DD
}

export interface SourceDetail {
  text: string; // 본문(태그 제거)
  imageUrls: string[]; // 본문 그림(절대 주소)
}

async function get(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res;
}

export interface ImageData {
  media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
  data: string; // base64
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
const MAX_IMAGE_BYTES = 3_500_000; // base64 로 늘어나도 Claude 한도(5MB) 안에 들도록

/**
 * 공식 글의 그림을 우리가 직접 내려받는다.
 * (Claude 에 주소만 주면 대전시 서버에서 그림을 못 받아 오는 경우가 있어서)
 * 못 받거나 그림이 아니거나 너무 크면 null.
 */
export async function fetchImage(url: string): Promise<ImageData | null> {
  try {
    const res = await get(url);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const media = IMAGE_TYPES.find((t) => t === (type === "image/jpg" ? "image/jpeg" : type));
    if (!media) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { media_type: media, data: btoa(bin) };
  } catch {
    return null;
  }
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");

/** HTML → 줄 단위 글자. 숫자와 '%'가 따로 쪼개진 줄을 이어 붙인다. */
export function htmlToText(html: string): string {
  const noScript = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
  const blocks = noScript
    .replace(/<\s*(br|\/p|\/div|\/li|\/h\d|\/tr)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decode(blocks)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const RULE_WORDS = /캐시백|충전\s*한도|충전한도|할인율|적립률/;

/** 규칙과 관련 있어 보이는 글인지(제목·본문에 캐시백·충전한도 등) */
export const looksRuleRelated = (s: string) => RULE_WORDS.test(s);

/** 요율·한도·기간이 들어 있는 짧은 문장만 뽑는다(최대 12개, 각 160자). */
export function extractHints(text: string): string[] {
  const flat = text.replace(/\n/g, " ").replace(/\s+/g, " ");
  const sentences = flat.split(/(?<=[.!?])\s+|(?<=다\.)\s*/);
  const out: string[] = [];
  for (const s of sentences) {
    if (!/\d+(\.\d+)?\s*%|만\s*원|한도/.test(s)) continue;
    if (!RULE_WORDS.test(s) && !/\d+\s*월|\d+\s*일/.test(s)) continue;
    const t = s.trim().slice(0, 160);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}

// ---------------------------------------------------------------- ① 대전시 Story대전

/** 제목에 검색어가 들어간 최근 글(첫 쪽, 보통 10개). */
export async function listCityPosts(keyword: string): Promise<SourceItem[]> {
  const body = new URLSearchParams({
    boardId: "blog_0001", menuSeq: "1479", pageIndex: "1", searchCondition: "TITLE", searchKeyword: keyword,
  });
  const html = await (await get(CITY_LIST, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })).text();
  if (/<title>\s*error\s*<\/title>/i.test(html)) throw new Error("대전시 목록이 오류 화면을 돌려줌");

  const items: SourceItem[] = [];
  const re = /ntatcSeq=(\d+)">([\s\S]{0,1500}?)<\/a>/g;
  for (const m of html.matchAll(re)) {
    const text = htmlToText(m[2]).split("\n");
    const title = text[0] ?? "";
    const date = m[2].match(/(20\d{2}-\d{2}-\d{2})/)?.[1] ?? null;
    if (!title || !date) continue; // 메뉴 링크 등은 날짜가 없다
    if (items.some((x) => x.key === m[1])) continue;
    items.push({ source: "daejeon_story", key: m[1], version: "", title, url: cityPostUrl(m[1]), postedAt: date });
  }
  return items;
}

export async function readCityPost(seq: string): Promise<SourceDetail> {
  const html = await (await get(cityPostUrl(seq))).text();
  const text = htmlToText(html);
  // 본문은 '작성일' 다음부터 저작권 문구('저작물은') 전까지
  const start = text.indexOf("작성일");
  const end = text.indexOf("저작물은", start);
  const bodyText = start >= 0 ? text.slice(start, end > start ? end : undefined) : text;
  const imageUrls = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((src) => /upload|editor|board/i.test(src))
    .map((src) => new URL(src, CITY).toString());
  return { text: bodyText.slice(0, 8000), imageUrls: [...new Set(imageUrls)].slice(0, 5) };
}

// ---------------------------------------------------------------- ② 온통대전 공지

interface OntongNotice {
  notice_no: number;
  notice_date: string;
  notice_title: string;
  notice_regdate?: string;
  notice_update?: string;
}

export async function listOntongNotices(): Promise<SourceItem[]> {
  const res = await get(`${ONTONG}/board/notice/list/data`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ keyword: "", pageno: "1" }),
  });
  const json = await res.json() as { message?: string; data?: { list?: OntongNotice[]; listTop?: OntongNotice[] } };
  if (json.message !== "success" || !json.data) throw new Error("온통대전 공지 목록 형식이 바뀜");
  const all = [...(json.data.listTop ?? []), ...(json.data.list ?? [])];
  const seen = new Set<number>();
  return all
    .filter((n) => (seen.has(n.notice_no) ? false : (seen.add(n.notice_no), true)))
    .map((n) => ({
      source: "ontong_notice" as const,
      key: String(n.notice_no),
      // 공지를 고치면 notice_update 가 바뀐다 → 새로 본 것으로 친다
      version: (n.notice_update || n.notice_regdate || "").slice(0, 19),
      title: n.notice_title,
      url: `${ONTONG}/board/notice/list`, // 상세는 POST 라 링크로 열 수 없다
      postedAt: n.notice_date?.slice(0, 10) ?? null,
    }));
}

export async function readOntongNotice(no: string): Promise<SourceDetail> {
  const html = await (await get(`${ONTONG}/board/notice/detail`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ notice_no: no }),
  })).text();
  const text = htmlToText(html);
  const imageUrls = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((src) => /\/upload\//.test(src))
    .map((src) => new URL(src, ONTONG).toString());
  // 공지 안에 걸린 안내 페이지(예: 추가 캐시백 안내) 글자도 함께 읽는다
  const linked = [...html.matchAll(/https:\/\/cdn\.nmcs\.co\.kr\/[^\s"'<]+\.html/g)].map((m) => m[0]).slice(0, 2);
  let linkedText = "";
  for (const url of linked) {
    try {
      linkedText += "\n" + htmlToText(await (await get(url)).text());
    } catch {
      // 연결된 안내 페이지를 못 읽어도 공지 자체는 남긴다
    }
  }
  const start = text.indexOf("온통대전입니다");
  const body = (start >= 0 ? text.slice(start, start + 3000) : text.slice(0, 3000)) + linkedText.slice(0, 3000);
  return { text: body, imageUrls: [...new Set(imageUrls)].slice(0, 5) };
}

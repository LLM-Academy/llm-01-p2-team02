"use client";

/**
 * AI 비서(챗봇). 질문은 AI 비서 서버(Supabase Edge Function `assistant`)로 보내요.
 * 서버가 소비 분석·가맹점·캐시백 규칙을 DB에서 찾아 답하고, 답에 나온 가게를 카드로 같이 줘요.
 * 서버가 답하지 못하면 이유를 알려 주고, 질문 낱말로 고른 앱 안 기본 안내를 대신 보여 줘요.
 */
import { useEffect, useRef, useState } from "react";
import { CAT, KWU, SUG, UPN, type UpKey } from "@/data/mockup";
import { useNearMerchants } from "@/lib/merchantsApi";
import { dist, distLabel, kindLabel, p1, stats, UP_KEYS, won, type AnswerKind } from "@/lib/cashback";
import { rateOn, ruleNow } from "@/data/rules";
import { useApp, type AppState } from "@/lib/appState";
import { fetchSuggestions, type AiReply, type Course, type Suggestion } from "@/lib/assistantApi";
import { KakaoMap, type Pin } from "@/components/KakaoMap";
import { CourseRouteLink } from "@/components/MapLink";
import { fetchRoute, fmtDistance, fmtDuration, type Route } from "@/lib/directions";
import type { Place } from "@/data/mockup";
import { FIXED_KEY, FIXED_LOCATION } from "@/lib/useLocation";
import { Screen, TabBar, TopBar } from "@/components/AppFrame";
import { AppIcon, Icon } from "@/components/Icon";
import { PlaceCard } from "@/components/parts";

const Go = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => <button onClick={onClick}>{children}<Icon n="right" s={16} w={2} /></button>;

function Answer({ k, q, S }: { k: AnswerKind; q?: string; S: AppState }) {
  const { set, go, openSheet, ask } = useApp();
  const now = Number(S.today.slice(5, 7)) || 12, t = stats(S.tx, 2026, now);
  switch (k) {
    case "cafe": {
      const c = t.cats.find((x) => x.k === "cafe") || { v: 0, n: 0, miss: 0, onN: 0 };
      return <>
        <p>이번 달 카페 소비 내역을 분석했어요.</p>
        <div className="dc"><div className="rowb"><span className="t2">카페 총 지출</span><b className="num">{won(c.v)}</b></div><div className="rowb"><span className="t2">예상 추가 혜택</span><b className="num o">{won(c.miss)}</b></div><div className="rowb xs"><span className="t3" style={{ whiteSpace: "nowrap" }}>분석한 결제</span><span className="t3">{c.n}건 · 캐시백 받은 {c.onN}건</span></div></div>
        <p className="xs t3">가맹점에서 다른 카드로 낸 결제를 온통대전으로 냈다면 받았을 예상 금액이에요.</p>
        <div className="acts">
          <Go onClick={() => { set((d) => { Object.assign(d.tm, { f: "all", cat: "cafe", u: "", q: "" }); }); go("/transactions"); }}>분석한 결제 내역 보기</Go>
          <Go onClick={() => { set((d) => { d.cmp = { sel: "" }; }); const c = S.tx.filter((x) => x.u === "cafe" && x.p !== "on").sort((a, b) => b.m - a.m || b.d - a.d)[0]; if (c) go(`/recommend/${c.id}`); }}>주변 대체 가맹점 확인하기</Go>
          <Go onClick={() => openSheet("why")}>답변 근거 확인</Go>
        </div>
      </>;
    }
    case "limit":
      return <>
        <p>이번 달 남은 혜택 적용 한도는 <b className="num">{won(t.left)}</b>이에요.</p>
        <div className="dc"><div className="bar"><i style={{ width: `${((t.on / t.limit) * 100).toFixed(1)}%` }} /></div><div className="rowb xs"><span className="t2">사용 {won(t.on)} · {p1(t.on, t.limit)}%</span><span className="t2">월 한도 {won(t.limit)}</span></div></div>
        <p className="xs t3">혜택 적용 한도는 캐시백이 붙는 결제 금액의 한도예요. 받은 캐시백 금액이 아니에요.</p>
        <div className="acts"><Go onClick={() => go("/benefit")}>혜택·한도 관리 보기</Go></div>
      </>;
    case "near":
      return <Near q={q} S={S} />;
    case "analysis": {
      const top = t.cats[0];
      if (!top) return <p>{now}월 결제 내역이 없어요.</p>;
      return <>
        <p>{now}월 소비를 요약했어요.</p>
        <div className="dc"><div className="rowb"><span className="t2">총 지출</span><b className="num">{won(t.total)}</b></div><div className="rowb"><span className="t2">가장 많이 쓴 곳</span><b>{CAT[top.k].n} <span className="num">{p1(top.v, t.total)}%</span></b></div><div className="rowb"><span className="t2">온통대전 사용 비율</span><b className="num">{p1(t.on, t.total)}%</b></div><div className="rowb"><span className="t2">놓친 예상 캐시백</span><b className="num o">{won(t.missed)}</b></div></div>
        <div className="acts"><Go onClick={() => go("/analysis")}>소비 분석 보기</Go><Go onClick={() => go("/report")}>월간 리포트 보기</Go></div>
      </>;
    }
    case "rate":
      return <>
        <p>온통대전 가맹점에서 온통대전으로 내면 캐시백을 받아요. 착한가격업소는 더 높을 수 있어요.</p>
        <div className="dc"><div className="rowb"><span className="t2">일반 가맹점</span><b className="num">{rateOn(ruleNow(), S.utype)}%</b></div><div className="rowb"><span className="t2">착한가격업소</span><b className="num o">{rateOn(ruleNow(), S.utype, true)}%</b></div></div>
        <div className="acts"><Go onClick={() => ask("캐시백 높은 가맹점 추천해 줘")}>캐시백 높은 가맹점 추천받기</Go><Go onClick={() => openSheet("rules")}>혜택 규칙 자세히 보기</Go></div>
      </>;
    case "charge":
      return <><p>충전은 온통대전 앱에서 해요. &apos;충전하기&apos;를 누르고 금액을 넣으면 돼요. 챙겼슈?에서는 충전할 수 없어요.</p><div className="acts"><Go onClick={() => ask("캐시백 높은 가맹점 추천해 줘")}>쓸 수 있는 가맹점 찾기</Go></div></>;
    case "policy":
      return <><p>정책지원금 개인별 추천은 거주 지역·연령대 정보 활용에 동의한 경우에만 드려요.</p><p className="xs t3">지금은 동의하지 않은 상태라 일반 안내만 할 수 있어요. 최신 지원 조건은 대전광역시 공식 누리집에서 확인해 주세요.</p></>;
    default:
      return <><p>소비 내역, 혜택 적용 한도, 주변 가맹점, 캐시백, 정책지원금 질문에 답할 수 있어요.</p><p className="xs t3">예: &quot;이번 달 카페에서 놓친 캐시백이 얼마야?&quot;</p></>;
  }
}

/** **굵게** 표시만 굵은 글씨로 */
const bold = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
/** 답 글을 문단과 목록으로 나눠요. 서버 답에는 '- ', '1. ', '**굵게**' 같은 표시가 섞여 와요 */
function RichText({ text }: { text: string }) {
  const out: { li: boolean; L: string[] }[] = [];
  text.split(/\n+/).map((x) => x.trim()).filter((x) => x && !/^-{3,}$/.test(x)).forEach((x) => {
    const li = /^([-*•·]|\d+[.)])\s+/.test(x), t = x.replace(/^([-*•·]|#+)\s+/, "");
    const last = out[out.length - 1];
    if (li && last?.li) last.L.push(t); else out.push({ li, L: [t] });
  });
  return <>{out.map((b, i) => (b.li ? <ul key={i} className="ail">{b.L.map((t, j) => <li key={j}>{bold(t)}</li>)}</ul> : <p key={i}>{bold(b.L[0])}</p>))}</>;
}

/** 코스: 지도에 출발점 → 1 → 2 → 3을 실제 걷는 길(윤현수 님의 /api/directions, TMAP 보행자 경로)로 잇고,
 *  아래에 장소별 걷는 시간과 캐시백 요율을 보여 줘요. 길을 못 찾으면 직선으로 이어요. */
function CourseView({ c, places }: { c: Course; places: Place[] }) {
  const { openSheet } = useApp();
  const byId = new Map(places.map((p) => [p.id, p]));
  const stops = c.stops.map((s) => ({ s, p: byId.get(s.placeId) }))
    .filter((x): x is { s: Course["stops"][number]; p: Place } => Boolean(x.p && x.p.lat != null && x.p.lng != null));
  const pts = [{ lat: c.start.lat, lng: c.start.lng }, ...stops.map(({ p }) => ({ lat: p.lat!, lng: p.lng! }))];
  const key = pts.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");
  const [route, setRoute] = useState<{ key: string; r: Route | null } | null>(null);
  useEffect(() => {
    if (pts.length < 2) return;
    const ac = new AbortController();
    fetchRoute("walk", pts, ac.signal).then((r) => { if (!ac.signal.aborted) setRoute({ key, r }); });
    return () => ac.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = route?.key === key ? route.r : null;
  const loading = route?.key !== key;
  // 같은 건물의 가게는 핀이 겹쳐서 앞 번호가 안 보여요. 번호를 묶은 핀 하나로 보여 줘요(예: 1·2)
  const spots: Pin[] = [];
  stops.forEach(({ s, p }) => {
    const at = spots.find((x) => Math.abs(x.lat - p.lat!) < 1e-5 && Math.abs(x.lng - p.lng!) < 1e-5);
    if (at) { at.no = `${at.no}·${s.order}`; at.label += `, ${s.slot} ${p.n}`; }
    else spots.push({ id: p.id, lat: p.lat!, lng: p.lng!, label: `${s.slot} ${p.n}`, kind: "alt", no: s.order });
  });
  const pins: Pin[] = [
    { id: "start", lat: c.start.lat, lng: c.start.lng, label: c.start.name, kind: "start" },
    ...spots,
  ];
  // 코스 길찾기: '내 위치 기준'으로 짠 코스면 내 위치에서 출발, 동네·장소를 말했으면 첫 장소에서 출발. 도착은 늘 마지막 장소
  const routeStops = [
    ...(c.start.name === "내 위치" ? [{ lat: c.start.lat, lng: c.start.lng, name: "내 위치" }] : []),
    ...stops.map(({ p }) => ({ lat: p.lat!, lng: p.lng!, name: p.n })),
  ];
  const legOf = (i: number) => (r && r.legs.length === pts.length - 1 ? r.legs[i] : null);
  return <>
    <KakaoMap pins={pins} path={r?.path ?? (loading ? null : pts)} color="#FF6B00" height={220} onPick={(id) => openSheet("merchant", id)} />
    <div className="acts mer">{stops.map(({ s, p }, i) => {
      const leg = legOf(i), from = i === 0 ? (c.start.name === "내 위치" ? "내 위치에서" : `${c.start.name}에서`) : "앞 장소에서";
      const next = leg ? leg.m < 1 : i > 0 && s.distance < 1;
      const move = next ? (i ? "앞 장소 바로 옆" : "출발한 곳 바로 옆") : leg ? `${from} 걸어서 ${fmtDuration(leg.s)} · ${fmtDistance(leg.m)}` : i > 0 ? `${from} ${dist(s.distance)}` : "";
      return <PlaceCard key={p.id} m={p} title={`${s.order}. ${p.n}`} sub={`${s.slot} · ${move ? `${move} · ` : ""}${p.good ? "착한가격 · " : ""}${kindLabel(p)}`} cash={`${s.rate}%`} />;
    })}</div>
    <CourseRouteLink className="mapgo course-go" move="walk" stops={routeStops}>
      <Icon n="route" s={18} /><span>코스 길찾기</span><small>카카오맵</small>
    </CourseRouteLink>
    {r ? <p className="xs t3">걸어서 모두 {fmtDuration(r.s)}</p> : !loading && <p className="xs t3">길 안내를 불러오지 못해 지도에는 직선으로 이었어요</p>}
  </>;
}

/** AI 비서 서버의 답: (지도) + 가게 카드를 먼저, 그 아래 글 + 답변 근거.
 *  캐시백은 카드에 요율(%)만 보여 주고, 금액은 '이어질 질문'으로 물어보게 해요. */
function AiAnswer({ ai, q }: { ai: AiReply; q?: string }) {
  const { openSheet, ask } = useApp();
  const pts = ai.places.filter((p) => p.lat != null && p.lng != null);
  if (ai.course) return <>
    <CourseView c={ai.course} places={ai.places} />
    <RichText text={ai.answer} />
    {ai.evidence.length > 0 && <details className="xs t3"><summary>답변 근거</summary>{ai.evidence.map((e, i) => <p key={i}>{e.tool}: {e.summary}</p>)}</details>}
  </>;
  return <>
    {pts.length > 0 && <KakaoMap height={200} onPick={(id) => openSheet("merchant", id)} pins={pts.map((p, i) => ({ id: p.id, lat: p.lat!, lng: p.lng!, label: p.n, kind: "alt" as const, no: i + 1 }))} />}
    {ai.places.length > 0 && <div className="acts mer">{ai.places.map((x) =>
      <PlaceCard key={x.id} m={x} sub={`${x.good ? "착한가격 · " : ""}${x.t}${x.d >= 0 ? ` · ${distLabel(x)}` : x.dong ? ` · ${x.dong}` : ""}`} />)}</div>}
    <RichText text={ai.answer} />
    {ai.noLoc && q && <div className="noloc"><small>위치를 쓸 수 없어서 가까운 순서로 찾지 못했어요.</small><button className="btn sm sec" onClick={() => { localStorage.setItem(FIXED_KEY, "1"); ask(q); }}><Icon n="pin" s={16} />{FIXED_LOCATION.label} 위치로 찾기</button></div>}
    {ai.evidence.length > 0 && <details className="xs t3"><summary>답변 근거</summary>{ai.evidence.map((e, i) => <p key={i}>{e.tool === "get_cashback_rules" ? "캐시백 규칙 확인" : e.tool}: {e.summary}</p>)}</details>}
  </>;
}

/** 서버에서 추천 질문을 못 받았을 때 보여 줄 기본 질문 */
const BASIC: Suggestion[] = SUG.map((s) => ({ label: s, message: s }));

export default function AssistantPage() {
  const { S, set, ask, openSheet, showToast } = useApp();
  const [q, setQ] = useState("");
  const [sug, setSug] = useState<Suggestion[] | null>(null); // null = 불러오는 중
  const bd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true;
    fetchSuggestions(S.utype).then((L) => { if (on) setSug(L ?? BASIC); });
    return () => { on = false; };
  }, [S.utype]);
  const n = S.chat.length;
  // 답이 길어도 첫 줄부터 읽게, 마지막 질문을 화면 위쪽에 맞춰요
  useEffect(() => {
    const el = bd.current, last = el ? [...el.querySelectorAll<HTMLElement>(".mu")].pop() : null;
    if (el && last) el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
  }, [n, S.typing]);
  // 답에 이어지는 질문이 있으면 그것을, 없으면(첫 화면·오류·지난 대화) 처음 추천 질문 가운데 아직 안 물어본 것을 보여 줘요
  const last = S.chat[n - 1];
  const next = last?.r === "a" ? last.ai?.next ?? [] : [];
  const asked = new Set(S.chat.filter((m) => m.r === "u").map((m) => m.t));
  const chips = next.length ? next.map((t) => ({ label: t, message: t })) : (sug ?? []).filter((s) => !asked.has(s.message));
  const wait = (fn: () => void) => () => (S.typing ? showToast("답을 만들고 있어요. 잠시만 기다려 주세요") : fn());
  return (
    <Screen label="AI 비서">
      <TopBar title="AI 비서" right={<span className="rt">
        <button className="ib" onClick={wait(() => openSheet("history"))} aria-label="이전 대화"><Icon n="history" /></button>
        <button className="ib" onClick={wait(() => { set((d) => { d.chat = []; d.conv = ""; }); showToast("새 대화를 시작했어요"); })} aria-label="새 대화"><Icon n="newchat" /></button>
      </span>} />
      <div className="bd chat" data-clarity-mask="true" aria-live="polite" ref={bd}>
        <div className="hello"><AppIcon s={44} /><h3>무엇을 챙겨드릴까요?</h3><p className="t2">소비 내역 분석부터 가맹점 찾기까지 물어보세요.</p></div>
        {S.chat.map((m, i) => m.r === "u"
          ? <div key={i} className="mu"><p>{m.t}</p></div>
          : <div key={i} className="ma"><AppIcon s={28} /><div className="mab">{m.ai ? <AiAnswer ai={m.ai} q={m.q} /> : <>{m.err && <p className="aierr"><Icon n="alert" s={16} /><span>{m.err}</span></p>}<Answer k={m.k} q={m.q} S={S} />{m.err && m.q && <button className="btn sm sec" onClick={() => ask(m.q!)}><Icon n="refresh" s={16} w={2} />다시 물어보기</button>}</>}</div></div>)}
        {S.typing
          ? <div className="ma"><AppIcon s={28} /><div className="mab"><div className="typing" aria-label="답변 작성 중"><i /><i /><i /></div><small className="t3">내역과 가맹점을 확인하고 있어요. 10초쯤 걸려요.</small></div></div>
          : chips.length > 0 && <div className="sug"><small className="t3">{next.length ? "이어서 물어보세요" : "이런 것도 물어보세요"}</small>{chips.map((s) => <button key={s.label} onClick={() => ask(s.message)}>{s.label}</button>)}</div>}
        <p className="keep t3">대화는 작성 시점부터 7일 동안 보관돼요.</p>
      </div>
      <form className="cin" autoComplete="off" onSubmit={(e) => { e.preventDefault(); ask(q); if (!S.typing) setQ(""); }}>
        <input type="text" placeholder="궁금한 것을 물어보세요" enterKeyHint="send" aria-label="질문 입력" maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`snd${q.trim() ? " on" : ""}`} type="submit" aria-label="보내기"><Icon n="send" s={20} w={2.4} /></button>
      </form>
      <TabBar active="/assistant" />
    </Screen>
  );
}

/** 주변 가맹점 답: 최근 결제 위치 기준으로 Supabase에서 가져와요 */
function Near({ q, S }: { q?: string; S: AppState }) {
  const ks = UP_KEYS.filter((x) => KWU[x].test(q || "")) as UpKey[];
  const { anchor, L } = useNearMerchants(S.tx, ks[0], 3);
  if (!anchor) return <p>결제 내역이 없어서 기준 위치를 정할 수 없어요.</p>;
  return <>
    <p>최근 결제한 {anchor.dong ?? anchor.gu ?? "곳"} 근처에서 캐시백을 받을 수 있는 {ks.length ? ks.map((x) => UPN[x]).join("·") + " " : `${UPN[anchor.u]} `}가맹점이에요.</p>
    {L === null ? <p className="xs t3">가맹점을 불러오는 중이에요.</p> : L.length ? <div className="acts mer">{L.map((x) => <PlaceCard key={x.id} m={x} sub={`${x.good ? "착한가격 · " : ""}${kindLabel(x)} · ${distLabel(x)}`} />)}</div> : <p className="xs t3">근처에 맞는 가맹점이 없어요.</p>}
    <p className="xs t3">가게를 누르면 가게 정보와 길찾기를 볼 수 있어요.</p>
  </>;
}

"use client";

/**
 * AI 비서(챗봇). 질문은 AI 비서 서버(Supabase Edge Function `assistant`)로 보내요.
 * 서버가 소비 분석·가맹점·캐시백 규칙을 DB에서 찾아 답하고, 답에 나온 가게를 카드로 같이 줘요.
 * 서버를 못 쓰면(설정 없음·오류) 예전처럼 질문 낱말로 앱 안 답을 골라요.
 */
import { useEffect, useRef, useState } from "react";
import { CAT, KWU, SUG, UPN, type UpKey } from "@/data/mockup";
import { useNearMerchants } from "@/lib/merchantsApi";
import { dist, p1, stats, UP_KEYS, won, type AnswerKind } from "@/lib/cashback";
import { useApp, type AppState } from "@/lib/appState";
import type { AiReply } from "@/lib/assistantApi";
import { Screen, TabBar, TopBar } from "@/components/AppFrame";
import { AppIcon, Icon } from "@/components/Icon";

const Go = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => <button onClick={onClick}>{children}<Icon n="right" s={16} w={2} /></button>;

function Answer({ k, q, S }: { k: AnswerKind; q?: string; S: AppState }) {
  const { set, go, openSheet, ask } = useApp();
  const t = stats(S.tx);
  switch (k) {
    case "cafe": {
      const c = t.cats.find((x) => x.k === "cafe") || { v: 0, n: 0, miss: 0, onN: 0 };
      return <>
        <p>이번 달 카페 소비 내역을 분석했어요.</p>
        <div className="dc"><div className="rowb"><span className="t2">카페 총 지출</span><b className="num">{won(c.v)}</b></div><div className="rowb"><span className="t2">예상 추가 혜택</span><b className="num o">최대 {won(c.miss)}</b></div><div className="rowb xs"><span className="t3" style={{ whiteSpace: "nowrap" }}>분석한 결제</span><span className="t3">{c.n}건 · 캐시백 받은 {c.onN}건</span></div></div>
        <p className="xs t3">캐시백을 받지 못한 결제 금액에 일반 캐시백률 13%가 모두 적용된다는 가정의 예시입니다.</p>
        <div className="acts">
          <Go onClick={() => { set((d) => { Object.assign(d.tm, { tab: "list", f: "all", cat: "cafe", u: "", q: "" }); }); go("/transactions"); }}>분석한 결제 내역 보기</Go>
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
      if (!top) return <p>{S.an.m}월 결제 내역이 없어요.</p>;
      return <>
        <p>{S.an.m}월 소비를 요약했어요.</p>
        <div className="dc"><div className="rowb"><span className="t2">총 지출</span><b className="num">{won(t.total)}</b></div><div className="rowb"><span className="t2">가장 많이 쓴 곳</span><b>{CAT[top.k].n} <span className="num">{p1(top.v, t.total)}%</span></b></div><div className="rowb"><span className="t2">온통대전 사용 비율</span><b className="num">{p1(t.on, t.total)}%</b></div><div className="rowb"><span className="t2">놓친 예상 캐시백</span><b className="num o">{won(t.missed)}</b></div></div>
        <div className="acts"><Go onClick={() => go("/analysis")}>소비 분석 보기</Go><Go onClick={() => go("/report")}>월간 리포트 보기</Go></div>
      </>;
    }
    case "rate":
      return <>
        <p>네, 온통대전 가맹점이면 캐시백을 받을 수 있어요. 전통시장 같은 우대 가맹점은 일반 13%보다 높은 15~16%가 적용돼요.</p>
        <div className="dc"><div className="rowb"><span className="t2">일반 가맹점</span><b className="num">13%</b></div><div className="rowb"><span className="t2">우대 가맹점</span><b className="num o">15~16%</b></div></div>
        <div className="acts"><Go onClick={() => ask("캐시백 높은 가맹점 추천해 줘")}>캐시백 높은 가맹점 추천받기</Go><Go onClick={() => openSheet("rules")}>혜택 규칙 자세히 보기</Go></div>
      </>;
    case "policy":
      return <><p>정책지원금 개인별 추천은 거주 지역·연령대 정보 활용에 동의한 경우에만 드려요.</p><p className="xs t3">지금은 동의하지 않은 상태라 일반 안내만 할 수 있어요. 최신 지원 조건은 대전광역시 공식 누리집에서 확인해 주세요.</p></>;
    default:
      return <><p>소비 내역, 혜택 적용 한도, 주변 가맹점, 캐시백, 정책지원금 질문에 답할 수 있어요.</p><p className="xs t3">예: &quot;이번 달 카페에서 놓친 캐시백이 얼마야?&quot;</p></>;
  }
}

/** AI 비서 서버의 답: 글 + 가게 카드 + 답변 근거 */
function AiAnswer({ ai }: { ai: AiReply }) {
  const { openSheet } = useApp();
  const paras = ai.answer.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  return <>
    {paras.map((t, i) => <p key={i}>{t}</p>)}
    {ai.places.length > 0 && <div className="acts mer">{ai.places.map((x) =>
      <button key={x.id} onClick={() => openSheet("merchant", x.id)}><span><b>{x.n}</b><small>{x.t}{x.d >= 0 ? ` · ${dist(x.d)}` : x.dong ? ` · ${x.dong}` : ""}</small></span><em className="num">캐시백 {x.r}%</em></button>)}</div>}
    {ai.evidence.length > 0 && <details className="xs t3"><summary>답변 근거</summary>{ai.evidence.map((e, i) => <p key={i}>{e.tool}: {e.summary}</p>)}</details>}
  </>;
}

export default function AssistantPage() {
  const { S, set, ask, openSheet, showToast } = useApp();
  const [q, setQ] = useState("");
  const bd = useRef<HTMLDivElement>(null);
  const n = S.chat.length;
  useEffect(() => { if (bd.current && n > 2) bd.current.scrollTop = bd.current.scrollHeight; }, [n, S.typing]);
  return (
    <Screen label="AI 비서">
      <TopBar title="AI 비서" right={<span className="rt">
        <button className="ib" onClick={() => openSheet("history")} aria-label="이전 대화"><Icon n="history" /></button>
        <button className="ib" onClick={() => { set((d) => { d.chat = []; d.typing = false; }); showToast("새 대화를 시작했어요"); }} aria-label="새 대화"><Icon n="newchat" /></button>
      </span>} />
      <div className="bd chat" aria-live="polite" ref={bd}>
        <div className="hello"><AppIcon s={44} /><h3>무엇을 챙겨드릴까요?</h3><p className="t2">소비 내역 분석부터 가맹점 찾기까지 물어보세요.</p></div>
        {S.chat.map((m, i) => m.r === "u"
          ? <div key={i} className="mu"><p>{m.t}</p></div>
          : <div key={i} className="ma"><AppIcon s={28} /><div className="mab">{m.ai ? <AiAnswer ai={m.ai} /> : <Answer k={m.k} q={m.q} S={S} />}</div></div>)}
        {S.typing
          ? <div className="ma"><AppIcon s={28} /><div className="mab typing" aria-label="답변 작성 중"><i /><i /><i /></div></div>
          : <div className="sug"><small className="t3">이런 것도 물어보세요</small>{SUG.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>}
        <p className="keep t3">대화는 작성 시점부터 7일 동안 보관돼요.</p>
      </div>
      <form className="cin" autoComplete="off" onSubmit={(e) => { e.preventDefault(); ask(q); setQ(""); }}>
        <input type="text" placeholder="궁금한 것을 물어보세요" enterKeyHint="send" aria-label="질문 입력" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={`snd${q.trim() ? " on" : ""}`} type="submit" aria-label="보내기"><Icon n="send" s={20} w={2.4} /></button>
      </form>
      <TabBar active="/assistant" />
    </Screen>
  );
}

/** 주변 가맹점 답: 최근 결제 위치 기준으로 Supabase에서 가져와요 */
function Near({ q, S }: { q?: string; S: AppState }) {
  const { openSheet } = useApp();
  const ks = UP_KEYS.filter((x) => KWU[x].test(q || "")) as UpKey[];
  const { anchor, L } = useNearMerchants(S.tx, ks[0], 3);
  if (!anchor) return <p>결제 내역이 없어서 기준 위치를 정할 수 없어요.</p>;
  return <>
    <p>최근 결제한 {anchor.dong ?? anchor.gu ?? "곳"} 근처에서 캐시백을 받을 수 있는 {ks.length ? ks.map((x) => UPN[x]).join("·") + " " : `${UPN[anchor.u]} `}가맹점이에요.</p>
    {L === null ? <p className="xs t3">가맹점을 불러오는 중이에요.</p> : L.length ? <div className="acts mer">{L.map((x) => <button key={x.id} onClick={() => openSheet("merchant", x.id)}><span><b>{x.n}</b><small>{x.t} · {dist(x.d)}</small></span><em className="num">캐시백 {x.r}%</em></button>)}</div> : <p className="xs t3">근처에 맞는 가맹점이 없어요.</p>}
    <p className="xs t3">가게를 누르면 가게 정보와 길찾기를 볼 수 있어요.</p>
  </>;
}

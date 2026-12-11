"use client";

/** 소비 분석: 월별 / 카테고리별 / 온통대전 탭 */
import { CAT, MONTHS_ON } from "@/data/mockup";
import { man, monthsData, p1, stats, won, type Stats } from "@/lib/cashback";
import { useApp, type AppState } from "@/lib/appState";
import { Empty, Screen, TabBar, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { BarChart, Donut } from "@/components/parts";

type Set = ReturnType<typeof useApp>["set"];

function NoMonth({ set }: { set: Set }) {
  return <Empty ic="chart" t="이 달의 상세 데이터가 없어요" d="이 달에는 결제 내역이 없어요. 다른 달을 골라 보세요." btn="12월 보기" onClick={() => set((d) => { d.an.m = 12; })} />;
}

function Month({ S, t }: { S: AppState; t: Stats }) {
  const { set, openSheet, ask, go } = useApp();
  const ms = monthsData(S.tx), cur = ms.find((x) => x.m === S.an.m)!, prev = ms.find((x) => x.m === S.an.m - 1), has = t.tx.length > 0;
  const diff = prev ? cur.v - prev.v : 0, rate = prev ? (Math.abs(diff) / prev.v) * 100 : 0, top = t.cats[0];
  return (
    <>
      <section className="sec kf" style={{ paddingTop: 18 }}>
        <div className="t2">{S.an.m}월 총 지출<span className="tag">{has ? (S.demo === "supabase" ? "더미 데이터" : "예시 데이터") : "시연용 가정"}</span></div>
        <div className="amt-l num">{won(cur.v)}</div>
        {prev ? <div className={`chg ${diff > 0 ? "up" : "dn"}`}><Icon n={diff > 0 ? "up" : "dn"} s={16} w={2.2} />전월 대비 {rate.toFixed(1)}% {diff > 0 ? "증가" : "감소"}<span className="t3 num">· {won(Math.abs(diff))}</span></div>
          : <div className="chg t3">전월 데이터가 없어요</div>}
      </section>
      <section className="sec pt0"><BarChart ms={ms} sel={S.an.m} onPick={(m) => set((d) => { d.an.m = m; })} /></section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>카테고리 분석</h3><span className="t3 sm">{S.an.m}월</span></div>
        {has ? (
          <div className="dn">
            <div className="dn-f"><Donut cats={t.cats} total={t.total} /><div className="dn-c"><small>총 지출</small><b className="num">{man(t.total)}원</b></div></div>
            <div className="dn-l">{t.cats.map((c) => <button key={c.k} onClick={() => openSheet("cat", c.k)}><i style={{ background: CAT[c.k].col }} /><span>{CAT[c.k].n}</span><b className="num">{p1(c.v, t.total)}%</b><em className="num">{won(c.v)}</em></button>)}</div>
          </div>
        ) : <NoMonth set={set} />}
      </section>
      {has && top && (
        <section className="sec pt0"><div className="ai">
          <div className="ai-h"><Icon n="chat" s={18} /><b>AI 소비 분석</b><span className="t3 xs">시연용 규칙 기반 요약</span></div>
          <p className="ai-t">이번 달 {CAT[top.k].n} 지출이 가장 많아요.</p>
          <p className="t2">자주 방문하는 {CAT[top.k].place} 주변의 온통대전 가맹점을 확인해 보세요.</p>
          <button className="btn sm" onClick={() => ask(`${CAT[top.k].n} 가맹점 추천해 줘`)}>AI 비서에게 가맹점 추천받기</button>
        </div></section>
      )}
      <button className="linkrow" onClick={() => go("/report")}><Icon n="doc" s={20} /><span>{S.an.m}월 월간 소비 리포트 보기</span><Icon n="right" s={18} w={2} /></button>
      <div style={{ height: 28 }} />
    </>
  );
}

function Cat({ t }: { t: Stats }) {
  const { set, openSheet } = useApp();
  if (!t.tx.length) return <NoMonth set={set} />;
  return (
    <section className="sec" style={{ paddingTop: 18 }}>
      <div className="sh"><h3>카테고리별 지출</h3><span className="tag">예시 데이터</span></div>
      <p className="sub">카테고리를 누르면 결제 내역과 놓친 혜택을 볼 수 있어요.</p>
      <div className="cl">{t.cats.map((c) => (
        <button key={c.k} className="cl-r" onClick={() => openSheet("cat", c.k)}>
          <span className="ico"><Icon n={CAT[c.k].ic} s={20} /></span>
          <div className="f1">
            <div className="rowb"><b>{CAT[c.k].n} <span className="t3 sm">{c.n}건</span></b><b className="num">{won(c.v)}</b></div>
            <div className="bar thin"><i style={{ width: `${((c.v / t.cats[0].v) * 100).toFixed(1)}%`, background: c.k === "cafe" ? "#B0B8C1" : CAT[c.k].col }} /></div>
            <div className="rowb xs"><span className="t3">{p1(c.v, t.total)}%</span>{c.miss ? <span className="o">놓친 예상 캐시백 {won(c.miss)}</span> : <span className="t3">놓친 혜택 없음</span>}</div>
          </div>
        </button>
      ))}</div>
    </section>
  );
}

function On({ S, t }: { S: AppState; t: Stats }) {
  const { set, go } = useApp();
  if (!t.tx.length) return <NoMonth set={set} />;
  const ms = [...MONTHS_ON.map((x) => { const s = stats(S.tx, 2026, x.m); return s.tx.length ? { m: x.m, v: s.on } : x; }), { m: 12, v: stats(S.tx).on }], tot = monthsData(S.tx);
  return (
    <>
      <section className="sec kf" style={{ paddingTop: 18 }}>
        <div className="t2">온통대전 사용 비율<span className="tag">예시 데이터</span></div>
        <div className="amt-l num">{p1(t.on, t.total)}%</div>
        <div className="t2 sm num">{won(t.on)} / 총 지출 {won(t.total)}</div>
        <div className="split" aria-hidden="true"><i className="o" style={{ width: `${((t.on / t.total) * 100).toFixed(2)}%` }} /><i style={{ width: `${(100 - (t.on / t.total) * 100).toFixed(2)}%` }} /></div>
        <div className="lg"><span><i style={{ background: "#FF6B00" }} />온통대전 {won(t.on)}</span><span><i style={{ background: "#D1D6DB" }} />일반 결제 {won(t.total - t.on)}</span></div>
      </section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>온통대전으로 결제했다면</h3></div>
        <div className="cmp2"><div><small className="t2">실제 받은 캐시백</small><b className="num">{won(t.got)}</b><span className="tag g">받음</span></div><div><small className="t2">놓친 예상 캐시백</small><b className="num o">{won(t.missed)}</b><span className="tag o">예상</span></div></div>
        <p className="t3 sm">가맹점에서 다른 카드로 냈거나 근처에 같은 업종 가맹점이 있던 결제 {t.candN}건, {won(t.candSum)}에 일반 캐시백률 13%를 적용한 예상 금액이에요.</p>
        <button className="btn sec" style={{ marginTop: 14, width: "100%" }} onClick={() => { set((d) => { Object.assign(d.tm, { tab: "list", f: "card", cat: "", u: "", q: "", ym: 202600 + d.an.m }); }); go("/transactions"); }}>혜택 비교할 결제 보기</button>
      </section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>온통대전 사용량</h3>
          <div className="vt" role="group" aria-label="보기 전환">{([["cat", "카테고리별"], ["month", "월별"]] as const).map(([k, l]) =>
            <button key={k} className={S.an.onv === k ? "on" : ""} aria-pressed={S.an.onv === k} onClick={() => set((d) => { d.an.onv = k; })}>{l}</button>)}</div>
        </div>
        {S.an.onv === "month" ? (
          <>
            <p className="sub">최근 6개월 동안 온통대전으로 결제한 금액이에요.</p>
            <BarChart ms={ms} sel={S.an.m} extra={<div className="bc-x bc-r">{ms.map((x) => { const T = tot.find((y) => y.m === x.m); return <span key={x.m} className="num">{p1(x.v, T ? T.v : 0)}%</span>; })}</div>} />
            <p className="t3 xs" style={{ marginTop: 6 }}>아랫줄 %는 그달 총 지출 중 온통대전 비율이에요. {S.demo === "supabase" ? "금액은 더미 데이터 기준이에요." : "7~11월은 시연용 가정 금액이에요."}</p>
          </>
        ) : (
          <>
            <p className="sub">카테고리마다 온통대전으로 낸 비율이에요.</p>
            {t.cats.map((c) => <div key={c.k} className="onr"><span>{CAT[c.k].n}</span><div className="bar thin"><i style={{ width: `${c.v ? ((c.on / c.v) * 100).toFixed(1) : 0}%`, ...(c.on ? {} : { minWidth: 0 }) }} /></div><b className="num">{p1(c.on, c.v)}%</b></div>)}
          </>
        )}
      </section>
      <div style={{ height: 12 }} />
    </>
  );
}

export default function AnalysisPage() {
  const { S, set, openSheet, go } = useApp();
  const a = S.an, t = stats(S.tx, 2026, a.m);
  return (
    <Screen label="소비 분석">
      <TopBar title="소비 분석" right={<button className="ib" onClick={() => go("/report")} aria-label="월간 소비 리포트"><Icon n="doc" /></button>} />
      <div className="mon">
        <button className="ib" disabled={a.m <= 7} aria-label="이전 달" onClick={() => set((d) => { d.an.m = Math.max(7, d.an.m - 1); })}><Icon n="left" s={20} w={2} /></button>
        <button className="mon-b" onClick={() => openSheet("month")}>2026년 {a.m}월<Icon n="down" s={16} w={2} /></button>
        <button className="ib" disabled={a.m >= 12} aria-label="다음 달" onClick={() => set((d) => { d.an.m = Math.min(12, d.an.m + 1); })}><Icon n="right" s={20} w={2} /></button>
      </div>
      <div className="tabs" role="tablist">{([["month", "월별"], ["cat", "카테고리별"], ["on", "온통대전"]] as const).map(([k, l]) =>
        <button key={k} role="tab" aria-selected={a.tab === k} className={a.tab === k ? "on" : ""} onClick={() => set((d) => { d.an.tab = k; })}>{l}</button>)}</div>
      <div className="bd">{a.tab === "month" ? <Month S={S} t={t} /> : a.tab === "cat" ? <Cat t={t} /> : <On S={S} t={t} />}</div>
      <TabBar active="/analysis" />
    </Screen>
  );
}

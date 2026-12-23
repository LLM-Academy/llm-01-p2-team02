"use client";

/** 소비 분석: 월별 / 카테고리별 / 온통대전 탭 */
import { CAT } from "@/data/mockup";
import { man, monthsData, p1, repeats, stats, sum, won, type Stats } from "@/lib/cashback";
import { useApp, type AppState } from "@/lib/appState";
import { Empty, Screen, TabBar, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { BarChart, Donut, useOpenTx } from "@/components/parts";

type Set = ReturnType<typeof useApp>["set"];

function NoMonth({ set }: { set: Set }) {
  return <Empty ic="chart" t="이 달의 상세 데이터가 없어요" d="이 달에는 결제 내역이 없어요. 다른 달을 골라 보세요." btn="12월 보기" onClick={() => set((d) => { d.an.m = 12; })} />;
}

function Month({ S, t }: { S: AppState; t: Stats }) {
  const { set, ask, go } = useApp();
  const openTx = useOpenTx(), fav = repeats(t.tx);
  const ms = monthsData(S.tx), cur = ms.find((x) => x.m === S.an.m) ?? { m: S.an.m, v: 0 }, prev = ms.find((x) => x.m === S.an.m - 1), has = t.tx.length > 0;
  // 이번 달은 아직 안 끝났으니 지난달도 같은 날까지만 더해서 비교해요
  const day = S.an.m === Number(S.today.slice(5, 7)) ? Number(S.today.slice(8, 10)) : 0;
  const pv = !prev ? 0 : day ? sum(S.tx.filter((x) => x.y === 2026 && x.m === prev.m && x.d <= day), (x) => x.a) : prev.v;
  const diff = cur.v - pv, rate = pv ? (Math.abs(diff) / pv) * 100 : 0, top = t.cats[0];
  return (
    <>
      {has && top && (
        <section className="sec" style={{ padding: "18px 20px 10px" }}><div className="ai">
          <div className="ai-h"><Icon n="chat" s={18} /><b>AI 소비 분석</b></div>
          <p className="ai-t">{S.an.m}월에는 {CAT[top.k].n} 지출이 가장 많아요.</p>
          <p className="t2">자주 방문하는 {CAT[top.k].place} 주변의 온통대전 가맹점을 확인해 보세요.</p>
          <button className="btn sm" onClick={() => ask(`${CAT[top.k].n} 가맹점 추천해 줘`)}>AI 비서에게 가맹점 추천받기</button>
        </div></section>
      )}
      <button className="linkrow" style={has ? undefined : { marginTop: 18 }} onClick={() => go("/report")}><Icon n="doc" s={20} /><span>{S.an.m}월 월간 소비 리포트 보기</span><Icon n="right" s={18} w={2} /></button>
      <div className="gap" style={{ marginTop: 20 }} />
      <section className="sec kf">
        <div className="t2">{S.an.m}월 총 지출</div>
        <div className="amt-l num">{won(cur.v)}</div>
        {pv ? <div className={`chg ${diff > 0 ? "up" : "dn"}`}><Icon n={diff > 0 ? "up" : "dn"} s={16} w={2.2} />{day ? `지난달 ${day}일까지보다` : "전월 대비"} {rate.toFixed(1)}% {diff > 0 ? "증가" : "감소"}<span className="t3 num">· {won(Math.abs(diff))}</span></div>
          : <div className="chg t3">전월 데이터가 없어요</div>}
      </section>
      <section className="sec pt0"><BarChart ms={ms} sel={S.an.m} onPick={(m) => set((d) => { d.an.m = m; })} /></section>
      {!has && <><div className="gap" /><section className="sec"><NoMonth set={set} /></section></>}
      {fav.length > 0 && <>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>자주 가는 가게</h3><span className="t3 sm">{S.an.m}월</span></div>
          <p className="sub">{fav.some((f) => f.last.p !== "on") ? "일반 결제가 있는 가게를 누르면 캐시백을 더 받는 방법을 볼 수 있어요." : "모두 온통대전으로 내고 있어요."}</p>
          <div className="lst fav">{fav.map((f) => (
            <button key={f.key} className="tx" onClick={() => openTx(f.last, true)}>
              <span className="ico"><Icon n={CAT[f.c].ic} s={20} /></span>
              <div className="f1"><b>{f.n}</b><small>{f.cnt}번 · {won(f.v)}</small></div>
              <div className="ta"><span className={`tag${f.good ? " o" : f.mem ? " g" : ""}`}>{f.good ? "착한가격" : f.mem ? "가맹점" : "가맹점 아님"}</span>
                <span className={`xs ${f.onN === f.cnt ? "g" : "o"}`}>{f.onN === f.cnt ? "온통대전 결제" : f.mem ? "온통대전으로 내기" : "대신 갈 곳 보기"}</span></div>
            </button>))}</div>
        </section>
      </>}
    </>
  );
}

function Cat({ m, t }: { m: number; t: Stats }) {
  const { set, openSheet } = useApp();
  if (!t.tx.length) return <NoMonth set={set} />;
  return (
    <>
      <section className="sec">
        <div className="sh"><h3>카테고리 분석</h3><span className="t3 sm">{m}월</span></div>
        <div className="dn">
          <div className="dn-f"><Donut cats={t.cats} total={t.total} /><div className="dn-c"><small>총 지출</small><b className="num">{man(t.total)}원</b></div></div>
          <div className="dn-l">{t.cats.map((c) => <button key={c.k} onClick={() => openSheet("cat", c.k)}><i style={{ background: CAT[c.k].col }} /><span>{CAT[c.k].n}</span><b className="num">{p1(c.v, t.total)}%</b><em className="num">{won(c.v)}</em></button>)}</div>
        </div>
      </section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>카테고리별 지출</h3></div>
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
    </>
  );
}

function On({ S, t }: { S: AppState; t: Stats }) {
  const { set, go } = useApp();
  if (!t.tx.length) return <NoMonth set={set} />;
  const ms = monthsData(S.tx, (s) => s.on), tot = monthsData(S.tx);
  /** 그래프에서 누른 달로 화면 전체를 바꿔요. 월별 탭·리포트의 그래프와 같아요 */
  const pick = (m: number) => set((d) => { d.an.m = m; });
  return (
    <>
      <section className="sec kf" style={{ paddingTop: 18 }}>
        <div className="t2">온통대전 사용 비율</div>
        <div className="amt-l num">{p1(t.on, t.total)}%</div>
        <div className="t2 sm num">{won(t.on)} / 총 지출 {won(t.total)}</div>
        <div className="split" aria-hidden="true"><i className="o" style={{ width: `${((t.on / t.total) * 100).toFixed(2)}%` }} /><i style={{ width: `${(100 - (t.on / t.total) * 100).toFixed(2)}%` }} /></div>
        <div className="lg"><span><i style={{ background: "#FF6B00" }} />온통대전 {won(t.on)}</span><span><i style={{ background: "#D1D6DB" }} />일반 결제 {won(t.total - t.on)}</span></div>
      </section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>온통대전으로 결제했다면</h3></div>
        <div className="cmp2"><div><small className="t2">실제 받은 캐시백</small><b className="num">{won(t.got)}</b><span className="tag g">받음</span></div><div><small className="t2">놓친 예상 캐시백</small><b className="num o">{won(t.missed)}</b><span className="tag o">예상</span></div></div>
        <p className="t3 sm">온통대전 가맹점에서 다른 카드로 낸 결제 {t.candN}건({won(t.candSum)})을 월 한도 안에서 온통대전으로 냈다면 받았을 예상 금액이에요.</p>
        <button className="btn sec" style={{ marginTop: 14, width: "100%" }} onClick={() => { set((d) => { Object.assign(d.tm, { f: "card", cat: "", u: "", q: "", ym: 202600 + d.an.m }); }); go("/transactions"); }}>혜택 비교할 결제 보기</button>
      </section>
      <div className="gap" />
      <section className="sec">
        <div className="sh"><h3>온통대전 사용량</h3>
          <div className="vt" role="group" aria-label="보기 전환">{([["cat", "카테고리별"], ["month", "월별"]] as const).map(([k, l]) =>
            <button key={k} className={S.an.onv === k ? "on" : ""} aria-pressed={S.an.onv === k} onClick={() => set((d) => { d.an.onv = k; })}>{l}</button>)}</div>
        </div>
        {S.an.onv === "month" ? (
          <>
            <p className="sub">결제 내역이 있는 달의 온통대전 결제 금액이에요.</p>
            <BarChart ms={ms} sel={S.an.m} onPick={pick} extra={<div className="bc-x bc-r">{ms.map((x) => { const T = tot.find((y) => y.m === x.m); return <span key={x.m} className="num pick" onClick={() => pick(x.m)}>{p1(x.v, T ? T.v : 0)}%</span>; })}</div>} />
            <p className="t3 xs" style={{ marginTop: 6 }}>아랫줄 %는 그달 총 지출 중 온통대전 비율이에요.</p>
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
      <div className="bd">{a.tab === "month" ? <Month S={S} t={t} /> : a.tab === "cat" ? <Cat m={a.m} t={t} /> : <On S={S} t={t} />}</div>
      <TabBar active="/analysis" />
    </Screen>
  );
}

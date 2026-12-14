"use client";

/** 결제 내역: 달·결제수단·업종으로 거르기, 가게 이름으로 찾기 */
import { CAT, UPN } from "@/data/mockup";
import { stats, tmFilter, txMonths, upCount, wd, won } from "@/lib/cashback";
import { useApp, type AppState } from "@/lib/appState";
import { Empty, Screen, TabBar, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { TxRow, UpChips, useOpenTx } from "@/components/parts";

function List({ S }: { S: AppState }) {
  const { set } = useApp();
  const openTx = useOpenTx();
  const m = S.tm, ym = m.ym ?? 202612, Y = Math.floor(ym / 100), M = ym % 100, mons = txMonths(S.tx);
  const t = stats(S.tx, Y, M), a = tmFilter(S.tx, m);
  const g: { d: number; it: typeof a }[] = [];
  a.forEach((x) => { let k = g.find((v) => v.d === x.d); if (!k) g.push((k = { d: x.d, it: [] })); k.it.push(x); });
  return (
    <>
      {m.search && <div className="srch" style={{ paddingTop: 12 }}><label className="inp"><Icon n="search" s={20} />
        <input autoFocus type="text" placeholder="가게 이름으로 찾기" value={m.q} autoComplete="off" aria-label="가게 이름으로 찾기" onChange={(e) => { const v = e.target.value; set((d) => { d.tm.q = v; }); }} /></label></div>}
      <section className="tsum">
        <div className="rowb"><b style={{ fontSize: 15 }}>{Y}년 {M}월</b></div>
        {mons.length > 1 && <div className="chips mons" role="tablist" aria-label="달 고르기">{mons.map((k) => <button key={k} role="tab" aria-selected={k === ym} className={`chip${k === ym ? " on" : ""}`} onClick={() => set((d) => { d.tm.ym = k; d.tm.u = ""; })}>{k % 100}월<em className="num">{S.tx.filter((x) => x.y * 100 + x.m === k).length}</em></button>)}</div>}
        <small>{M}월 총 결제 금액</small><div className="amt-l num">{won(t.total)}</div>
        <div className="t3 sm num">온통대전 {won(t.on)} · 일반 결제 {won(t.total - t.on)}</div>
      </section>
      <div className="chips">
        {([["all", "전체"], ["on", "온통대전"], ["card", "일반 결제"]] as const).map(([k, l]) => <button key={k} className={`chip${m.f === k ? " on" : ""}`} onClick={() => set((d) => { d.tm.f = k; })}>{l}</button>)}
        {m.cat && <button className="chip on" aria-label={`${CAT[m.cat].n} 분류 지우기`} onClick={() => set((d) => { d.tm.cat = ""; })}>{CAT[m.cat].n}<Icon n="x" s={14} w={2} /></button>}
      </div>
      <div className="uph">업종별로 보기</div>
      <UpChips cur={m.u} cnt={upCount(S.tx, m)} onPick={(k) => set((d) => { d.tm.u = k; d.tm.cat = ""; })} />
      <div className="tmres">
        <div className="tmh"><span className="t3 sm">{m.u ? UPN[m.u] + " " : ""}{a.length}건</span></div>
        {a.length ? g.map((k) => <div key={k.d}><div className="dh">{M}월 {k.d}일 {wd(Y, M, k.d)}요일</div>{k.it.map((x) => <TxRow key={x.id} x={x} onClick={() => openTx(x, true)} />)}</div>)
          : m.q ? <Empty ic="search" t="검색 결과가 없어요" d={`'${m.q}'와 맞는 결제가 없어요.`} btn="검색어 지우기" onClick={() => set((d) => { d.tm.q = ""; })} />
            : m.u ? <Empty ic="receipt" t={`${UPN[m.u]} 결제가 없어요`} d={`${M}월 결제 중 이 업종은 없어요. 다른 업종을 골라 보세요.`} btn="전체 업종 보기" onClick={() => set((d) => { d.tm.u = ""; })} />
              : <Empty ic="receipt" t="결제 내역이 없어요" d="다른 조건을 골라 보세요." btn="전체 보기" onClick={() => set((d) => { d.tm.f = "all"; })} />}
      </div>
    </>
  );
}

export default function TransactionsPage() {
  const { S, set } = useApp();
  const m = S.tm;
  return (
    <Screen label="결제 내역">
      <TopBar title="결제 내역" right={<button className="ib" aria-label={m.search ? "검색 닫기" : "검색"} onClick={() => set((d) => { d.tm.search = !d.tm.search; if (!d.tm.search) d.tm.q = ""; })}><Icon n={m.search ? "x" : "search"} /></button>} />
      <div className="bd"><List S={S} /></div>
      <TabBar active="/transactions" />
    </Screen>
  );
}

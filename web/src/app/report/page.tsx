"use client";

/** 월간 소비 리포트 */
import { CAT } from "@/data/mockup";
import { monthsData, p1, stats, won } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { Empty, Screen, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { BarChart } from "@/components/parts";

export default function ReportPage() {
  const { S, set, openSheet, ask } = useApp();
  const M = S.an.m, t = stats(S.tx, 2026, M), ms = monthsData(S.tx), top = t.cats[0], pot = t.pot, past = !!S.today && 202600 + M < Number(S.today.slice(0, 7).replace("-", ""));
  const fm = (t.cats.find((c) => c.k === "food")?.miss ?? 0) + (t.cats.find((c) => c.k === "cafe")?.miss ?? 0);
  if (!top) return <Screen label="월간 소비 리포트"><TopBar title="월간 소비 리포트" back /><div className="bd"><Empty ic="doc" t={S.loading ? "결제 내역을 불러오는 중이에요" : `${M}월 결제 내역이 없어요`} d="결제 내역이 있는 달을 골라 주세요." btn="달 바꾸기" onClick={() => openSheet("month")} /></div></Screen>;
  return (
    <Screen label="월간 소비 리포트">
      <TopBar title="월간 소비 리포트" back right={<span className="rt"><button className="ib" onClick={() => openSheet("share")} aria-label="공유"><Icon n="share" /></button></span>} />
      <div className="bd">
        <section className="rp-h"><button className="mpick t2" onClick={() => openSheet("month")} aria-label="달 바꾸기">2026년 {M}월<Icon n="down" s={14} w={2} /></button><h1>{M}월 소비를<br />돌아볼까요?</h1></section>
        <section className="rp-k">
          <div><small className="t2">실제 받은<br />캐시백</small><b className="num">{won(t.got)}</b><span className="tag g">받음</span></div>
          <div><small className="t2">더 받을 수 있었던<br />예상 캐시백</small><b className="num o">{won(t.missed)}</b><span className="tag o">예상</span></div>
        </section>
        <section className="sec pt0" style={{ paddingBottom: 22 }}>
          {pot > 0 && <div className="ratio" aria-hidden="true"><i className="g" style={{ width: `${p1(t.got, pot)}%` }} /><i className="o" style={{ width: `${p1(t.missed, pot)}%` }} /></div>}
          <p className="t3 sm">{!pot ? "이 달은 받은 캐시백이 없어요." : t.missed ? `받을 수 있었던 ${won(pot)} 중 ${Math.round((t.got / pot) * 100)}%만 챙겼어요.` : "놓친 캐시백 없이 모두 챙겼어요."}</p>
        </section>
        <div className="gap" />
        <section className="sec"><div className="sh"><h3>월별 소비 추이</h3><span className="t3 sm">최근 6개월</span></div><BarChart ms={ms} sel={M} onPick={(m) => set((d) => { d.an.m = m; })} /></section>
        <div className="gap" />
        <section className="sec"><div className="sh"><h3>{M}월 소비 요약</h3></div>
          <dl className="kv"><div><dt>총 지출</dt><dd className="num">{won(t.total)}</dd></div><div><dt>가장 많이 소비한 업종</dt><dd>{CAT[top.k].n} <span className="t3 num">{won(top.v)}</span></dd></div><div><dt>온통대전 사용 비율</dt><dd className="num">{p1(t.on, t.total)}%</dd></div></dl>
        </section>
        <div className="gap" />
        <section className="sec"><div className="sh"><h3>{past ? "다음 달" : "이번 달"} 소비 개선 제안</h3></div>
          <ul className="tips">
            <li><Icon n="checkc" s={22} /><div><b>자주 방문하는 음식점과 카페 주변의 온통대전 가맹점을 이용해 보세요.</b><small>{fm > 0 ? `음식·카페를 온통대전으로 냈다면 ${won(fm)}을 더 받을 수 있었어요(예상).` : "착한가격업소를 고르면 같은 돈으로 캐시백을 더 받을 수 있어요."}</small></div></li>
            <li><Icon n="checkc" s={22} /><div><b>남은 혜택 적용 한도를 활용해 보세요.</b><small>{past ? `${M}월에는 한도 ${won(t.left)}을 쓰지 않았어요.` : t.left ? `${M}월 한도가 ${won(t.left)} 남았어요.` : `${M}월 한도를 다 썼어요.`}</small></div></li>
          </ul>
        </section>
        <p className="foot">예상 캐시백은 지급된 금액이 아니에요.</p>
      </div>
      <div className="cta"><button className="btn sec" onClick={() => openSheet("share")}>리포트 공유하기</button><button className="btn pri" onClick={() => ask("음식점이랑 카페 가맹점 추천해 줘")}>맞춤 가맹점 추천받기</button></div>
    </Screen>
  );
}

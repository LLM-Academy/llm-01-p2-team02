"use client";

/** 혜택·한도 관리 */
import { p1, stats, won } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { Screen, TopBar, Note } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";

export default function BenefitPage() {
  const { S, openSheet } = useApp();
  const M = S.an.m, t = stats(S.tx, 2026, M), pot = t.got + t.missed;
  return (
    <Screen label="혜택·한도 관리">
      <TopBar title="혜택·한도 관리" back right={<button className="mchip" onClick={() => openSheet("month")} aria-label="달 바꾸기">2026년 {M}월<Icon n="down" s={14} w={2} /></button>} />
      <div className="bd">
        <section className="sec kf" style={{ paddingTop: 12 }}>
          <div className="t2">{M}월 남은 혜택 적용 한도</div>
          <div className="amt-xl num">{won(t.left)}</div>
          <div className="bar lg" style={{ marginTop: 16 }}><i style={{ width: `${((t.on / t.limit) * 100).toFixed(1)}%` }} /></div>
          <div className="lim3"><div><small className="t3">사용 금액</small><b className="num">{won(t.on)}</b></div><div><small className="t3">월 한도</small><b className="num">{won(t.limit)}</b></div><div><small className="t3">사용률</small><b className="num o">{p1(t.on, t.limit)}%</b></div></div>
          <div className="expl"><Icon n="info" s={18} /><p><b>혜택 적용 한도</b>는 캐시백이 붙는 <b>결제 금액</b>의 한도예요. 받은 캐시백 금액이 아니에요.</p></div>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>캐시백 현황</h3><span className="tag">예시 데이터</span></div>
          <div className="cmp2"><div><small className="t2">실제 받은 캐시백</small><b className="num">{won(t.got)}</b><span className="tag g">받음</span></div><div><small className="t2">놓친 예상 캐시백</small><b className="num o">{won(t.missed)}</b><span className="tag o">예상 · 지급 안 됨</span></div></div>
          <div className="ratio" aria-hidden="true"><i className="g" style={{ width: `${((t.got / pot) * 100).toFixed(1)}%` }} /><i className="o" style={{ width: `${((t.missed / pot) * 100).toFixed(1)}%` }} /></div>
          <p className="t3 sm">받을 수 있었던 캐시백 {won(pot)} 중 {Math.round((t.got / pot) * 100)}%를 받았어요.</p>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>적용 중인 혜택</h3></div>
          <dl className="kv">
            <div><dt>일반 캐시백</dt><dd className="num">13%</dd></div>
            <div><dt>우대 캐시백</dt><dd className="num">15~16%</dd></div>
            <div><dt>사용자 유형</dt><dd><button onClick={() => openSheet("utype")}>{S.utype}<Icon n="right" s={16} w={2} /></button></dd></div>
            <div><dt>적용 기간</dt><dd className="num">{M}월 1일~{M}월 {new Date(2026, M, 0).getDate()}일</dd></div>
          </dl>
          <Note>정책과 캐시백률은 시연용 데이터예요. 실제 온통대전 정책과 다를 수 있어요.</Note>
        </section>
        <div style={{ height: 8 }} />
      </div>
      <div className="cta"><button className="btn sec" onClick={() => openSheet("rules")}>혜택 규칙 자세히 보기</button><button className="btn pri" onClick={() => openSheet("nset")}>맞춤 알림 설정</button></div>
    </Screen>
  );
}

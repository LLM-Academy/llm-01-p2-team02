"use client";

/** 혜택·한도 관리 */
import { CAT, UPN } from "@/data/mockup";
import { rateOn, ruleOfMonth } from "@/data/rules";
import { limitPlan, maxCashback, p1, stats, won, type LimitPlan } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { Screen, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";

/** 남은 한도를 이번 달 말까지 어떻게 쓸지 */
function Plan({ p, got }: { p: LimitPlan; got: number }) {
  const { ask } = useApp();
  return (
    <section className="sec">
      <div className="sh"><h3>남은 한도 사용 계획</h3><span className="t3 sm">{p.days}일 남음</span></div>
      <p className="sub">최근 30일처럼 쓴다고 보고 남은 한도 {won(p.left)}을 나눠 봤어요. 하루 약 {won(Math.round(p.use / p.days / 100) * 100)}이에요.</p>
      <div className="plan">{p.rows.map((x) => (
        <div key={x.u} className="plan-r">
          <span className="ico"><Icon n={x.u === "etc" ? "box" : CAT[x.c].ic} s={20} /></span>
          <div className="f1"><b>{x.u === "etc" ? "그 밖" : UPN[x.u]}</b><small>약 {x.n}번 · {won(x.v)}</small></div>
          <div className="plan-c"><small>예상 캐시백</small><b className="num">{won(x.base)}</b></div>
        </div>))}</div>
      <dl className="kv plan-t">
        <div><dt>계획대로 쓰면</dt><dd className="num">+{won(p.base)} <small className="t3">{p.baseRate}%</small></dd></div>
        {p.best > p.base && <div><dt>착한가격업소만 골라 쓰면</dt><dd className="num o">+{won(p.best)} <small className="t3">{p.bestRate}%</small></dd></div>}
        <div><dt>이번 달 예상 합계</dt><dd className="num">{p.best > p.base ? `${won(got + p.base)}~${won(got + p.best)}` : won(got + p.base)}</dd></div>
      </dl>
      {p.spare >= 10000 && <div className="expl"><Icon n="info" s={18} /><p>평소처럼 쓰면 한도가 <b>{won(p.spare)}</b> 남아요. 억지로 더 쓰지 않아도 괜찮아요.</p></div>}
      <p className="t3 xs" style={{ marginTop: 10 }}>배달 주문은 계획에서 뺐어요(땡겨요에서 온통대전으로 주문하면 15%). 예상 금액이라 실제와 다를 수 있어요.</p>
      <button className="btn o" style={{ marginTop: 14, width: "100%" }} onClick={() => ask("남은 한도로 캐시백을 최대로 받으려면 어디서 쓰면 좋아?")}><Icon n="chat" s={18} />AI 비서에게 쓸 곳 물어보기</button>
    </section>
  );
}

export default function BenefitPage() {
  const { S, openSheet } = useApp();
  const M = S.an.m, t = stats(S.tx, 2026, M), pot = t.pot, rule = ruleOfMonth(2026, M), mx = maxCashback(2026, M, S.utype);
  const now = S.today.startsWith(`2026-${String(M).padStart(2, "0")}`), plan = now ? limitPlan(S.tx, S.today, t.left, S.utype) : null;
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
          <div className="sh"><h3>캐시백 현황</h3></div>
          <div className="cmp2"><div><small className="t2">실제 받은 캐시백</small><b className="num">{won(t.got)}</b><span className="tag g">받음</span></div><div><small className="t2">놓친 예상 캐시백</small><b className="num o">{won(t.missed)}</b><span className="tag o">예상 · 지급 안 됨</span></div></div>
          {pot > 0 && <div className="ratio" aria-hidden="true"><i className="g" style={{ width: `${p1(t.got, pot)}%` }} /><i className="o" style={{ width: `${p1(t.missed, pot)}%` }} /></div>}
          <p className="t3 sm">{!pot ? "이 달은 받은 캐시백이 없어요." : t.missed ? `받을 수 있었던 캐시백 ${won(pot)} 중 ${Math.round((t.got / pot) * 100)}%를 받았어요.` : "놓친 캐시백 없이 모두 챙겼어요."}</p>
          {mx.won > 0 && <div className="maxr"><span>한 달에 받을 수 있는 최대<small>한도 {won(mx.limit)}을 {mx.rate}%로 쓸 때</small></span><b className="num">{won(mx.won)}</b></div>}
        </section>
        {plan && plan.rows.length > 0 && <><div className="gap" /><Plan p={plan} got={t.got} /></>}
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>적용 중인 혜택</h3></div>
          <dl className="kv">
            <div><dt>기본 캐시백</dt><dd className="num">{rateOn(rule, S.utype)}%</dd></div>
            <div><dt>착한가격업소</dt><dd className="num">{rateOn(rule, S.utype, true)}%</dd></div>
            <div><dt>땡겨요 주문</dt><dd className="num">{rule.delivery}%</dd></div>
            <div><dt>사용자 유형</dt><dd><button onClick={() => openSheet("utype")}>{S.utype}<Icon n="right" s={16} w={2} /></button></dd></div>
            <div><dt>적용 기간</dt><dd className="num">{rule.from.slice(5).replace("-", "월 ").replace(/^0/, "").replace(" 0", " ")}일~{rule.to.slice(5).replace("-", "월 ").replace(/^0/, "").replace(" 0", " ")}일</dd></div>
          </dl>
        </section>
        <div style={{ height: 8 }} />
      </div>
      <div className="cta"><button className="btn sec" onClick={() => openSheet("rules")}>혜택 규칙 자세히 보기</button><button className="btn pri" onClick={() => openSheet("nset")}>맞춤 알림 설정</button></div>
    </Screen>
  );
}

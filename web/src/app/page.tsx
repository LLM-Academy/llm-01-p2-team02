"use client";

/**
 * 홈(요약 대시보드). 시안처럼 앱을 열면 로그인 없이 바로 이 화면이 나와요(가정).
 * 팀원이 만든 /login, /signup, /lock, /connect 화면은 그대로 두었어요.
 */
import Link from "next/link";
import { CAT, MER, NT } from "@/data/mockup";
import { p1, stats, won } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { ChatFab, Logo, Screen, TabBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { MerchantRow } from "@/components/parts";

export default function HomePage() {
  const { S, openSheet, go } = useApp();
  const M = S.an.m, t = stats(S.tx, 2026, M);
  const top = MER.slice().sort((a, b) => b.fit - a.fit).slice(0, 3);
  const unread = NT.some((n) => !S.nt.read[n.id]);
  return (
    <Screen label="홈">
      <header className="hd">
        <Logo />
        <button className="rg" onClick={() => openSheet("region")} aria-label="지역 선택">대전 {S.region}<Icon n="down" s={16} w={2} /></button>
        <Link className="ib" href="/notifications" aria-label="알림"><Icon n="bell" />{unread && <i className="dot" />}</Link>
      </header>
      <div className="bd home">
        <section className="panel lim" role="button" tabIndex={0} onClick={() => go("/benefit")}>
          <div className="rowb"><b>{M}월 혜택 적용 한도</b><span className="t3 sm">관리<Icon n="right" s={14} w={2} /></span></div>
          <div className="lim-a num"><b>{won(t.on)}</b> / {won(t.limit)}</div>
          <div className="bar"><i style={{ width: `${((t.on / t.limit) * 100).toFixed(1)}%` }} /></div>
          <div className="rowb sm"><span className="t2">사용률 {p1(t.on, t.limit)}%</span><span>남은 한도 <b className="num">{won(t.left)}</b></span></div>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><button className="mpick" onClick={() => openSheet("month")} aria-label="달 바꾸기"><h3>{M}월 소비 요약</h3><Icon n="down" s={16} w={2} /></button><span className="tag">{S.demo === "supabase" ? "더미 데이터" : "예시 데이터"}</span></div>
          <button className="sumrow" onClick={() => go("/analysis")}><span className="t2">{M}월 총 지출</span><b className="num big">{won(t.total)}</b><Icon n="right" s={18} w={2} /></button>
          <div className="stack" aria-hidden="true">{t.cats.map((c) => <i key={c.k} style={{ width: `${((c.v / t.total) * 100).toFixed(2)}%`, background: CAT[c.k].col }} />)}</div>
          <div className="lg">{t.cats.map((c) => <span key={c.k}><i style={{ background: CAT[c.k].col }} />{CAT[c.k].n} {p1(c.v, t.total)}%</span>)}</div>
          <div className="hr" />
          <button className="sumrow" onClick={() => go("/benefit")}><span className="t2">실제 받은 캐시백</span><span className="tag g">받음</span><b className="num big">{won(t.got)}</b><Icon n="right" s={18} w={2} /></button>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>내 소비 패턴에 맞는 가맹점</h3></div>
          <p className="sub">자주 가는 음식점·카페 근처예요</p>
          <div className="lst">{top.map((m) => <MerchantRow key={m.id} m={m} />)}</div>
        </section>
        <p className="foot">금액·가맹점은 시연용 예시 데이터예요. 실제 온통대전 정책과 다를 수 있어요.</p>
      </div>
      <ChatFab />
      <TabBar active="/" />
    </Screen>
  );
}

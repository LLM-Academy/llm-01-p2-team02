"use client";

/**
 * 홈(요약 대시보드). 로그인·가입 없이 앱을 열면 바로 이 화면이 나와요.
 */
import Link from "next/link";
import { CAT, UPN } from "@/data/mockup";
import { topUp, useNearMerchants } from "@/lib/merchantsApi";
import { buildNotices } from "@/lib/notices";
import { maxCashback, p1, stats, won } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { ChatFab, Logo, Screen, TabBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { InstallBar } from "@/components/InstallBar";
import { MerchantRow } from "@/components/parts";

export default function HomePage() {
  const { S, openSheet, go } = useApp();
  const M = S.an.m, t = stats(S.tx, 2026, M), mx = maxCashback(2026, M, S.utype);
  const fav = topUp(t.tx);
  const near = useNearMerchants(t.tx.length ? t.tx : S.tx, fav, 3);
  const unread = buildNotices(S.tx).some((n) => !S.nt.read[n.id]);
  return (
    <Screen label="홈">
      <header className="hd">
        <Logo />
        <button className="rg" onClick={() => openSheet("region")} aria-label="지역 선택">대전 {S.region}<Icon n="down" s={16} w={2} /></button>
        <Link className="ib" href="/notifications" aria-label="알림"><Icon n="bell" />{unread && <i className="dot" />}</Link>
      </header>
      <div className="bd home">
        <InstallBar />
        <section className="panel lim" role="button" tabIndex={0} onClick={() => go("/benefit")}>
          <div className="rowb"><b>{M}월 혜택 적용 한도</b><span className="t3 sm">관리<Icon n="right" s={14} w={2} /></span></div>
          <div className="lim-a num"><b>{won(t.on)}</b> / {won(t.limit)}</div>
          <div className="bar"><i style={{ width: `${((t.on / t.limit) * 100).toFixed(1)}%` }} /></div>
          <div className="rowb sm"><span className="t2">사용률 {p1(t.on, t.limit)}%</span><span>남은 한도 <b className="num">{won(t.left)}</b></span></div>
        </section>
        <section className="sec">
          <div className="sh"><button className="mpick" onClick={() => openSheet("month")} aria-label="달 바꾸기"><h3>{M}월 소비 요약</h3><Icon n="down" s={16} w={2} /></button></div>
          <button className="sumrow" onClick={() => go("/analysis")}><span className="t2">{M}월 총 지출</span><b className="num big">{won(t.total)}</b><Icon n="right" s={18} w={2} /></button>
          <div className="stack" aria-hidden="true">{t.cats.map((c) => <i key={c.k} style={{ width: `${((c.v / t.total) * 100).toFixed(2)}%`, background: CAT[c.k].col }} />)}</div>
          <div className="lg">{t.cats.map((c) => <span key={c.k}><i style={{ background: CAT[c.k].col }} />{CAT[c.k].n} {p1(c.v, t.total)}%</span>)}</div>
          <div className="hr" />
          <button className="sumrow" onClick={() => go("/benefit")}><span className="t2">실제 받은 캐시백</span><span className="tag g">받음</span><b className="num big">{won(t.got)}</b><Icon n="right" s={18} w={2} /></button>
          {t.missed > 0 && <button className="sumrow" onClick={() => openSheet("missed")}><span className="t2">놓친 예상 캐시백</span><span className="tag o">예상</span><b className="num big o">{won(t.missed)}</b><Icon n="right" s={18} w={2} /></button>}
          {mx.won > 0 && <p className="t3 sm mxl">한 달에 최대 <b className="num">{won(mx.won)}</b>까지 받을 수 있어요.</p>}
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>내 소비 패턴에 맞는 가맹점</h3></div>
          <p className="sub">{near.anchor ? `${M}월에 가장 많이 쓴 ${fav ? UPN[fav] : "업종"}, 최근 결제한 ${near.anchor.dong ?? near.anchor.gu ?? "동네"} 근처에서 캐시백이 높은 곳부터 보여 드려요` : "결제 내역이 생기면 근처 가맹점을 추천해 드려요"}</p>
          <div className="lst">{near.L === null && near.anchor ? <p className="t3 sm">가맹점을 불러오는 중이에요.</p> : (near.L ?? []).map((m) => <MerchantRow key={m.id} m={m} />)}</div>
        </section>
      </div>
      <ChatFab />
      <TabBar active="/" />
    </Screen>
  );
}

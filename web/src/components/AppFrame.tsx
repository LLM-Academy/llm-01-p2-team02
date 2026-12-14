"use client";

/** 화면 틀: 상단 바(상태 표시줄+제목), 하단 탭, 챗봇 버튼, 빈 화면 안내 */
import Link from "next/link";
import type { ReactNode } from "react";
import { AppIcon, Icon } from "@/components/Icon";
import { useApp } from "@/lib/appState";

export function StatusBar() {
  return (
    <div className="sb">
      <span className="num">9:41</span>
      <span className="sbi">
        <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><rect x="0" y="8" width="3" height="4" rx=".8" fill="#191F28" /><rect x="5" y="5.5" width="3" height="6.5" rx=".8" fill="#191F28" /><rect x="10" y="3" width="3" height="9" rx=".8" fill="#191F28" /><rect x="15" y="0" width="3" height="12" rx=".8" fill="#191F28" /></svg>
        <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M8 11.6l2.3-2.7a3.3 3.3 0 0 0-4.6 0z" fill="#191F28" /><path d="M3.5 6.8a6.4 6.4 0 0 1 9 0" stroke="#191F28" strokeWidth="1.7" fill="none" strokeLinecap="round" /><path d="M1.1 4.1a9.8 9.8 0 0 1 13.8 0" stroke="#191F28" strokeWidth="1.7" fill="none" strokeLinecap="round" /></svg>
        <svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true"><rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="#191F28" strokeOpacity=".4" fill="none" /><rect x="2" y="2" width="17" height="9" rx="2" fill="#191F28" /><path d="M25 4.5v4a2 2 0 0 0 0-4z" fill="#191F28" fillOpacity=".45" /></svg>
      </span>
    </div>
  );
}

/** 한 화면. 상태 표시줄과 아래 홈 표시줄을 붙여 줘요 */
export function Screen({ label, children }: { label: string; children: ReactNode }) {
  const { S, reload } = useApp();
  return (
    <section className="screen" aria-label={label} aria-busy={!!S.loading}>
      <StatusBar />
      {S.loading && <div className="dload" role="status"><i />결제 데이터를 불러오는 중이에요</div>}
      {S.loadErr && <div className="dfail" role="alert"><div className="f1"><b>결제 데이터를 불러오지 못했어요</b><small>{S.loadErr}</small></div><button className="btn sm pri" onClick={reload}>다시 시도</button></div>}
      {children}
      <i className="hi" />
    </section>
  );
}

/** 상단 바. back이면 뒤로 가기 버튼과 가운데 제목, 아니면 큰 제목 */
export function TopBar({ title, back, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const { back: goBack } = useApp();
  if (back)
    return (
      <header className="hd bk">
        <button className="ib" onClick={goBack} aria-label="뒤로 가기"><Icon n="left" /></button>
        <h2>{title}</h2>
        {right}
      </header>
    );
  return <header className="hd"><h1>{title}</h1>{right}</header>;
}

export const TABS = [
  { href: "/", label: "홈", ic: "home" },
  { href: "/analysis", label: "소비 분석", ic: "chart" },
  { href: "/assistant", label: "AI 비서", ic: "chat" },
  { href: "/transactions", label: "결제 내역", ic: "receipt" },
  { href: "/me", label: "마이", ic: "user" },
];
/** 하단 탭 5개 */
export function TabBar({ active }: { active: string }) {
  return (
    <nav className="tb" aria-label="주요 메뉴">
      {TABS.map((t) => {
        const on = t.href === active;
        return (
          <Link key={t.href} href={t.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
            <Icon n={t.ic} s={24} w={on ? 2 : 1.8} />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** 오른쪽 아래 둥근 챗봇 버튼 */
export function ChatFab() {
  return (
    <Link className="fab" href="/assistant" aria-label="AI 비서에게 물어보기"><Icon n="chat" s={28} w={2} /></Link>
  );
}

export function Empty({ ic, t, d, btn, onClick }: { ic: string; t: string; d: string; btn?: string; onClick?: () => void }) {
  return (
    <div className="empty">
      <span className="em-i"><Icon n={ic} s={26} /></span>
      <b>{t}</b>
      <p>{d}</p>
      {btn && <button className="btn sm sec" onClick={onClick}>{btn}</button>}
    </div>
  );
}

export function Note({ ic = "info", children }: { ic?: string; children: ReactNode }) {
  return <p className="note"><Icon n={ic} s={16} /><span>{children}</span></p>;
}

export function Logo() {
  return <div className="logo"><AppIcon s={30} /><span className="wm sm">챙겼슈?</span></div>;
}

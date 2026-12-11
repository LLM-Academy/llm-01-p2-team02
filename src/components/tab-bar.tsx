'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** 하단 탭 5개(시안과 동일): 홈 · 소비 분석 · AI 비서 · 결제 내역 · 마이. 나머지 화면은 탭에서 숨기고 링크로 이동한다. */
const TABS = [
  { href: '/', label: '홈', icon: '🏠' },
  { href: '/analysis', label: '소비 분석', icon: '📊' },
  { href: '/assistant', label: 'AI 비서', icon: '💬' },
  { href: '/transactions', label: '결제 내역', icon: '🧾' },
  { href: '/my', label: '마이', icon: '👤' },
];

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav className="tabbar" aria-label="하단 메뉴">
      {TABS.map((t) => {
        const active = t.href === '/' ? pathname === '/' : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? 'tab active' : 'tab'} aria-current={active ? 'page' : undefined}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

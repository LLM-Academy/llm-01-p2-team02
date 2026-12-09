"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useStore } from "@/lib/store";

export function SampleBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
      예시 데이터
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100 ${className}`}>{children}</section>;
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-sky-600 text-white hover:bg-sky-700 disabled:bg-slate-300",
    ghost: "bg-slate-100 text-slate-800 hover:bg-slate-200",
    danger: "bg-rose-50 text-rose-700 hover:bg-rose-100",
  }[variant];
  return (
    <button className={`w-full rounded-xl px-4 py-3 text-sm font-semibold transition ${styles} ${className}`} {...props}>
      {children}
    </button>
  );
}

/** 로그인·잠금·연동 상태에 따라 화면 접근을 막는다 */
export function useGuard({ requireConnected = false } = {}) {
  const store = useStore();
  const router = useRouter();
  const { ready, account, unlocked } = store;
  const connected = (account?.connections.length ?? 0) > 0;
  const ok = ready && !!account && unlocked && (!requireConnected || connected);

  useEffect(() => {
    if (!ready) return;
    if (!account) router.replace("/login");
    else if (!unlocked) router.replace("/lock");
    else if (requireConnected && !connected) router.replace("/connect");
  }, [ready, account, unlocked, connected, requireConnected, router]);

  return { ...store, ok };
}

const NAV = [
  { href: "/analysis", label: "소비 분석", icon: "📊" },
  { href: "/recommend", label: "가맹점 추천", icon: "📍" },
  { href: "/connect", label: "연동", icon: "🔗" },
  { href: "/me", label: "내 정보", icon: "👤" },
];

export function AppShell({ title, children, back }: { title: string; children: ReactNode; back?: string }) {
  const path = usePathname();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-100 bg-white/90 px-4 py-3 backdrop-blur">
        {back && (
          <Link href={back} className="text-lg text-slate-500" aria-label="뒤로">
            ←
          </Link>
        )}
        <h1 className="flex-1 text-base font-bold text-slate-900">{title}</h1>
        <SampleBadge />
      </header>
      <main className="flex-1 space-y-3 px-4 py-4 pb-40">{children}</main>
      <button
        type="button"
        onClick={() => alert("챗봇은 다음 단계에서 붙일 예정이에요.")}
        className="fixed bottom-20 right-[max(1rem,calc(50%-14rem+1rem))] z-20 rounded-full bg-sky-600 px-4 py-3 text-sm font-semibold text-white shadow-lg"
      >
        💬 챗봇
      </button>
      <nav className="fixed bottom-0 left-1/2 z-10 grid w-full max-w-md -translate-x-1/2 grid-cols-4 border-t border-slate-100 bg-white">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-col items-center py-2 text-[11px] ${path.startsWith(n.href) ? "font-bold text-sky-700" : "text-slate-500"}`}
          >
            <span className="text-lg">{n.icon}</span>
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Loading() {
  return <div className="flex min-h-dvh items-center justify-center text-sm text-slate-400">불러오는 중…</div>;
}

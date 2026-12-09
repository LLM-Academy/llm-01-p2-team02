"use client";

import Link from "next/link";
import { SampleBadge } from "@/components/ui";

const PROVIDERS = [
  { id: "naver", label: "네이버 로그인", cls: "bg-[#03C75A] text-white" },
  { id: "kakao", label: "카카오 로그인", cls: "bg-[#FEE500] text-[#191919]" },
  { id: "google", label: "구글로 로그인", cls: "bg-white text-slate-800 ring-1 ring-slate-300" },
];

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-white px-6 py-10">
      <div className="space-y-3 pt-10">
        <SampleBadge />
        <h1 className="text-2xl font-bold leading-snug">
          온통대전,
          <br />
          어디서 써야 더 돌려받을까?
        </h1>
        <p className="text-sm text-slate-500">내 결제 내역을 분석해서 캐시백을 더 받을 수 있는 가맹점을 알려드려요.</p>
      </div>
      <div className="space-y-2">
        {PROVIDERS.map((p) => (
          <Link key={p.id} href={`/signup?provider=${p.id}`} className={`block rounded-xl py-3 text-center text-sm font-semibold ${p.cls}`}>
            {p.label}
          </Link>
        ))}
        <Link href="/signup?provider=phone" className="block py-3 text-center text-sm text-slate-500 underline">
          휴대폰 번호로 회원가입·로그인
        </Link>
        <p className="pt-2 text-center text-[11px] leading-relaxed text-slate-400">
          시연 버전이에요. 간편 로그인과 본인인증은 실제로 연결되지 않고, 이 브라우저에만 저장돼요.
        </p>
      </div>
    </div>
  );
}

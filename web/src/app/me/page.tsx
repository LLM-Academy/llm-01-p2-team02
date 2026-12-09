"use client";

import { useRouter } from "next/navigation";
import { AppShell, Button, Card, Loading, SampleBadge, useGuard } from "@/components/ui";
import { INSTITUTIONS } from "@/data/institutions";
import { DUMMY_USERS } from "@/lib/dummy";

const PROVIDER: Record<string, string> = { phone: "휴대폰", naver: "네이버", kakao: "카카오", google: "구글" };

export default function MePage() {
  const { ok, account, updateAccount, logout, withdraw } = useGuard();
  const router = useRouter();
  if (!ok || !account) return <Loading />;
  const nameOf = (id: string) => INSTITUTIONS.find((i) => i.id === id)?.name ?? id;

  return (
    <AppShell title="내 정보">
      <Card className="space-y-1 text-sm">
        <p className="text-lg font-bold">{account.displayName}님</p>
        <p className="text-slate-500">
          {PROVIDER[account.provider]} 로그인 · 본인인증 {account.phoneVerified ? "완료" : "미완료"}
        </p>
        <p className="text-slate-500">앱 잠금: 6자리 번호{account.biometric ? " + 생체 인증" : ""}</p>
      </Card>

      <Card className="space-y-2 text-sm">
        <div className="flex items-center gap-2 font-semibold">
          시연용 예시 사용자 <SampleBadge />
        </div>
        <select
          className="w-full rounded-lg border border-slate-200 px-2 py-1.5"
          value={account.demoUserId}
          onChange={(e) => {
            const u = DUMMY_USERS.find((x) => x.id === e.target.value)!;
            updateAccount((a) => ({ ...a, demoUserId: u.id, prefs: { ...a.prefs, baseDong: u.homeDong } }));
          }}
        >
          {DUMMY_USERS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label} · {u.ageGroup} · {u.homeDong}
            </option>
          ))}
        </select>
      </Card>

      <Card className="space-y-2 text-sm">
        <p className="font-semibold">동의·철회 기록</p>
        {account.consents.length === 0 && <p className="text-slate-400">기록이 없어요.</p>}
        {[...account.consents].reverse().map((c, i) => (
          <div key={i} className="flex justify-between text-xs">
            <span>
              {nameOf(c.institutionId)} · <b className={c.action === "동의" ? "text-emerald-600" : "text-rose-600"}>{c.action}</b>
            </span>
            <span className="text-slate-400">{new Date(c.at).toLocaleString("ko-KR")}</span>
          </div>
        ))}
      </Card>

      <Button
        variant="ghost"
        onClick={() => {
          logout();
          router.replace("/login");
        }}
      >
        로그아웃
      </Button>
      <Button
        variant="danger"
        onClick={() => {
          if (!confirm("탈퇴하면 계정, 기록, 연동 정보가 모두 삭제되고 되돌릴 수 없어요. 탈퇴할까요?")) return;
          withdraw();
          router.replace("/login");
        }}
      >
        회원 탈퇴
      </Button>
    </AppShell>
  );
}

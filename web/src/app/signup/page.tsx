"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, SampleBadge } from "@/components/ui";
import { DUMMY_USERS } from "@/lib/dummy";
import { useStore, type LoginProvider } from "@/lib/store";

const PROVIDER_LABEL: Record<LoginProvider, string> = { phone: "휴대폰", naver: "네이버", kakao: "카카오", google: "구글" };
const DEMO_CODE = "123456";

function SignupInner() {
  const params = useSearchParams();
  const provider = (params.get("provider") ?? "phone") as LoginProvider;
  const router = useRouter();
  const { login, accounts } = useStore();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [demoUserId, setDemoUserId] = useState(DUMMY_USERS[0].id);
  const [error, setError] = useState("");

  const phoneOk = /^01[016789]\d{7,8}$/.test(phone.replace(/-/g, ""));
  const id = `${provider}:${phone.replace(/-/g, "")}`;
  const existing = accounts[id];

  function submit() {
    if (code !== DEMO_CODE) {
      setError("인증번호가 맞지 않아요.");
      return;
    }
    const demo = DUMMY_USERS.find((u) => u.id === demoUserId)!;
    login({
      id,
      provider,
      displayName: existing?.displayName ?? (name || "사용자"),
      phoneVerified: true,
      demoUserId: existing?.demoUserId ?? demoUserId,
      homeDong: demo.homeDong,
    });
    router.replace(existing?.pin ? "/" : "/lock?setup=1");
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md space-y-4 bg-slate-50 px-5 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{PROVIDER_LABEL[provider]}로 시작하기</h1>
        <SampleBadge />
      </div>
      <p className="text-sm text-slate-500">처음이면 휴대폰 본인인증 후 가입되고, 이미 가입했다면 그대로 로그인돼요.</p>

      <Card className="space-y-3">
        <label className="block text-sm">
          이름
          <input className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="홍길동" />
        </label>
        <label className="block text-sm">
          휴대폰 번호
          <div className="mt-1 flex gap-2">
            <input
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01012345678"
            />
            <button
              type="button"
              disabled={!phoneOk}
              onClick={() => setSent(true)}
              className="rounded-lg bg-slate-800 px-3 text-sm text-white disabled:bg-slate-300"
            >
              {sent ? "재전송" : "인증 요청"}
            </button>
          </div>
        </label>
        {sent && (
          <label className="block text-sm">
            인증번호 6자리
            <input
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 tracking-widest"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError("");
              }}
            />
            <span className="mt-1 block text-xs text-amber-700">시연용 인증번호: {DEMO_CODE}</span>
          </label>
        )}
        {existing && <p className="text-xs text-sky-700">이미 가입된 번호예요. 인증하면 기존 계정으로 로그인해요.</p>}
      </Card>

      {!existing && (
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            시연용 예시 사용자 <SampleBadge />
          </div>
          <p className="text-xs text-slate-500">카드·계좌를 연동하면 이 사용자의 예시 결제 내역을 불러와요. (총 {DUMMY_USERS.length}명)</p>
          <select className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" value={demoUserId} onChange={(e) => setDemoUserId(e.target.value)}>
            {DUMMY_USERS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label} · {u.ageGroup} · {u.homeDong}
              </option>
            ))}
          </select>
        </Card>
      )}

      {error && <p className="text-sm text-rose-600">{error}</p>}
      <Button disabled={!sent || code.length !== 6} onClick={submit}>
        {existing ? "로그인" : "가입하기"}
      </Button>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupInner />
    </Suspense>
  );
}

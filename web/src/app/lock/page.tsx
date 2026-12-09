"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button, Loading } from "@/components/ui";
import { useStore } from "@/lib/store";

function Dots({ n }: { n: number }) {
  return (
    <div className="flex justify-center gap-3">
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={`h-3.5 w-3.5 rounded-full ${i < n ? "bg-sky-600" : "bg-slate-200"}`} />
      ))}
    </div>
  );
}

function LockInner() {
  const router = useRouter();
  const setupParam = useSearchParams().get("setup") === "1";
  const { ready, account, updateAccount, unlock, logout, logEvent } = useStore();
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [fails, setFails] = useState(0);

  const setup = setupParam || (account && !account.pin);

  useEffect(() => {
    if (ready && !account) router.replace("/login");
  }, [ready, account, router]);

  useEffect(() => {
    if (pin.length !== 6 || !account) return;
    const t = setTimeout(() => {
      if (setup) {
        if (!first) {
          setFirst(pin);
          setMsg("한 번 더 입력해 주세요.");
        } else if (first === pin) {
          updateAccount((a) => ({ ...a, pin }));
          logEvent("앱 잠금 설정");
          unlock();
          router.replace("/");
        } else {
          setFirst(null);
          setMsg("두 번 입력한 번호가 달라요. 처음부터 다시 입력해 주세요.");
        }
      } else if (pin === account.pin) {
        unlock();
        router.replace("/");
      } else {
        const f = fails + 1;
        setFails(f);
        setMsg(f >= 5 ? "5회 틀려서 로그아웃했어요. 다시 로그인해 주세요." : `번호가 맞지 않아요. (${f}/5)`);
        if (f >= 5) {
          logout();
          router.replace("/login");
        }
      }
      setPin("");
    }, 150);
    return () => clearTimeout(t);
  }, [pin, account, setup, first, fails, updateAccount, unlock, logout, logEvent, router]);

  if (!ready || !account) return <Loading />;

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "bio", "0", "del"];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-white px-6 py-12">
      <div className="space-y-6 pt-8 text-center">
        <h1 className="text-lg font-bold">{setup ? (first ? "앱 잠금 번호 확인" : "앱 잠금 번호 6자리를 정해 주세요") : "앱 잠금 번호를 입력해 주세요"}</h1>
        <Dots n={pin.length} />
        <p className="h-5 text-sm text-slate-500">{msg}</p>
        {setup && (
          <label className="flex items-center justify-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={account.biometric} onChange={(e) => updateAccount((a) => ({ ...a, biometric: e.target.checked }))} />
            생체 인증도 사용할게요
          </label>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {keys.map((k) => {
          if (k === "bio")
            return !setup && account.biometric ? (
              <button
                key={k}
                className="rounded-xl py-4 text-sm text-sky-700"
                onClick={() => {
                  // 시연: 실제 기기 생체 인증(WebAuthn) 대신 성공으로 처리
                  unlock();
                  router.replace("/");
                }}
              >
                생체 인증
              </button>
            ) : (
              <span key={k} />
            );
          if (k === "del")
            return (
              <button key={k} className="rounded-xl py-4 text-lg" onClick={() => setPin((p) => p.slice(0, -1))}>
                ⌫
              </button>
            );
          return (
            <button key={k} className="rounded-xl py-4 text-xl font-semibold active:bg-slate-100" onClick={() => setPin((p) => (p.length < 6 ? p + k : p))}>
              {k}
            </button>
          );
        })}
      </div>
      {!setup && (
        <Button
          variant="ghost"
          className="mt-4"
          onClick={() => {
            logout();
            router.replace("/login");
          }}
        >
          다른 계정으로 로그인
        </Button>
      )}
    </div>
  );
}

export default function LockPage() {
  return (
    <Suspense>
      <LockInner />
    </Suspense>
  );
}

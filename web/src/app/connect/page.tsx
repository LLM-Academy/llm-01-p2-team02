"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell, Button, Card, Loading, useGuard } from "@/components/ui";
import { INSTITUTIONS } from "@/data/institutions";

const SCOPE = ["결제일시", "가맹점명", "업종", "결제 금액"];
const PURPOSE = "소비 카테고리 분석과 온통대전 가맹점·예상 캐시백 추천";

type Step = "list" | "select" | "consent" | "auth" | "done";

export default function ConnectPage() {
  const { ok, account, updateAccount, logEvent } = useGuard();
  const [step, setStep] = useState<Step>("list");
  const [picked, setPicked] = useState<string[]>([]);
  const [agree, setAgree] = useState(false);

  if (!ok || !account) return <Loading />;
  const connectedIds = new Set(account.connections.map((c) => c.institutionId));
  const nameOf = (id: string) => INSTITUTIONS.find((i) => i.id === id)?.name ?? id;

  function finishAuth() {
    const now = new Date().toISOString();
    updateAccount((a) => ({
      ...a,
      connections: [...a.connections, ...picked.map((institutionId) => ({ institutionId, connectedAt: now }))],
      consents: [...a.consents, ...picked.map((institutionId) => ({ at: now, institutionId, action: "동의" as const, scope: SCOPE, purpose: PURPOSE }))],
    }));
    logEvent("기관 연결", picked.join(","));
    setStep("done");
  }

  function disconnect(id: string) {
    if (!confirm(`${nameOf(id)} 연결을 해제할까요? 이 기관에서 불러온 내역도 함께 사라져요.`)) return;
    const now = new Date().toISOString();
    updateAccount((a) => ({
      ...a,
      connections: a.connections.filter((c) => c.institutionId !== id),
      consents: [...a.consents, { at: now, institutionId: id, action: "철회", scope: SCOPE, purpose: PURPOSE }],
    }));
    logEvent("기관 해제", id);
  }

  return (
    <AppShell title="카드·계좌 연동">
      {step === "list" && (
        <>
          <Card className="space-y-1">
            <p className="text-sm font-semibold">연결된 기관 {account.connections.length}곳</p>
            <p className="text-xs text-slate-500">연동은 로그인과 별개예요. 기관마다 정보 전송에 따로 동의해야 연결돼요.</p>
          </Card>
          {account.connections.map((c) => (
            <Card key={c.institutionId} className="flex items-center justify-between">
              <div>
                <p className="font-semibold">{nameOf(c.institutionId)}</p>
                <p className="text-xs text-emerald-600">● 연결됨 · {new Date(c.connectedAt).toLocaleDateString("ko-KR")}</p>
              </div>
              <button className="text-sm text-rose-600" onClick={() => disconnect(c.institutionId)}>
                해제
              </button>
            </Card>
          ))}
          <Button
            onClick={() => {
              setPicked([]);
              setAgree(false);
              setStep("select");
            }}
          >
            기관 추가 연결
          </Button>
          {account.connections.length > 0 && (
            <Link href="/analysis" className="block text-center text-sm text-sky-700 underline">
              소비 분석 보러 가기 →
            </Link>
          )}
        </>
      )}

      {step === "select" && (
        <>
          <p className="text-sm text-slate-600">결제 내역을 불러올 기관을 골라 주세요.</p>
          {(["지역화폐", "카드사", "은행"] as const).map((kind) => (
            <Card key={kind} className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">{kind}</p>
              {INSTITUTIONS.filter((i) => i.kind === kind).map((i) => {
                const done = connectedIds.has(i.id);
                return (
                  <label key={i.id} className={`flex items-center gap-3 py-1 text-sm ${done ? "text-slate-400" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={done}
                      checked={done || picked.includes(i.id)}
                      onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i.id] : p.filter((x) => x !== i.id)))}
                    />
                    {i.name} {done && "(연결됨)"}
                  </label>
                );
              })}
            </Card>
          ))}
          <Button disabled={!picked.length} onClick={() => setStep("consent")}>
            다음
          </Button>
          <Button variant="ghost" onClick={() => setStep("list")}>
            취소
          </Button>
        </>
      )}

      {step === "consent" && (
        <>
          <Card className="space-y-3 text-sm">
            <p className="font-semibold">개인(신용)정보 전송 요구 동의</p>
            <dl className="space-y-2 text-slate-600">
              <div>
                <dt className="text-xs text-slate-400">보내는 곳</dt>
                <dd>{picked.map(nameOf).join(", ")}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">받는 정보</dt>
                <dd>{SCOPE.join(" · ")}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">목적</dt>
                <dd>{PURPOSE}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">받지 않는 정보</dt>
                <dd>카드번호, 계좌번호, 인증서 비밀번호</dd>
              </div>
            </dl>
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
              시연 버전은 실제 금융정보를 받지 않아요. 연결하면 팀이 만든 예시 결제 내역을 불러와요.
            </p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              위 내용에 동의해요 (필수)
            </label>
          </Card>
          <Button disabled={!agree} onClick={() => setStep("auth")}>
            동의하고 인증하기
          </Button>
        </>
      )}

      {step === "auth" && (
        <Card className="space-y-3 text-center">
          <p className="text-3xl">🔐</p>
          <p className="font-semibold">기관 인증</p>
          <p className="text-sm text-slate-500">
            실제 서비스에서는 각 기관의 인증 화면에서 인증해요.
            <br />이 앱은 인증서 비밀번호를 받지 않아요.
          </p>
          <Button onClick={finishAuth}>인증 완료 (시연)</Button>
        </Card>
      )}

      {step === "done" && (
        <Card className="space-y-3 text-center">
          <p className="text-3xl">✅</p>
          <p className="font-semibold">{picked.map(nameOf).join(", ")} 연결 완료</p>
          <Link href="/analysis" className="block rounded-xl bg-sky-600 py-3 text-sm font-semibold text-white">
            결제 내역 불러와서 분석하기
          </Link>
          <Button variant="ghost" onClick={() => setStep("list")}>
            연결된 기관 보기
          </Button>
        </Card>
      )}
    </AppShell>
  );
}

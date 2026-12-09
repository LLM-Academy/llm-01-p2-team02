"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppShell, Button, Card, Loading, useGuard } from "@/components/ui";
import { DONGS, MERCHANT_BY_ID } from "@/data/merchants";
import { rateFor, ruleFor } from "@/data/rules";
import { analyze, defaultMonth, pct, won } from "@/lib/analysis";
import { distanceKm } from "@/lib/recommend";
import { useMyData } from "@/lib/useMyData";

function MerchantDetailInner() {
  const { id } = useParams<{ id: string }>();
  const { ok, account, logEvent } = useGuard({ requireConnected: true });
  const data = useMyData(account);
  const m = MERCHANT_BY_ID.get(id);
  const [msg, setMsg] = useState("");

  const analysis = useMemo(() => {
    if (!data) return null;
    const mo = defaultMonth(data.transactions);
    return mo ? analyze(data.transactions, data.user.userType, mo) : null;
  }, [data]);

  useEffect(() => {
    if (ok && m) logEvent("추천 상세 조회", m.id);
    // 상세 화면 진입 1회만 기록
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, m?.id]);

  if (!ok || !account || !data) return <Loading />;
  if (!m)
    return (
      <AppShell title="가맹점" back="/recommend">
        <Card>가맹점을 찾을 수 없어요.</Card>
      </AppShell>
    );

  const rule = ruleFor(new Date());
  const rate = rateFor(rule, data.user.userType, m.type);
  const base = DONGS.find((d) => d.name === account.prefs.baseDong) ?? DONGS[0];
  const dist = distanceKm(base.lat, base.lng, m.lat, m.lng);
  const catSpend = analysis?.byCategory.find((c) => c.category === m.category)?.total ?? 0;
  const expected = Math.round(Math.min(catSpend, analysis?.cashback.monthlyLimit ?? 0) * rate);

  async function share() {
    const text = `${m!.name} (${m!.address}) — 온통대전 캐시백 ${pct(rate)}`;
    logEvent("추천 공유", m!.id);
    if (navigator.share) await navigator.share({ title: m!.name, text }).catch(() => {});
    else {
      await navigator.clipboard.writeText(text);
      setMsg("공유 문구를 복사했어요.");
    }
  }

  return (
    <AppShell title={m.name} back="/recommend">
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-lg font-bold">{m.name}</p>
            <p className="text-sm text-slate-500">
              {m.category} · {m.industry} · {m.type}
            </p>
          </div>
          <span className="rounded-xl bg-sky-50 px-3 py-2 text-lg font-bold text-sky-700">{pct(rate)}</span>
        </div>
        <p className="text-sm text-slate-600">{m.address}</p>
        <p className="text-sm text-slate-600">
          {account.prefs.baseDong}에서 약 {dist.toFixed(1)}km
        </p>
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          {analysis ? Number(analysis.month.slice(5)) : ""}월 {m.category} 지출 {won(catSpend)}만큼 여기서 온통대전으로 쓰면
          <br />
          예상 캐시백 <b className="text-sky-700">{won(expected)}</b> (월 한도 반영)
        </div>
        <p className="text-[11px] text-slate-400">
          요율은 {rule.from}~{rule.to} 규칙 기준이에요.{" "}
          <a className="underline" href={rule.source} target="_blank" rel="noreferrer">
            공식 누리집에서 확인
          </a>
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <a
          href={`https://map.kakao.com/link/to/${encodeURIComponent(m.name)},${m.lat},${m.lng}`}
          target="_blank"
          rel="noreferrer"
          onClick={() => logEvent("길찾기", m.id)}
          className="rounded-xl bg-slate-800 py-3 text-center text-sm font-semibold text-white"
        >
          길찾기
        </a>
        <Button variant="ghost" onClick={share}>
          공유
        </Button>
      </div>
      <Button
        onClick={() => {
          logEvent("이용 의향", m.id);
          setMsg("저장했어요. 다음에 들러 보세요!");
        }}
      >
        여기 가볼래요
      </Button>
      {msg && <p className="text-center text-sm text-sky-700">{msg}</p>}
    </AppShell>
  );
}

export default function MerchantDetail() {
  return (
    <Suspense>
      <MerchantDetailInner />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AppShell, Card, Loading, useGuard } from "@/components/ui";
import { INSTITUTIONS } from "@/data/institutions";
import { MERCHANT_BY_ID } from "@/data/merchants";
import { analyze, availableMonths, defaultMonth, monthOf, pct, won } from "@/lib/analysis";
import { useMyData } from "@/lib/useMyData";

const CAT_COLOR: Record<string, string> = {
  음식: "bg-orange-400",
  카페: "bg-amber-700",
  문화: "bg-violet-500",
  쇼핑: "bg-pink-500",
  생활: "bg-emerald-500",
};

export default function AnalysisPage() {
  const { ok, account } = useGuard({ requireConnected: true });
  const data = useMyData(account);
  const months = useMemo(() => (data ? availableMonths(data.transactions) : []), [data]);
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked ?? (data ? defaultMonth(data.transactions) : undefined);

  const a = useMemo(() => (data && month ? analyze(data.transactions, data.user.userType, month) : null), [data, month]);

  if (!ok || !data) return <Loading />;
  if (!a)
    return (
      <AppShell title="소비 분석">
        <Card>연결된 기관에서 불러온 결제 내역이 없어요.</Card>
      </AppShell>
    );

  const max = a.byCategory[0]?.total || 1;
  const limitUse = a.cashback.usedTowardLimit / a.cashback.monthlyLimit;
  const recent = data.transactions.filter((t) => monthOf(t.paidAt) === month).slice(0, 8);

  return (
    <AppShell title="소비 분석">
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-500">
          {data.user.label} · {data.user.userType}
        </span>
        <select className="rounded-lg border border-slate-200 bg-white px-2 py-1" value={month} onChange={(e) => setPicked(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>
              {m.replace("-", "년 ")}월
            </option>
          ))}
        </select>
      </div>

      <Card className="space-y-3">
        <div>
          <p className="text-xs text-slate-500">{Number(a.month.slice(5))}월 지출</p>
          <p className="text-2xl font-bold">{won(a.total)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-sky-50 p-3">
            <p className="text-xs text-slate-500">예상 캐시백</p>
            <p className="font-bold text-sky-700">{won(a.cashback.earned)}</p>
          </div>
          <div className="rounded-xl bg-rose-50 p-3">
            <p className="text-xs text-slate-500">놓친 캐시백</p>
            <p className="font-bold text-rose-600">{won(a.cashback.missed)}</p>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>캐시백 한도 {won(a.cashback.monthlyLimit)} 중</span>
            <span>
              {won(a.cashback.usedTowardLimit)} 사용 · 기본 {pct(a.cashback.rate)}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-sky-600" style={{ width: `${Math.min(100, limitUse * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">남은 한도 {won(a.cashback.remainingLimit)}</p>
        </div>
        {a.cashback.missed > 0 && (
          <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
            온통대전 가맹점에서 다른 카드로 결제한 내역이 있어요. 온통대전으로 결제했다면 약 {won(a.cashback.missed)}을 더 받을 수 있었어요.
          </p>
        )}
      </Card>

      <Card className="space-y-3">
        <p className="text-sm font-semibold">카테고리별 지출</p>
        {a.byCategory.map((c) => (
          <div key={c.category} className="space-y-1">
            <div className="flex justify-between text-sm">
              <span>
                {c.category} <span className="text-xs text-slate-400">{c.count}건</span>
              </span>
              <span className="font-medium">
                {won(c.total)} <span className="text-xs text-slate-400">{Math.round(c.share * 100)}%</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${CAT_COLOR[c.category]}`} style={{ width: `${(c.total / max) * 100}%` }} />
            </div>
          </div>
        ))}
        <Link href={`/recommend?category=${a.byCategory[0].category}`} className="block rounded-xl bg-sky-600 py-3 text-center text-sm font-semibold text-white">
          {a.byCategory[0].category} 가맹점 추천 받기
        </Link>
      </Card>

      {a.repeats.length > 0 && (
        <Card className="space-y-2">
          <p className="text-sm font-semibold">반복 소비</p>
          {a.repeats.map((r) => (
            <div key={r.merchantName} className="flex justify-between text-sm">
              <span>
                {r.merchantName} <span className="text-xs text-slate-400">{r.category}</span>
              </span>
              <span className="text-slate-600">
                {r.count}회 · {won(r.total)}
              </span>
            </div>
          ))}
        </Card>
      )}

      <Card className="space-y-2">
        <p className="text-sm font-semibold">최근 결제</p>
        {recent.map((t) => {
          const m = MERCHANT_BY_ID.get(t.merchantId);
          return (
            <div key={t.id} className="flex items-center justify-between border-b border-slate-50 py-1.5 text-sm last:border-0">
              <div>
                <p>
                  {t.merchantName}{" "}
                  {!m?.isOntong && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">비가맹점</span>}
                </p>
                <p className="text-xs text-slate-400">
                  {new Date(t.paidAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · {t.industry} ·{" "}
                  {INSTITUTIONS.find((i) => i.id === t.institutionId)?.name}
                </p>
              </div>
              <span className="font-medium">{won(t.amount)}</span>
            </div>
          );
        })}
      </Card>
      <p className="text-center text-[11px] text-slate-400">예상 캐시백은 규칙 데이터로 계산한 추정치예요. 실제 지급액과 다를 수 있어요.</p>
    </AppShell>
  );
}

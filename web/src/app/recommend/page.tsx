"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { AppShell, Card, Loading, useGuard } from "@/components/ui";
import { DONGS } from "@/data/merchants";
import { analyze, defaultMonth, pct, won } from "@/lib/analysis";
import { recommend } from "@/lib/recommend";
import { CATEGORIES, type Category, type MerchantType } from "@/lib/types";
import { useMyData } from "@/lib/useMyData";

const TYPES: MerchantType[] = ["골목형상점가", "전통시장", "청년창업", "착한가격업소"];

function RecommendInner() {
  const { ok, account, updateAccount } = useGuard({ requireConnected: true });
  const data = useMyData(account);
  const initial = useSearchParams().get("category") as Category | null;
  const [category, setCategory] = useState<Category | "전체">(initial && CATEGORIES.includes(initial) ? initial : "전체");
  const [showPrefs, setShowPrefs] = useState(false);

  const analysis = useMemo(() => {
    if (!data) return null;
    const m = defaultMonth(data.transactions);
    return m ? analyze(data.transactions, data.user.userType, m) : null;
  }, [data]);

  if (!ok || !account || !data) return <Loading />;
  if (!analysis)
    return (
      <AppShell title="가맹점 추천">
        <Card>추천하려면 결제 내역이 필요해요.</Card>
      </AppShell>
    );

  const prefs = account.prefs;
  const list = recommend(analysis, data.user.userType, prefs, category);
  const setPrefs = (p: Partial<typeof prefs>) => updateAccount((a) => ({ ...a, prefs: { ...a.prefs, ...p } }));

  return (
    <AppShell title="가맹점 추천">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {(["전체", ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${category === c ? "bg-sky-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            {c}
          </button>
        ))}
      </div>

      <Card className="space-y-2">
        <button className="flex w-full items-center justify-between text-sm" onClick={() => setShowPrefs((v) => !v)}>
          <span>
            📍 <b>{prefs.baseDong}</b> 기준 {prefs.maxKm}km 이내{prefs.likedTypes.length > 0 && ` · 선호 ${prefs.likedTypes.join(", ")}`}
          </span>
          <span className="text-sky-700">{showPrefs ? "닫기" : "변경"}</span>
        </button>
        {showPrefs && (
          <div className="space-y-3 border-t border-slate-100 pt-3 text-sm">
            <label className="block">
              위치
              <select className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5" value={prefs.baseDong} onChange={(e) => setPrefs({ baseDong: e.target.value })}>
                {DONGS.map((d) => (
                  <option key={d.name}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="block">
              이동 가능 거리 {prefs.maxKm}km
              <input type="range" min={1} max={15} className="w-full" value={prefs.maxKm} onChange={(e) => setPrefs({ maxKm: Number(e.target.value) })} />
            </label>
            <div>
              선호하는 가게 유형
              <div className="mt-1 flex flex-wrap gap-2">
                {TYPES.map((t) => {
                  const on = prefs.likedTypes.includes(t);
                  return (
                    <button
                      key={t}
                      onClick={() => setPrefs({ likedTypes: on ? prefs.likedTypes.filter((x) => x !== t) : [...prefs.likedTypes, t] })}
                      className={`rounded-full px-2.5 py-1 text-xs ${on ? "bg-sky-100 text-sky-800 ring-1 ring-sky-300" : "bg-slate-100 text-slate-600"}`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Card>

      {list.length === 0 && <Card className="text-sm text-slate-500">조건에 맞는 가맹점이 없어요. 거리를 늘려 보세요.</Card>}
      {list.map((r, i) => (
        <Link key={r.merchant.id} href={`/recommend/${r.merchant.id}`}>
          <Card className="mb-3 space-y-1.5 transition hover:ring-sky-200">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold">
                  <span className="mr-1 text-sky-600">{i + 1}</span>
                  {r.merchant.name}
                </p>
                <p className="text-xs text-slate-500">
                  {r.merchant.category} · {r.merchant.industry} · {r.distanceKm.toFixed(1)}km
                </p>
              </div>
              <span className="rounded-lg bg-sky-50 px-2 py-1 text-sm font-bold text-sky-700">{pct(r.rate)}</span>
            </div>
            {r.reasons.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {r.reasons.map((x) => (
                  <span key={x} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                    {x}
                  </span>
                ))}
              </div>
            )}
            {r.expectedMonthly > 0 && (
              <p className="text-xs text-slate-600">
                {Number(analysis.month.slice(5))}월 {r.merchant.category} 지출만큼 여기서 쓰면 약 <b className="text-sky-700">{won(r.expectedMonthly)}</b> 캐시백
              </p>
            )}
          </Card>
        </Link>
      ))}
      <p className="text-center text-[11px] text-slate-400">추천 기준: 내 지출 비중 · 캐시백 요율 · 거리 · 선호. 광고 노출은 없어요.</p>
    </AppShell>
  );
}

export default function RecommendPage() {
  return (
    <Suspense>
      <RecommendInner />
    </Suspense>
  );
}

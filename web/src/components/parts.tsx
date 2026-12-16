"use client";

/** 여러 화면이 같이 쓰는 조각: 업종 칩, 가맹점 줄, 결제 줄, 막대그래프, 도넛 */
import { useEffect, useRef } from "react";
import { CAT, UP, UPN, type Place, type Tx, type UpKey } from "@/data/mockup";
import { distLabel, kindLabel, man, merIc, placeRate, sum, won } from "@/lib/cashback";
import { useApp } from "@/lib/appState";
import { Icon } from "@/components/Icon";

/** 업종 칩 19개 + 전체. cnt를 주면 건수를 붙이고 0건은 흐리게 */
export function UpChips({ cur, onPick, cnt }: { cur: UpKey | ""; onPick: (k: UpKey | "") => void; cnt?: Partial<Record<UpKey, number>> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 고른 칩이 가운데 오게
    const r = ref.current, o = r?.querySelector<HTMLElement>(".chip.on");
    if (r) r.scrollLeft = o ? Math.max(0, o.offsetLeft - (r.clientWidth - o.offsetWidth) / 2) : 0;
  }, [cur]);
  const all: (readonly [UpKey | "", string])[] = [["", "전체"], ...UP];
  return (
    <div className="chips scx" role="tablist" aria-label="업종" ref={ref}>
      {all.map(([k, l]) => {
        const n = cnt && k ? cnt[k] || 0 : 0;
        return (
          <button key={k || "all"} className={`chip${cur === k ? " on" : ""}${cnt && k && !n ? " z" : ""}`} role="tab"
            aria-selected={cur === k} onClick={() => onPick(k)}>
            {l}{cnt && k && n ? <em className="num">{n}</em> : null}
          </button>
        );
      })}
    </div>
  );
}

/** 가맹점 한 줄. 누르면 가게 정보 시트 */
export function MerchantRow({ m, why, save, sel }: { m: Place; why?: boolean; save?: boolean; sel?: boolean }) {
  const { S, set, openSheet, showToast } = useApp();
  const saved = S.saved.includes(m.id);
  return (
    <div className={`mrow${sel ? " sel" : ""}`} role="button" tabIndex={0} onClick={() => openSheet("merchant", m.id)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openSheet("merchant", m.id); } }}>
      <span className="ico"><Icon n={merIc(m)} s={20} /></span>
      <div className="f1">
        <b>{m.n}</b>
        <small>{m.good && <span className="gp">착한가격</span>}{kindLabel(m)} · {distLabel(m)}</small>
        {why && <span className="why">{m.why}</span>}
      </div>
      <span className="rate num">캐시백 {placeRate(m, S.utype)}%</span>
      {save && (
        <button className={`ib sv${saved ? " on" : ""}`} aria-label={saved ? "저장 해제" : "저장"} aria-pressed={saved}
          onClick={(e) => { e.stopPropagation(); set((d) => { d.saved = saved ? d.saved.filter((x) => x !== m.id) : [...d.saved, m.id]; }); showToast(saved ? "저장을 해제했어요" : "저장한 가맹점에 담았어요"); }}>
          <Icon n="bookmark" s={20} />
        </button>
      )}
    </div>
  );
}

/** 결제 한 줄 */
export function TxRow({ x, onClick }: { x: Tx; onClick?: () => void }) {
  const miss = x.p !== "on" && x.mc, cb = x.cbr ?? 0, c = CAT[x.c] || CAT.none;
  return (
    <button className="tx" onClick={onClick}>
      <span className="ico"><Icon n={c.ic} s={20} /></span>
      <div className="f1"><b>{x.n}</b><small>{UPN[x.u] || c.n} · {x.h || "시간 없음"} · {x.app ? `${x.app} 배달 · ` : ""}{x.p === "on" ? "온통대전" : "일반 결제"}</small></div>
      <div className="ta">
        <b className="num">{won(x.a)}</b>
        {miss ? <span className="o xs">{x.app ? "땡겨요로 챙기기" : "혜택 비교하기"}</span>
          : x.p === "on" ? <span className="g xs">캐시백 {won(cb)} 적용</span>
            : <span className="t3 xs">{x.x || "비교 대상 아님"}</span>}
      </div>
    </button>
  );
}

/** 결제를 누르면: 이미 캐시백 받음 → 안내 시트, 비교 가능 → 혜택 비교 화면, 아니면 비교 불가 시트 */
export function useOpenTx() {
  const { openSheet, go, set } = useApp();
  return (x: Tx, hasAlt: boolean) => {
    if (x.p === "on") return openSheet("txon", x.id);
    if (x.mc && hasAlt) { set((d) => { d.cmp = { sel: "" }; }); go(`/recommend/${x.id}`); }
    else openSheet("txna", x.id);
  };
}

/** 6개월 막대그래프. 점선은 평균(아직 안 끝난 이번 달은 평균에서 빼요) */
export function BarChart({ ms, sel, onPick, extra }: { ms: { m: number; v: number }[]; sel: number; onPick?: (m: number) => void; extra?: React.ReactNode }) {
  const { S } = useApp();
  const done = ms.filter((x) => x.m !== Number(S.today.slice(5, 7))), base = done.length ? done : ms;
  const max = Math.max(1, ...ms.map((x) => x.v)), avg = sum(base, (x) => x.v) / Math.max(1, base.length), H = 118;
  return (
    <div className="bc">
      <div className="bc-p">
        <div className="bc-avg" style={{ bottom: `${((avg / max) * H).toFixed(1)}px` }} />
        {ms.map((x) => (
          <button key={x.m} className={`bc-c${x.m === sel ? " on" : ""}`} tabIndex={onPick ? undefined : -1}
            onClick={onPick ? () => onPick(x.m) : undefined} aria-label={`${x.m}월 ${won(x.v)}`}>
            <em className="num">{man(x.v)}</em><i style={{ height: `${((x.v / max) * H).toFixed(1)}px` }} />
          </button>
        ))}
      </div>
      <div className="bc-x">{ms.map((x) => <span key={x.m} className={`${x.m === sel ? "on" : ""}${onPick ? " pick" : ""}`} onClick={onPick ? () => onPick(x.m) : undefined}>{x.m}월</span>)}</div>
      {extra}
      <p className="bc-n">점선은 {base.length === ms.length ? "" : "지난 "}{base.length}개월 평균 {man(avg)}원</p>
    </div>
  );
}

/** 분류별 도넛 그래프 */
export function Donut({ cats, total, size = 136, th = 22 }: { cats: { k: keyof typeof CAT; v: number }[]; total: number; size?: number; th?: number }) {
  const r = (size - th) / 2, C = 2 * Math.PI * r, c = size / 2;
  const lens = cats.map((k) => (k.v / total) * C);
  const offs = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={c} cy={c} r={r} fill="none" stroke="#F2F4F6" strokeWidth={th} />
      {cats.map((k, i) => (
        <circle key={k.k} cx={c} cy={c} r={r} fill="none" stroke={CAT[k.k].col} strokeWidth={th}
          strokeDasharray={`${Math.max(lens[i] - 2, 0).toFixed(2)} ${C.toFixed(2)}`} strokeDashoffset={(-offs[i]).toFixed(2)} transform={`rotate(-90 ${c} ${c})`} />
      ))}
    </svg>
  );
}

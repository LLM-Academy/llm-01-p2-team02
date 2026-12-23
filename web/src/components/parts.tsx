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

/** "업종 · 거리 · 걸어서 약 4분"이 두 줄이 될 때 점 뒤에서만 줄이 바뀌게 해요 */
export const dotWrap = (t: string) => t.split(" · ").map((x) => x.replaceAll(" ", "\u00a0").replaceAll("/", "/\u2060").replaceAll("·", "\u2060·\u2060")).join("\u00a0· ");

/** 띄어쓰기 없이 긴 가게 이름이 한 줄에 안 들어가면 "대전○○점" 앞에서 줄이 바뀌게 해요(예: 버거앤프라이즈 / 대전노은역점). 한 줄에 들어가면 그대로예요 */
export const nameWrap = (n: string) => n.replace(/([^\s])(대전[가-힣0-9]*점)$/, "$1\u200B$2");

/** 저장은 가게 번호로 해요. 혜택 비교에서 연 가게("a:결제id:가게id")도 가게id로 저장해야 저장한 가맹점 목록에서 찾을 수 있어요 */
export const placeKey = (id: string) => (id.startsWith("a:") ? id.split(":")[2] || id : id);

/** 가게 저장·해제. 가게 줄의 저장 버튼과 가게 정보 시트가 같이 써요 */
export function useSave(id: string) {
  const { S, set, showToast } = useApp();
  const key = placeKey(id), on = S.saved.includes(key);
  const toggle = () => {
    set((d) => { d.saved = on ? d.saved.filter((x) => x !== key) : [...new Set([...d.saved, key])]; });
    showToast(on ? "저장을 해제했어요" : "저장했어요. 마이에서 모아 볼 수 있어요");
  };
  return { on, toggle };
}

/** 가게 줄 오른쪽 끝의 저장 버튼. 가게 정보를 열지 않고 바로 저장해요 */
export function SaveBtn({ m }: { m: Place }) {
  const { on, toggle } = useSave(m.id);
  return (
    <button type="button" className={`sv${on ? " on" : ""}`} aria-label={`${m.n} ${on ? "저장됨, 누르면 해제" : "저장"}`} aria-pressed={on}
      onClick={(e) => { e.stopPropagation(); toggle(); }} onKeyDown={(e) => e.stopPropagation()}>
      <Icon n="bookmark" s={20} w={2} /><small>{on ? "저장됨" : "저장"}</small>
    </button>
  );
}

/** AI 비서 답에 나오는 가게 카드: 이름과 저장 버튼만 보여 줘요. 업종·거리·캐시백은 가게를 누르면 나오는 가게 정보에 있어요.
 *  코스면 순서(no)와 시간대(slot: 점심·카페·놀거리·저녁)도 붙어요. 순서는 이름과 다른 칸이라 이름이 길어도 번호만 따로 떨어지지 않아요 */
export function PlaceCard({ m, no, slot }: { m: Place; no?: number; slot?: string }) {
  const { openSheet } = useApp();
  return (
    <div className="merw">
      <button type="button" className="merb" onClick={() => openSheet("merchant", m.id)}>
        <b className="mn">{no != null && <i className="num">{no}.</i>}<span>{nameWrap(m.n)}</span></b>
        {slot && <small>{slot}</small>}
      </button>
      <SaveBtn m={m} />
    </div>
  );
}

/** 가맹점 한 줄. 누르면 가게 정보 시트, 오른쪽은 저장 버튼 */
export function MerchantRow({ m, why, sel }: { m: Place; why?: boolean; sel?: boolean }) {
  const { S, openSheet } = useApp();
  return (
    <div className={`mrow${sel ? " sel" : ""}`} role="button" tabIndex={0} onClick={() => openSheet("merchant", m.id)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openSheet("merchant", m.id); } }}>
      <span className="ico"><Icon n={merIc(m)} s={20} /></span>
      <div className="f1">
        <b>{m.n}</b>
        <small>{m.good && <span className="gp">착한가격</span>}{dotWrap(`${kindLabel(m)} · ${distLabel(m)}`)}</small>
        {why && <span className="why">{m.why}</span>}
      </div>
      <span className="rate num"><small>캐시백</small>{placeRate(m, S.utype)}%</span>
      <SaveBtn m={m} />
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

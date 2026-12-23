"use client";

/**
 * 혜택 비교: /recommend/결제id (예: /recommend/H0002).
 * 내가 결제한 가게와 주변 대체 가맹점의 캐시백을 비교해요.
 */
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { rateOn, ruleNow, ruleOn, ymdOf } from "@/data/rules";
import { CAT, txPlace, type Place, type Tx } from "@/data/mockup";
import { cashback, cmpSel, distLabel, kindLabel, placeRate, wd, won } from "@/lib/cashback";
import { fetchAlternatives } from "@/lib/merchantsApi";
import { PlaceLink } from "@/components/MapLink";
import { hasSupabase } from "@/lib/supabase";
import { useApp } from "@/lib/appState";
import { Empty, Note, Screen, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { KakaoMap } from "@/components/KakaoMap";
import { useLocation, type LatLng } from "@/lib/useLocation";
import { dotWrap, SaveBtn, UpChips } from "@/components/parts";

/** 내 위치가 이만큼(m) 넘게 바뀌어야 가맹점을 다시 찾아요. 가만히 있어도 위치는 조금씩 흔들려요 */
const MOVE_M = 50;
/** 두 좌표 사이의 어림 거리(m). 대전 근처에서만 써요 */
const apart = (a: LatLng, b: LatLng) => Math.hypot((a.lat - b.lat) * 111000, (a.lng - b.lng) * 89600);

function CompareInner() {
  const { id } = useParams<{ id: string }>();
  const { S, set, openSheet, naver, go } = useApp();
  const tx = S.tx.find((t) => t.id === id);
  const curU = tx ? (S.cmp.u === undefined ? tx.u : S.cmp.u) : "";
  /** 추천 기준: 결제한 곳 주변(가게 좌표) / 내 위치 주변(현재 위치 좌표). 둘 다 recommend_alternatives에 좌표를 넘겨요 */
  const { pos: me, status: meSt, setFixed } = useLocation();
  const [base, setBase] = useState<"paid" | "me">("paid");
  const useMe = base === "me" && !!me;
  /** 가맹점을 찾을 때 쓴 내 위치. 지도의 내 위치 점은 me로 바로 움직이고, 목록은 MOVE_M 넘게 움직였을 때만 바꿔요 */
  const [from, setFrom] = useState<LatLng | null>(null);
  if (me && (!from || apart(from, me) > MOVE_M)) setFrom(me);
  const [live, setLive] = useState<{ view: string; L: Place[] | null } | null>(null);
  /** 보는 조건(결제·업종·기준). 이게 같으면 새 목록을 받는 동안 앞의 목록과 지도를 그대로 둬요 */
  const view = `${tx?.id}|${curU}|${base}|${useMe}`;
  const key = `${view}|${useMe && from ? `${from.lat},${from.lng}` : ""}`;
  useEffect(() => {
    if (!tx || !hasSupabase) return;
    let off = false;
    fetchAlternatives(tx, curU, 10, useMe && from ? from : undefined).then((L) => { if (!off) setLive((p) => ({ view, L: L ?? (p?.view === view ? p.L : null) })); });
    return () => { off = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveL = live && live.view === view ? live.L : null;
  const loading = hasSupabase && !!tx && live?.view !== view;
  const C = tx ? cmpSel(tx, S.cmp.u, S.cmp.sel, liveL) : null;
  const sel = tx && C ? C.sel : undefined;

  if (tx && tx.app && tx.p !== "on") return <Delivery tx={tx} />;

  if (!tx || !C || !sel)
    return (
      <Screen label="혜택 비교">
        <TopBar title="혜택 비교" back />
        <div className="bd">{S.loading || loading ? <Empty ic="store" t="주변 가맹점을 불러오는 중이에요" d="잠시만 기다려 주세요." />
          : !tx ? <Empty ic="receipt" t="결제를 찾을 수 없어요" d="결제 내역에서 다시 골라 주세요." btn="결제 내역으로" onClick={() => go("/transactions")} />
          : C?.u ? <Empty ic="store" t="주변에 같은 업종 가맹점이 없어요" d="다른 업종까지 넓혀서 찾아볼까요?" btn="전체 업종 보기" onClick={() => set((d) => { d.cmp = { u: "", sel: "" }; })} />
          : <Empty ic="store" t="주변 가맹점을 찾지 못했어요" d="이 결제는 비교할 가맹점이 없어요." btn="결제 내역으로" onClick={() => go("/transactions")} />}</div>
      </Screen>
    );

  const alts = C.L, u = C.u, amt = tx.a, got = tx.cbr ?? 0, then = rateOn(ruleOn(ymdOf(tx.y, tx.m, tx.d)), S.utype), today = rateOn(ruleNow(), S.utype);
  const ex = (p: Place) => cashback(amt, placeRate(p, S.utype)), exp = ex(sel), plain = cashback(amt, placeRate({}, S.utype));
  const max = Math.max(...alts.map(ex), exp, got, 1);
  /** 결제한 가게와 같은 업종을 보고 있고, 세부 그룹(예: 면요리)으로 찾은 목록인지 */
  const grp = !!tx.gl && u === tx.u && alts.some((a) => a.lv);

  return (
    <Screen label="혜택 비교">
      <TopBar title="혜택 비교" back  />
      <div className="bd">
        <section className="sec" style={{ paddingTop: 8, paddingBottom: 20 }}>
          <div className="lbl">내가 결제한 가게</div>
          <div className="paid">
            <div className="paid-r"><span className="ico"><Icon n={CAT[tx.c]?.ic || "help"} s={20} /></span><div className="f1"><b>{tx.n}</b><small>{tx.m}월 {tx.d}일 ({wd(tx.y, tx.m, tx.d)}) {tx.h} · {tx.p === "on" ? "온통대전" : "다른 카드"}</small></div><b className="num">{won(amt)}</b></div>
            <div className="paid-b"><span className="t2">실제 받은 캐시백</span><b className="num">{won(got)}</b>{!got && <span className="tag">온통대전 미사용</span>}</div>
          </div>
        </section>
        <section className="msg" aria-live="polite">
          <p className="m1">같은 금액으로</p><p className="m2"><b className="num">{won(exp - got)}</b>더</p><p className="m3">챙길 수 있었어요.</p>
          <p className="t2 sm">{sel.n}에서 {won(amt)}을 결제했을 때의 예상 캐시백이에요.{then !== today && ` 지금 캐시백률 기준이고, 결제한 날의 기본 캐시백은 ${then}%였어요.`}</p>
        </section>
        <section className="cbars" aria-label="캐시백 비교 그래프">
          <div className="cb"><div className="cb-l"><small>기존 방문 가게</small><b>{tx.n}</b></div><div className="cb-t"><i style={{ width: `${((got / max) * 100).toFixed(1)}%` }} /></div><b className="cb-v num t3">{won(got)}</b></div>
          <div className="cb on"><div className="cb-l"><small>추천 가맹점</small><b>{sel.n}</b></div><div className="cb-t"><i style={{ width: `${((exp / max) * 100).toFixed(1)}%` }} /></div><b className="cb-v num o">{won(exp)}</b></div>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>주변 대체 가맹점</h3><span className="t3 sm">{alts.length}곳</span></div>
          <p className="sub">{grp ? `결제한 가게 가까이에서 같은 ${tx.gl} 가게를 먼저, 모자라면 비슷한 업종까지 보여 줘요. 비슷한 거리라면 캐시백이 더 높은 착한가격업소를 앞에 둬요.` : "결제한 가게 근처의 온통대전 가맹점을 업종별로 볼 수 있어요. 캐시백이 더 높은 착한가격업소를 먼저 보여 줘요."} 가게나 지도의 번호를 누르면 자세히 보기와 지도 보기가 나와요.</p>
          <div className="basesw" role="group" aria-label="추천 기준">
            <button className={base === "paid" ? "on" : ""} aria-pressed={base === "paid"} onClick={() => { set((d) => { d.cmp.sel = ""; }); setBase("paid"); }}>결제한 곳 주변</button>
            <button className={base === "me" ? "on" : ""} aria-pressed={base === "me"} onClick={() => { set((d) => { d.cmp.sel = ""; }); setBase("me"); }}>내 위치 주변</button>
          </div>
          {base === "me" && !me && <p className="t3 xs" style={{ margin: "0 0 10px" }}>{meSt === "loading" ? "내 위치를 찾는 중이에요." : "내 위치를 알 수 없어 결제한 곳 기준으로 보여 줘요."} {meSt !== "loading" && <button type="button" className="lnk" onClick={() => setFixed(true)}>고정 위치(KT인재개발원) 쓰기</button>}</p>}
          <UpChips cur={u} onPick={(k) => set((d) => { d.cmp = { u: k, sel: "" }; })} />
          <KakaoMap fitKey={view} selId={sel.id} onPick={(pid) => set((d) => { d.cmp.sel = pid; })} pins={[
            ...(() => { const p = txPlace(tx); return p.lat != null && p.lng != null ? [{ id: "paid", lat: p.lat, lng: p.lng, label: tx.n, kind: "paid" as const }] : []; })(),
            ...alts.flatMap((a, i) => (a.lat != null && a.lng != null ? [{ id: a.id, lat: a.lat, lng: a.lng, label: a.n, kind: "alt" as const, no: i + 1 }] : [])),
            ...(me ? [{ id: "me", lat: me.lat, lng: me.lng, label: "내 위치", kind: "me" as const }] : []),
          ]} />
          <div className="alts" role="radiogroup" aria-label="추천 가맹점 선택">
            {alts.length ? alts.map((a, i) => {
              const on = a.id === sel.id;
              return (
                <div key={a.id} className={`altw${on ? " on" : ""}`}>
                  <div className="altr"><button className={`alt${on ? " on" : ""}`} role="radio" aria-checked={on} onClick={() => set((d) => { d.cmp.sel = a.id; })}>
                    <span className="no">{i + 1}</span>
                    <div className="f1"><b>{a.n}</b><small>{dotWrap(`${kindLabel(a)} · ${distLabel(a)}`)}</small>
                      {(a.good || a.fr || a.approx || (a.lv && a.lv !== "same")) && <span className="atags">{a.good && <span className="tag o">착한가격{ex(a) > plain ? ` +${won(ex(a) - plain)} 더` : ""}</span>}{a.lv === "family" && <span className="tag">비슷한 업종</span>}{a.lv === "broad" && <span className="tag">다른 메뉴</span>}{a.fr && <span className="tag">프랜차이즈</span>}{a.approx && <span className="tag">대략 위치</span>}</span>}</div>
                    <div className="ae"><small>예상 캐시백</small><b className="num">{won(ex(a))}</b><small className="num">{placeRate(a, S.utype)}%</small></div>
                  </button><SaveBtn m={a} /></div>
                  {on && <div className="altact"><button type="button" className="mapgo" onClick={() => openSheet("merchant", `a:${tx.id}:${a.id}`)}><Icon n="store" s={18} /><span>자세히 보기</span></button><PlaceLink className="mapgo" name={a.n} addr={a.addr} lat={a.lat} lng={a.lng} dong={a.dong} onOpen={() => naver(a.n, false)}><Icon n="map" s={18} /><span>지도 보기</span><small>카카오맵</small></PlaceLink></div>}
                </div>
              );
            }) : <p className="t3 sm" style={{ padding: "8px 0 4px" }}>이 업종은 근처 가맹점이 없어요. 다른 업종을 골라 보세요.</p>}
          </div>
          <p className="t3 xs" style={{ marginTop: 6 }}>
            {loading ? "온통대전 가맹점 정보를 불러오는 중이에요…" : liveL ? `온통대전 가맹점 공공데이터 기준이에요. ${grp ? "1km 안 → 같은 동 → 같은 구 순서로, 그 안에서 같은 종류를 먼저 보여 줘요. 거리가 비슷하면(250m 단위) 착한가격업소를 앞에 둬요. 위치가 대략인 가게는 맨 뒤예요." : "착한가격업소를 앞에, 그다음은 가까운 순서로 보여 줘요."} 걸어서 걸리는 시간은 직선거리로 어림한 값이에요.` : "가맹점 정보를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요."}
          </p>
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>실질 지출 비교</h3></div>
          <table className="ct">
            <thead><tr><th /><th scope="col">기존 가게</th><th scope="col" className="o">추천 가맹점</th></tr></thead>
            <tbody>
              <tr><th scope="row">결제 금액</th><td>{won(amt)}</td><td className="hl">{won(amt)}</td></tr>
              <tr><th scope="row">캐시백</th><td>{won(got)}</td><td className="hl o">−{won(exp)} <small>예상</small></td></tr>
              <tr className="tot"><th scope="row">캐시백 반영<br />실질 지출</th><td>{won(amt - got)}</td><td className="hl"><b>{won(amt - exp)}</b></td></tr>
            </tbody>
          </table>
          <Note>동일 금액 결제 및 혜택 적용 조건 충족 시 예상 금액입니다. 실제 지급 금액과 다를 수 있어요.</Note>
        </section>
        <div style={{ height: 8 }} />
      </div>
      <div className="cta"><button className="btn pri" onClick={() => openSheet("merchant", `a:${tx.id}:${sel.id}`)}>추천 가맹점 자세히 보기</button></div>
    </Screen>
  );
}

/** 주소의 결제 id는 실행할 때만 알 수 있어서 Suspense로 감싸요 */
export default function ComparePage() {
  return <Suspense fallback={<section className="screen" />}><CompareInner /></Suspense>;
}

/** 배달 결제: 근처 식당 대신 땡겨요(대전 공공 배달앱)에서 온통대전으로 주문하는 방법을 안내해요 */
function Delivery({ tx }: { tx: Tx }) {
  const { S, set, go } = useApp();
  const miss = tx.cbm ?? 0;
  const dd = S.tx.filter((t) => t.app === "땡겨요" && t.p === "on");
  const ddCb = dd.reduce((s, t) => s + (t.cbr ?? 0), 0);
  return (
    <Screen label="혜택 비교">
      <TopBar title="혜택 비교" back />
      <div className="bd">
        <section className="sec" style={{ paddingTop: 8, paddingBottom: 20 }}>
          <div className="lbl">내가 주문한 배달</div>
          <div className="paid">
            <div className="paid-r"><span className="ico"><Icon n="bag" s={20} /></span><div className="f1"><b>{tx.n}</b><small>{tx.m}월 {tx.d}일 ({wd(tx.y, tx.m, tx.d)}) {tx.h} · {tx.app} 배달 · 일반 결제</small></div><b className="num">{won(tx.a)}</b></div>
            <div className="paid-b"><span className="t2">실제 받은 캐시백</span><b className="num">{won(tx.cbr ?? 0)}</b><span className="tag">온통대전 미사용</span></div>
          </div>
        </section>
        <section className="msg" aria-live="polite">
          {miss > 0 ? <>
            <p className="m1">땡겨요에서 온통대전으로 주문했다면</p><p className="m2"><b className="num">{won(miss)}</b>더</p><p className="m3">챙길 수 있었어요.</p>
          </> : <>
            <p className="m1">이 가게는 캐시백 대상이 아니에요.</p>
            <p className="t2 sm">땡겨요에 있는 온통대전 가맹점에서 주문하면 캐시백을 받을 수 있어요.</p>
          </>}
        </section>
        <div className="gap" />
        <section className="sec">
          <div className="sh"><h3>배달도 캐시백 받는 방법</h3></div>
          <ol className="dsteps">
            <li><b>땡겨요 앱에서 주문해요</b><small>대전시 공공 배달앱이에요. 같은 가게가 있는지 먼저 찾아보세요.</small></li>
            <li><b>결제 수단을 온통대전 카드로 골라요</b><small>다른 카드로 내면 캐시백이 붙지 않아요.</small></li>
            <li><b>캐시백이 자동으로 쌓여요</b><small>월 혜택 적용 한도 안에서 적용돼요.</small></li>
          </ol>
          {dd.length > 0 && <p className="t2 sm" style={{ marginTop: 12 }}>한결 님은 땡겨요에서 온통대전으로 {dd.length}번 주문해서 캐시백 {won(ddCb)}을 받았어요.</p>}
        </section>
      </div>
      <div className="cta" style={{ display: "flex", gap: 8 }}>
        <button className="btn sec" onClick={() => { set((d) => { Object.assign(d.tm, { f: "all", cat: "", u: "", q: "배달", ym: tx.y * 100 + tx.m, search: true }); }); go("/transactions"); }}>배달 결제 보기</button>
        <a className="btn pri" href="https://www.ddangyo.com" target="_blank" rel="noopener noreferrer">땡겨요 열기</a>
      </div>
    </Screen>
  );
}

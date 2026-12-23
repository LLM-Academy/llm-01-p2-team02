"use client";

/** 아래에서 올라오는 시트(시안의 SH)와 알림 토스트 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CAT, CO, GU, UT, type CatKey, type Place } from "@/data/mockup";
import { rateOn, ruleNow, ruleOn, ymdOf } from "@/data/rules";
import { applyCashback, cashback, dist, distLabel, fmt, kindLabel, maxCashback, merIc, p1, placeRate, stats, sum, won, wd } from "@/lib/cashback";
import { LIVE } from "@/lib/merchantsApi";
import { kakaoMarkerUrl, kakaoSearchUrl } from "@/lib/mapLink";
import { PlaceLink } from "@/components/MapLink";
import { MerchantLocation } from "@/components/MerchantLocation";
import { useApp, type AppState } from "@/lib/appState";
import { recallReply } from "@/lib/assistantApi";
import { Empty, Note } from "@/components/AppFrame";
import { AppIcon, Icon, MapMark } from "@/components/Icon";
import { openOutside, promptInstall, useInstall, type InstallEnv } from "@/lib/install";
import { MerchantRow, placeKey, TxRow, useOpenTx, useSave } from "@/components/parts";

/** 시트 껍데기: 손잡이, 제목, 닫기, 본문, 아래 버튼 */
export function SheetShell({ title, children, foot }: { title: ReactNode; children: ReactNode; foot?: ReactNode }) {
  const { closeSheet } = useApp();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus({ preventScroll: true }), 60); return () => clearTimeout(t); }, []);
  return (
    <>
      <div className="sh-g" />
      <div className="sh-h"><h3>{title}</h3><button ref={ref} className="ib" onClick={closeSheet} aria-label="닫기"><Icon n="x" s={22} /></button></div>
      <div className="sh-b">{children}</div>
      {foot && <div className="sh-f">{foot}</div>}
    </>
  );
}
const Tgl = ({ on, l, d, onClick }: { on: boolean; l: string; d?: string; onClick: () => void }) => (
  <button className="trow" role="switch" aria-checked={on} onClick={onClick}>
    <div className="f1"><b>{l}</b>{d && <small>{d}</small>}</div><i className={`tg${on ? " on" : ""}`} />
  </button>
);
const Radio = ({ on, l, d, onClick }: { on: boolean; l: string; d?: string; onClick: () => void }) => (
  <button className={`opt${on ? " on" : ""}`} role="radio" aria-checked={on} onClick={onClick}>
    <div className="f1"><b>{l}</b>{d && <small>{d}</small>}</div><i className="rad" />
  </button>
);
/** 휴대폰의 공유 창을 띄우고, 없으면 글과 주소를 복사해요. 결과 안내 글을 돌려줘요(취소하면 빈 글자) */
async function shareOut(title: string, text: string, url?: string): Promise<string> {
  if (navigator.share) {
    try { await navigator.share({ title, text, ...(url ? { url } : {}) }); return ""; }
    catch (e) { if ((e as Error).name === "AbortError") return ""; }
  }
  try { await navigator.clipboard.writeText([text, url].filter(Boolean).join("\n")); return "공유할 내용을 복사했어요. 원하는 곳에 붙여 넣으세요"; }
  catch { return "공유하지 못했어요. 다시 시도해 주세요"; }
}
/** 휴대폰 종류별 설치 순서 */
const STEPS: Record<InstallEnv, string[]> = {
  app: [],
  kakao: ["아래 버튼을 눌러요. 안 열리면 카카오톡 메뉴나 공유 버튼에서 다른 브라우저를 골라요", "홈에 나오는 '설치'를 눌러요"],
  inapp: ["화면 구석의 메뉴에서 '다른 브라우저로 열기'를 눌러요", "홈에 나오는 '설치'를 눌러요"],
  ios: ["Safari에서 공유 버튼을 눌러요. 안 보이면 점 3개 버튼 안에 있어요", "'홈 화면에 추가'를 눌러요", "'추가'를 누르면 끝나요"],
  android: ["브라우저의 메뉴 버튼(점 3개 또는 줄 3개)을 눌러요", "'앱 설치' 또는 '홈 화면에 추가'를 눌러요"],
  pc: ["휴대폰으로 이 주소를 보내요", "휴대폰에서 열고 홈에 나오는 '설치'를 눌러요"],
};
function InstallSheet() {
  const { closeSheet, showToast } = useApp();
  const i = useInstall();
  const env = i?.env ?? "pc", inside = env === "kakao" || env === "inapp";
  const share = async () => {
    const msg = await shareOut("챙겼슈?", "온통대전 캐시백, 놓친 게 있는지 챙겼슈?에서 확인해 보세요", window.location.origin);
    if (msg) { closeSheet(); showToast(msg); }
  };
  const install = async () => { if (await promptInstall()) { closeSheet(); showToast("홈 화면에 챙겼슈?를 추가했어요"); } };
  return (
    <SheetShell title="앱 설치하고 공유하기" foot={<>
      <button className={`btn ${inside || i?.canPrompt ? "sec" : "pri"}`} onClick={share}><Icon n="share" s={18} />주소 공유</button>
      {i?.canPrompt && <button className="btn pri" onClick={install}>설치하기</button>}
      {inside && <button className="btn pri" onClick={() => { if (!openOutside()) share(); }}>브라우저로 열기</button>}
    </>}>
      <div className="inst-h"><AppIcon s={56} /><div className="f1"><b>{env === "app" ? "앱으로 열려 있어요" : "홈 화면에 챙겼슈? 추가"}</b>
        <small>{env === "app" ? "주소를 공유해서 다른 사람도 설치하게 해 보세요" : inside ? "이 앱 안에서는 설치할 수 없어요" : "앱 스토어 없이 바로 설치돼요"}</small></div></div>
      {!i?.canPrompt && STEPS[env].length > 0 && <ol className="inst">{STEPS[env].map((s) => <li key={s}>{s}</li>)}</ol>}
    </SheetShell>
  );
}
const Rule = ({ t, children }: { t: string; children: ReactNode }) => <div className="rule"><b>{t}</b><p>{children}</p></div>;

/** "a:결제id:가게id"면 그 결제 금액으로 예상 캐시백을 보여 줘요 */
function merById(S: AppState, id: string): Place | null {
  const p = LIVE.get(id);
  if (p) return p;
  const [, tid, mid] = String(id).split(":");
  const tx = S.tx.find((t) => t.id === tid), a = tx && LIVE.get(mid);
  return a && tx ? { ...a, id, why: a.live ? `${a.t} 업종 · ${distLabel(a)}` : `${tx.n}에서 ${dist(a.d)} 거리, ${a.t} 업종`, amt: tx.a } : null;
}
/** 가게 정보 시트 아래쪽의 저장 버튼 */
function SaveFoot({ id }: { id: string }) {
  const { on, toggle } = useSave(id);
  return <button className={`btn ${on ? "o svon" : "sec"}`} aria-pressed={on} onClick={toggle}><Icon n="bookmark" s={20} />{on ? "저장됨" : "저장"}</button>;
}

function SheetBody() {
  const app = useApp();
  const { S, set, sheet, closeSheet, openSheet, showToast, naver, ask, go } = app;
  const openTx = useOpenTx();
  if (!sheet) return null;
  const b = sheet.b ?? "";
  const t = stats(S.tx, 2026, S.an.m);
  const tog = (g: "ns", k: keyof AppState["ns"]) => set((d) => { d[g][k] = !d[g][k]; });
  const toTm = (patch: Partial<AppState["tm"]>) => { set((d) => { Object.assign(d.tm, { f: "all", cat: "", u: "", q: "" }, patch); }); go("/transactions"); };

  switch (sheet.k) {
    case "region":
      return <SheetShell title="지역 선택"><p className="t2 sm" style={{ marginBottom: 12 }}>가맹점 추천과 혜택 안내의 기준이 돼요.</p>
        <div className="opts" role="radiogroup">{GU.map((g) => <Radio key={g} on={S.region === g} l={`대전 ${g}`} onClick={() => { set((d) => { d.region = g; }); closeSheet(); showToast(`지역을 대전 ${g}로 바꿨어요`); }} />)}</div></SheetShell>;
    case "utype":
      return <SheetShell title="사용자 유형"><p className="t2 sm" style={{ marginBottom: 12 }}>유형에 따라 적용되는 캐시백이 달라질 수 있어요.</p>
        <div className="opts" role="radiogroup">{UT.map(([n, d]) => <Radio key={n} on={S.utype === n} l={`${n} · 캐시백 ${rateOn(ruleNow(), n)}%`} d={d || undefined} onClick={() => { set((x) => { x.utype = n; x.tx = applyCashback(x.tx, n); }); closeSheet(); showToast(`사용자 유형을 '${n}'(으)로 바꿨어요`); }} />)}</div></SheetShell>;
    case "missed":
      return <SheetShell title={`놓친 캐시백 ${won(t.missed)}`} foot={<button className="btn pri" onClick={() => toTm({ f: "card" })}>비교할 결제 보기</button>}>
        <p className="t2 sm" style={{ marginBottom: 6 }}>{S.an.m}월에 온통대전 가맹점에서 다른 카드로 낸 결제가 {t.candN}건({won(t.candSum)})이에요. 월 한도 {won(t.limit)} 안에서 온통대전으로 냈다면 받았을 예상 금액이고, 지급된 돈이 아니에요.</p>
        <div className="kv">{t.cats.filter((c) => c.miss).map((c) => <div key={c.k}><dt style={{ display: "flex", alignItems: "center", gap: 8 }}><Icon n={CAT[c.k].ic} s={18} />{CAT[c.k].n}</dt><dd className="num o">{won(c.miss)}</dd></div>)}
          <div><dt><b style={{ color: "#191F28" }}>합계</b></dt><dd className="num o" style={{ fontSize: 17 }}>{won(t.missed)}</dd></div>
          {(() => { const x = maxCashback(2026, S.an.m, S.utype); return x.won > 0 && <div><dt>한 달에 받을 수 있는 최대<br /><small className="t3">한도 {won(x.limit)} × {x.rate}%</small></dt><dd className="num">{won(x.won)}</dd></div>; })()}</div></SheetShell>;
    case "cat": {
      const t = stats(S.tx, 2026, S.an.m);
      const k = b as CatKey, c = t.cats.find((x) => x.k === k);
      if (!c) return <SheetShell title={CAT[k].n}><Empty ic="receipt" t="이 카테고리 결제가 없어요" d="다른 카테고리를 골라 보세요." /></SheetShell>;
      const L = t.tx.filter((x) => x.c === k).sort((a, z) => z.d - a.d || z.h.localeCompare(a.h));
      return <SheetShell title={<>{CAT[k].n} <span className="num">{won(c.v)}</span></>} foot={<button className="btn pri" onClick={() => toTm({ cat: k, ym: 202600 + S.an.m })}>결제 내역에서 보기</button>}>
        <div className="cmp2" style={{ marginBottom: 4 }}><div><small className="t2">결제</small><b className="num">{c.n}건</b><small className="t3">온통대전 {c.onN}건</small></div><div><small className="t2">놓친 예상 캐시백</small><b className="num o">{won(c.miss)}</b><span className="tag o">예상</span></div></div>
        {/* 결제 내역 화면과 똑같이: 누르면 혜택 비교(근처 가맹점) 화면, 이미 온통대전이면 캐시백 안내 */}
        <div style={{ margin: "0 -22px" }}>{L.map((x) => <TxRow key={x.id} x={x} onClick={() => openTx(x, true)} />)}</div></SheetShell>;
    }
    case "month":
      return <SheetShell title="기간 선택"><div className="opts" role="radiogroup">{[12, 11, 10, 9, 8, 7].map((m) => <Radio key={m} on={S.an.m === m} l={`2026년 ${m}월`} d={(() => { const n = S.tx.filter((x) => x.y === 2026 && x.m === m).length; return n ? `결제 ${n}건` : "결제 내역이 없어요"; })()} onClick={() => { set((d) => { d.an.m = m; }); closeSheet(); }} />)}</div></SheetShell>;
    case "merchant": {
      const m0 = merById(S, b);
      if (!m0) return <SheetShell title="가게 정보"><Empty ic="store" t="가게 정보를 찾을 수 없어요" d="추천 목록을 다시 불러온 뒤 눌러 주세요." /></SheetShell>;
      const m = m0, amt = m.amt || 20000, r = placeRate(m, S.utype), more = cashback(amt, r) - cashback(amt, placeRate({}, S.utype));
      const share = async () => {
        const msg = await shareOut(m.n, `${m.n} (${m.t})\n온통대전으로 내면 캐시백 ${r}%${m.good ? " · 착한가격업소" : ""}${m.addr ? `\n${m.addr}` : ""}`,
          m.lat != null && m.lng != null ? kakaoMarkerUrl(m.n, m.lat, m.lng) : kakaoSearchUrl(m.n, m.addr));
        if (msg) showToast(msg);
      };
      return <SheetShell title={m.n} foot={<>
        <SaveFoot id={m.id} />
        <button className="btn sec" onClick={share}><Icon n="share" s={20} />공유</button>
        <PlaceLink className="btn pri" name={m.n} addr={m.addr} lat={m.lat} lng={m.lng} dong={m.dong} onOpen={() => naver(m.n, false)}><Icon n="map" s={20} />지도 보기</PlaceLink></>}>
        <div className="md-top"><span className="ico ico-l"><Icon n={merIc(m)} s={24} /></span><div className="f1"><b>{kindLabel(m)} · {distLabel(m)}</b><small className="t3">{m.addr ?? `대전 ${S.region}`}</small></div></div>
        <MerchantLocation id={m.id} name={m.n} lat={m.lat} lng={m.lng} />
        <div className="md-rate"><div><small className="t2">캐시백</small><b className="num o">{r}%</b>{m.good ? <span className="tag o">착한가격업소</span> : <span className="tag">일반 가맹점</span>}</div>
          <div><small className="t2">{won(amt)} 결제 시</small><b className="num">{won(cashback(amt, r))}</b><span className="tag">예상</span></div></div>
        {more > 0 && <p className="gmore">일반 가맹점보다 <b className="num">{won(more)}</b> 더 받아요(예상)</p>}
        <dl className="kv"><div><dt>영업시간</dt><dd>{m.hrs}</dd></div><div><dt>결제 수단</dt><dd>온통대전 카드</dd></div></dl>
        <Note>공공데이터포털 &apos;대전광역시_온통대전 가맹점 정보&apos; 기준이에요. 영업시간은 가게에 확인해 주세요. 걸어서 걸리는 시간은 직선거리로 어림한 값이에요.</Note></SheetShell>;
    }
    case "saved": {
      const L = [...new Set(S.saved.map(placeKey))].map((id) => LIVE.get(id)).filter((m): m is Place => !!m);
      return <SheetShell title={<>저장한 가맹점 <span className="t3 num">{L.length}</span></>}>
        {L.length ? <div className="lst">{L.map((m) => <MerchantRow key={m.id} m={m} />)}</div>
          : <Empty ic="bookmark" t="저장한 가맹점이 없어요" d="가게 이름 옆의 저장 버튼을 누르면 여기에 모여요." btn="AI 비서에게 추천받기" onClick={() => ask("내 주변 캐시백 높은 가게 알려줘.")} />}</SheetShell>;
    }
    case "rules":
    {
      const R = ruleNow(), ut = S.utype, b0 = rateOn(R, ut), g0 = rateOn(R, ut, true), mx = cashback(R.monthlyLimit, g0);
      return <SheetShell title="혜택 규칙">
        <Rule t={`기본 캐시백 ${b0}%`}>온통대전 가맹점에서 온통대전으로 결제하면 결제 금액의 {b0}%를 돌려받아요({ut} 기준).</Rule>
        <Rule t={`착한가격업소 ${R.good}%`}>가격이 착한 가게로 지정된 곳이에요. 우대는 겹치지 않고 가장 높은 비율 하나만 적용돼요.</Rule>
        <Rule t={`복지대상자 ${R.base["복지대상자"]}%`}>온통대전에 추가 캐시백을 신청해야 받을 수 있어요.</Rule>
        <Rule t={`땡겨요 주문 ${R.delivery}%`}>대전 공공배달앱 땡겨요에서 온통대전으로 주문하면 적용돼요. 다른 배달앱은 온통대전으로 결제할 수 없어요.</Rule>
        <Rule t={`월 혜택 적용 한도 ${won(R.monthlyLimit)}`}>한 달 동안 캐시백이 붙는 결제 금액의 한도예요. 한도를 넘은 결제에는 캐시백이 붙지 않아요.</Rule>
        <Rule t="실제 캐시백과 예상 캐시백">실제 캐시백은 이미 받은 돈, 예상 캐시백은 &apos;그때 가맹점에서 온통대전으로 냈다면&apos; 받았을 돈이에요. 예상 금액은 지급되지 않아요.</Rule>
        <Rule t={`한 달에 최대 ${won(mx)}`}>한도를 모두 {g0}%로 썼을 때의 금액이에요.</Rule>
        <div className="calc">계산 방법: 20,000원 × {b0}% = <b>{won(cashback(20000, b0))}</b></div>
        <Note>{R.from.replaceAll("-", ".")}~{R.to.replaceAll("-", ".")} 규칙이에요. 예산에 따라 일찍 끝날 수 있으니 온통대전 앱에서 한 번 더 확인해 주세요.</Note></SheetShell>;
    }
    case "nset":
      return <SheetShell title="맞춤 알림 설정">
        <Tgl on={S.ns.missed} l="놓친 캐시백 알림" d="결제 뒤 더 받을 수 있었던 혜택을 알려 줘요" onClick={() => tog("ns", "missed")} />
        <Tgl on={S.ns.limit} l="한도 알림" d="혜택 적용 한도를 80% 넘게 쓰면 알려 줘요" onClick={() => tog("ns", "limit")} />
        <Tgl on={S.ns.rec} l="추천 가맹점 알림" d="자주 가는 곳 주변 가맹점을 알려 줘요" onClick={() => tog("ns", "rec")} />
        <Tgl on={S.ns.report} l="월간 리포트 알림" d="매달 1일에 지난달 리포트를 보내요" onClick={() => tog("ns", "report")} />
        <Tgl on={S.ns.night} l="밤 9시~아침 8시 알림 받기" onClick={() => tog("ns", "night")} /></SheetShell>;
    case "tmcat":
      return <SheetShell title="카테고리 선택"><div className="opts" role="radiogroup">
        <Radio on={!S.tm.cat} l="전체" onClick={() => { set((d) => { d.tm.cat = ""; }); closeSheet(); }} />
        {CO.map((k) => <Radio key={k} on={S.tm.cat === k} l={CAT[k].n} onClick={() => { set((d) => { d.tm.cat = k; }); closeSheet(); }} />)}</div></SheetShell>;
    case "txon": {
      const x = S.tx.find((z) => z.id === b)!, r = rateOn(ruleOn(ymdOf(x.y, x.m, x.d)), S.utype, x.good, !!x.app), got = x.cbr ?? 0;
      return <SheetShell title={got ? "이미 캐시백을 받은 결제예요" : "온통대전으로 낸 결제예요"} foot={<button className="btn pri" onClick={closeSheet}>확인</button>}>
        <div className="paid" style={{ marginTop: 4 }}><div className="paid-r"><span className="ico"><Icon n={CAT[x.c].ic} s={20} /></span><div className="f1"><b>{x.n}</b><small>{x.m}월 {x.d}일 {x.h} · 온통대전</small></div><b className="num">{won(x.a)}</b></div>
          <div className="paid-b"><span className="t2">받은 캐시백</span><b className="num g">{won(got)}</b>{got > 0 && <span className="tag g">{x.good ? "착한가격 " : x.app ? `${x.app} 주문 ` : ""}{r}%</span>}</div></div>
        <Note ic="checkc">{got ? "이 결제는 이미 혜택을 챙겼어요. 비교할 필요가 없어요." : "월 한도를 다 썼거나 캐시백이 없던 기간의 결제예요."}</Note></SheetShell>;
    }
    case "txna": {
      const x = S.tx.find((z) => z.id === b)!;
      return <SheetShell title="비교할 가맹점이 없어요" foot={<button className="btn pri" onClick={closeSheet}>확인</button>}>
        <div className="paid" style={{ marginTop: 4 }}><div className="paid-r"><span className="ico"><Icon n={(CAT[x.c] || CAT.none).ic} s={20} /></span><div className="f1"><b>{x.n}</b><small>{x.m}월 {x.d}일 {x.h} · 일반 결제</small></div><b className="num">{won(x.a)}</b></div></div>
        <Empty ic="store" t={x.x || "비교 대상 아님"} d="온라인·앱 결제이거나 근처에 같은 업종 가맹점이 없어 혜택 비교에서 뺐어요." /></SheetShell>;
    }
    case "why": {
      const L = t.tx.filter((x) => x.c === "cafe");
      return <SheetShell title="답변 근거">
        <p className="t2 sm" style={{ marginBottom: 6 }}>{S.an.m}월 결제 내역 중 &apos;카페&apos;로 분류된 {L.length}건을 썼어요.</p>
        <div style={{ margin: "0 -22px" }}>{L.map((x) => <TxRow key={x.id} x={x} />)}</div>
        <div className="calc"><span className="num">{L.map((x) => fmt(x.a)).join(" + ")} = {won(sum(L, (x) => x.a))}</span><br />놓친 예상 캐시백 <b>{won(sum(L, (x) => x.cbm ?? 0))}</b></div>
        <Note>가맹점에서 다른 카드로 낸 결제에 그날의 캐시백률을 적용했어요.</Note></SheetShell>;
    }
    case "history": {
      const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      return <SheetShell title="이전 대화">
        {S.past.length ? S.past.map((c) => {
          const a = new Date(c.start), b = new Date(c.end), same = hm(a) === hm(b);
          const day = `${a.getMonth() + 1}월 ${a.getDate()}일 (${wd(a.getFullYear(), a.getMonth() + 1, a.getDate())}) ${hm(a)}`;
          const on = !!S.conv && c.id === S.conv;
          return (
            <button key={c.id} className="trow" onClick={() => {
              set((d) => {
                d.chat = c.msgs.flatMap((m) => [{ r: "u" as const, t: m.q }, { r: "a" as const, k: "none" as const, q: m.q, ai: recallReply(c.id, m.q, m.a) ?? { answer: m.a, places: [], evidence: [] } }]);
                d.conv = c.legacy ? "" : c.id; // 예전 기록은 번호가 없어서 이어 물으면 새 채팅창으로 저장돼요
              });
              closeSheet();
            }}>
              <Icon n="chat" s={20} /><div className="f1"><b>{day}{on ? " · 지금 대화" : ""}</b><small>질문 {c.msgs.length}개{same ? "" : ` · ${hm(b)}까지`}</small></div><Icon n="right" s={16} w={2} /></button>);
        })
          : <Empty ic="chat" t="지난 대화가 없어요" d="AI 비서에게 물어보면 여기에 7일 동안 남아요." />}
        <Note ic="clock">대화는 채팅창별로 묶여 7일 동안 보관되고, 그 뒤에는 자동으로 지워져요.</Note></SheetShell>;
    }
    case "link":
      return <SheetShell title="연동">
        <p className="t2 sm" style={{ marginBottom: 10 }}>카드·계좌 연결은 기관마다 따로 동의를 받아요. 연결된 결제 내역을 불러와요.</p>
        {([["on", "온통대전", "card"], ["card", "카드사", "card"], ["bank", "은행", "bank"]] as const).map(([k, n, i]) =>
          <div key={k} className="trow"><Icon n={i} s={22} /><div className="f1"><b>{n}</b><small>{S.links[k] ? "연결됨" : "연결 안 됨"}</small></div>
            <button className={`btn sm ${S.links[k] ? "sec" : "o"}`} onClick={() => { const v = !S.links[k]; set((d) => { d.links[k] = v; }); showToast(v ? "연결했어요" : k === "on" ? "연결을 해제했어요." : "연결을 해제했어요"); }}>{S.links[k] ? "해제" : "연결"}</button></div>)}
        <Note ic="shield">카드번호·계좌번호·인증서 비밀번호는 챙겼슈?가 받거나 저장하지 않아요. 연결을 해제하면 그 기관에서 불러온 내역이 지워져요.</Note></SheetShell>;
    case "security":
      return <SheetShell title="개인정보 및 보안">
        <Rule t="결제 내역">내 결제 내역은 나만 볼 수 있어요.</Rule>
        <Rule t="내 위치">가까운 가맹점과 가는 길을 찾을 때만 쓰고 저장하지 않아요. 길을 찾을 때는 출발·도착 위치를 TMAP에 보내요.</Rule>
        <Rule t="AI 비서 대화">답을 만들 때 질문과 결제 요약이 AI 서버로 전달돼요. 대화는 작성 시점부터 7일이 지나면 자동으로 지워져요.</Rule>
        {process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID && <Rule t="앱 사용 기록">어떤 화면을 보고 어디를 누르는지 Microsoft Clarity로 모아서 앱을 고치는 데 써요. AI 비서와 나눈 대화 글은 가리고 모아요.</Rule>}</SheetShell>;
    case "guide":
      return <SheetShell title="서비스 이용 안내">
        <Rule t="챙겼슈?는 무료예요">공공·지역화폐 사업 예산으로 운영하는 것으로 가정했어요.</Rule>
        
        <Rule t="예상 캐시백은 지급되지 않아요">&apos;더 받을 수 있었던 금액&apos;을 보여 줄 뿐, 실제로 돌려받는 돈이 아니에요.</Rule>
        <Rule t="내 데이터는 나만 봐요">다른 사용자의 결제 내역은 볼 수 없어요. 동의와 철회 기록은 남겨 둬요.</Rule>
        <Rule t="AI 비서 대화 7일 보관">작성 시점부터 7일이 지나면 자동으로 지워져요.</Rule></SheetShell>;
    case "cs":
      return <SheetShell title="고객센터"><Rule t="자주 묻는 질문">캐시백 지급 시기, 한도, 가맹점 찾기</Rule><Rule t="1:1 문의">준비 중이에요.</Rule></SheetShell>;
    case "profile":
      return <SheetShell title="내 정보">
        <dl className="kv"><div><dt>이름</dt><dd>한결 님</dd></div>
          <div><dt>지역</dt><dd><button onClick={() => openSheet("region")}>대전 {S.region}<Icon n="right" s={16} w={2} /></button></dd></div>
          <div><dt>사용자 유형</dt><dd><button onClick={() => openSheet("utype")}>{S.utype}<Icon n="right" s={16} w={2} /></button></dd></div></dl></SheetShell>;
    case "install":
      return <InstallSheet />;
    case "share":
      return <SheetShell title="리포트 공유">
        <button className="trow" onClick={async () => {
          const msg = await shareOut("월간 소비 리포트", `2026년 ${S.an.m}월 소비 리포트\n총 지출 ${won(t.total)} · 온통대전 사용 ${p1(t.on, t.total)}%\n받은 캐시백 ${won(t.got)}${t.missed ? ` · 놓친 예상 캐시백 ${won(t.missed)}` : ""}`);
          closeSheet(); if (msg) showToast(msg);
        }}><Icon n="share" s={22} /><div className="f1"><b>요약 글로 공유</b><small>총 지출과 캐시백만 담기고, 가게 이름은 빠져요</small></div></button></SheetShell>;
  }
}

/** 시트와 토스트를 화면 위에 띄우는 곳(앱 틀 안에 한 번만 둬요) */
export function Overlays() {
  const { sheet, closeSheet, toast } = useApp();
  const [shown, setShown] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setShown(!!sheet)); return () => cancelAnimationFrame(r); }, [sheet]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") closeSheet(); };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [closeSheet]);
  return (
    <>
      <div id="ov" className={sheet && shown ? "show" : ""}>
        {sheet && <><div className="scrim" onClick={closeSheet} /><div className="sheet" role="dialog" aria-modal="true"><SheetBody /></div></>}
      </div>
      <div id="tst" role="status" aria-live="polite" className={`${toast ? "show" : ""}${toast?.naver ? " nv" : ""}`}>
        {toast?.naver ? <><span className="nvm"><MapMark /></span><span>카카오맵에 연결해요 · {toast.naver.name} {toast.naver.route ? "길찾기" : "위치"}<small>카카오맵이 열려요</small></span></> : toast?.msg}
      </div>
    </>
  );
}

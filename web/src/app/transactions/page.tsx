"use client";

/** 결제 내역: 내역 관리(거르기·업종 칩·검색) / 파일 업로드(CSV·엑셀, 규칙 분류) */
import { useEffect, useRef } from "react";
import { CAT, SAMPLE_CSV, UPN } from "@/data/mockup";
import { altsFor, decode, parseCSV, stats, tmFilter, toItems, txMonths, upCount, wd, won } from "@/lib/cashback";
import { freshUp, registerRows, useApp, type AppState } from "@/lib/appState";
import { Empty, Note, Screen, TabBar, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";
import { TxRow, UpChips, useOpenTx } from "@/components/parts";

function List({ S }: { S: AppState }) {
  const { set } = useApp();
  const openTx = useOpenTx();
  const m = S.tm, ym = m.ym ?? 202612, Y = Math.floor(ym / 100), M = ym % 100, mons = txMonths(S.tx);
  const t = stats(S.tx, Y, M), a = tmFilter(S.tx, m);
  const g: { d: number; it: typeof a }[] = [];
  a.forEach((x) => { let k = g.find((v) => v.d === x.d); if (!k) g.push((k = { d: x.d, it: [] })); k.it.push(x); });
  return (
    <>
      {m.search && <div className="srch" style={{ paddingTop: 12 }}><label className="inp"><Icon n="search" s={20} />
        <input autoFocus type="text" placeholder="가게 이름으로 찾기" value={m.q} autoComplete="off" aria-label="가게 이름으로 찾기" onChange={(e) => { const v = e.target.value; set((d) => { d.tm.q = v; }); }} /></label></div>}
      <section className="tsum">
        <div className="rowb"><b style={{ fontSize: 15 }}>{Y}년 {M}월</b><span className="tag">예시 데이터</span></div>
        {mons.length > 1 && <div className="chips mons" role="tablist" aria-label="달 고르기">{mons.map((k) => <button key={k} role="tab" aria-selected={k === ym} className={`chip${k === ym ? " on" : ""}`} onClick={() => set((d) => { d.tm.ym = k; d.tm.u = ""; })}>{k % 100}월<em className="num">{S.tx.filter((x) => x.y * 100 + x.m === k).length}</em></button>)}</div>}
        <small>{M}월 총 결제 금액</small><div className="amt-l num">{won(t.total)}</div>
        <div className="t3 sm num">온통대전 {won(t.on)} · 일반 결제 {won(t.total - t.on)}</div>
      </section>
      <div className="chips">
        {([["all", "전체"], ["on", "온통대전"], ["card", "일반 결제"]] as const).map(([k, l]) => <button key={k} className={`chip${m.f === k ? " on" : ""}`} onClick={() => set((d) => { d.tm.f = k; })}>{l}</button>)}
        {m.cat && <button className="chip on" aria-label={`${CAT[m.cat].n} 분류 지우기`} onClick={() => set((d) => { d.tm.cat = ""; })}>{CAT[m.cat].n}<Icon n="x" s={14} w={2} /></button>}
      </div>
      <div className="uph">업종별로 보기</div>
      <UpChips cur={m.u} cnt={upCount(S.tx, m)} onPick={(k) => set((d) => { d.tm.u = k; d.tm.cat = ""; })} />
      <div className="tmres">
        <div className="tmh"><span className="t3 sm">{m.u ? UPN[m.u] + " " : ""}{a.length}건</span></div>
        {a.length ? g.map((k) => <div key={k.d}><div className="dh">{M}월 {k.d}일 {wd(Y, M, k.d)}요일</div>{k.it.map((x) => <TxRow key={x.id} x={x} onClick={() => openTx(x, altsFor(x).length > 0)} />)}</div>)
          : m.q ? <Empty ic="search" t="검색 결과가 없어요" d={`'${m.q}'와 맞는 결제가 없어요.`} btn="검색어 지우기" onClick={() => set((d) => { d.tm.q = ""; })} />
            : m.u ? <Empty ic="receipt" t={`${UPN[m.u]} 결제가 없어요`} d={`${M}월 결제 중 이 업종은 없어요. 다른 업종을 골라 보세요.`} btn="전체 업종 보기" onClick={() => set((d) => { d.tm.u = ""; })} />
              : <Empty ic="receipt" t="결제 내역이 없어요" d="다른 조건을 골라 보거나 파일을 올려 주세요." btn="전체 보기" onClick={() => set((d) => { d.tm.f = "all"; })} />}
      </div>
      <p className="foot">{S.demo === "supabase" ? "결제는 시연용 더미 데이터이고, 업종은 온통대전 가맹점 데이터 기준이에요." : "업종은 가게 이름의 낱말 규칙으로 자동 분류했어요(AI 분석 아님). 가게와 업종은 시연용이에요."}</p>
    </>
  );
}

declare global { interface Window { XLSX?: { read: (b: ArrayBuffer, o: object) => { Sheets: Record<string, unknown>; SheetNames: string[] }; utils: { sheet_to_json: (ws: unknown, o: object) => unknown[][] } } } }
function loadScript(src: string) {
  return new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error("load")); document.head.appendChild(s); setTimeout(() => rej(new Error("timeout")), 15000); });
}

function Upload({ S }: { S: AppState }) {
  const { set, openSheet, go } = useApp();
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);
  const u = S.up, si = { idle: 0, error: 0, parsing: 1, review: 2, done: 3 }[u.stage];

  const runParse = (name: string, rows: unknown[][]) => {
    let items;
    try { items = toItems(rows, S.tx); } catch (e) { set((d) => { d.up = { ...d.up, stage: "error", file: name, err: (e as Error).message }; }); return; }
    set((d) => { d.up = { ...d.up, stage: "parsing", file: name, rows: items, prog: 0 }; });
    let k = 0;
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      k++;
      set((d) => { d.up.prog = Math.min(1, k / 8); if (k >= 8) d.up.stage = "review"; });
      if (k >= 8) clearInterval(timer.current);
    }, 110);
  };
  const readFile = async (file?: File) => {
    if (!file) return;
    const nm = file.name || "파일";
    try {
      const buf = await file.arrayBuffer();
      if (/\.xlsx?$/i.test(nm)) {
        try { if (!window.XLSX) await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"); }
        catch { throw new Error("엑셀을 읽는 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나 CSV로 저장해 다시 올려 주세요."); }
        const wb = window.XLSX!.read(buf, { type: "array" });
        runParse(nm, window.XLSX!.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" }));
      } else if (/\.csv$/i.test(nm) || /text/.test(file.type)) runParse(nm, parseCSV(decode(buf)));
      else throw new Error("CSV(.csv) 또는 엑셀(.xlsx, .xls) 파일만 올릴 수 있어요.");
    } catch (e) { set((d) => { d.up = { ...d.up, stage: "error", file: nm, err: (e as Error).message || "알 수 없는 오류가 났어요." }; }); }
  };
  const sample = () => runParse("11월_결제내역_예시.csv", parseCSV(SAMPLE_CSV));
  const restart = () => set((d) => { d.up = freshUp(); });

  let body: React.ReactNode;
  if (u.stage === "idle")
    body = <>
      <div className="drop" onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("over"); }} onDragLeave={(e) => e.currentTarget.classList.remove("over")}
        onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove("over"); readFile(e.dataTransfer.files[0]); }}>
        <span className="dr-i"><Icon n="upload" s={26} /></span><b>CSV 또는 엑셀 파일을 올려 주세요</b><small className="t3">카드사·은행 앱에서 내려받은 결제 내역 파일</small>
        <label className="btn pri sm" htmlFor="tm-file" tabIndex={0}>파일 선택</label>
        <input id="tm-file" type="file" accept=".csv,.xlsx,.xls,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button className="lnk sm" onClick={sample}>예시 파일로 해 보기</button>
      </div>
      <div className="spec"><b>지원 파일 형식</b><ul><li><span>.csv</span>쉼표로 나눈 파일 (UTF-8·EUC-KR)</li><li><span>.xlsx · .xls</span>첫 번째 시트를 읽어요</li><li><span>꼭 필요한 열</span>결제일, 가맹점명, 금액</li><li><span>있으면 쓰는 열</span>결제수단, 업종</li></ul></div>
      <Note ic="shield">파일은 이 기기 안에서만 읽고 서버로 보내지 않아요. 분류는 가게 이름 낱말 규칙으로 하며 AI 분석이 아니에요.</Note>
    </>;
  else if (u.stage === "parsing")
    body = <>
      <div className="upst"><span className="big" style={{ background: "#FFF2E8", color: "#E85D00" }}><Icon n="file" s={30} /></span><b>규칙으로 분류하고 있어요</b><p>{u.file} · {Math.round(u.prog * u.rows.length)}/{u.rows.length}건</p></div>
      <div className="bar lg" style={{ marginTop: 12 }}><i style={{ width: `${(u.prog * 100).toFixed(0)}%` }} /></div>
    </>;
  else if (u.stage === "review") {
    const d = u.rows.filter((r) => r.dup).length, n = u.rows.filter((r) => r.c === "none" && !r.dup).length, ok = u.rows.length - d;
    body = <>
      <div className="rowb" style={{ marginBottom: 8 }}><b style={{ fontSize: 17 }}>분류 결과를 확인해 주세요</b></div>
      <p className="t3 sm" style={{ marginBottom: 12 }}>{u.file} · 카테고리를 눌러 바꿀 수 있어요.</p>
      <div className="upsum"><span className="tag">읽은 내역 {u.rows.length}건</span><span className="tag g">분류 {u.rows.length - d - n}건</span>{n > 0 && <span className="tag o">미분류 {n}건</span>}{d > 0 && <span className="tag">중복 {d}건</span>}</div>
      {u.rows.slice(0, 200).map((r, i) => (
        <div key={i} className={`urow${r.dup ? " dup" : ""}`}>
          <span className="ico"><Icon n={(CAT[r.c] || CAT.none).ic} s={18} /></span>
          <div className="f1"><b>{r.n}</b><small className="num">{r.y}.{String(r.m).padStart(2, "0")}.{String(r.d).padStart(2, "0")} · {won(r.a)}{r.p === "on" ? " · 온통대전" : ""}{r.dup ? " · 이미 등록됨" : ""}</small></div>
          {r.dup ? <span className="tag">중복</span> : <button className={`upc${r.c === "none" ? " none" : ""}`} onClick={() => openSheet("upcat", String(i))}>{(CAT[r.c] || CAT.none).n}<Icon n="down" s={14} w={2} /></button>}
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
        <button className="btn sec" onClick={restart}>다시 올리기</button>
        <button className="btn pri" disabled={!ok} onClick={() => (d ? openSheet("dup") : set((x) => registerRows(x, false)))}>{ok}건 등록하기</button>
      </div>
    </>;
  } else if (u.stage === "done")
    body = <>
      <div className="upst"><span className="big ok"><Icon n="check" s={32} w={2.6} /></span><b>등록이 끝났어요</b><p>{u.added}건을 등록했어요{u.dup ? ` · 중복 ${u.dup}건은 뺐어요` : ""}</p><p className="t3 sm" style={{ marginTop: 4 }}>{u.months}</p></div>
      <div style={{ display: "flex", gap: 8, marginTop: 22 }}><button className="btn sec" onClick={restart}>다른 파일 올리기</button><button className="btn pri" onClick={() => { set((x) => { x.tm.tab = "list"; }); go("/transactions"); }}>결제 내역 보기</button></div>
    </>;
  else
    body = <>
      <div className="upst"><span className="big er"><Icon n="alert" s={32} /></span><b>파일을 읽지 못했어요</b><p>{u.err}</p></div>
      <div style={{ display: "flex", gap: 8, marginTop: 22 }}><button className="btn sec" onClick={sample}>예시 파일로 해 보기</button><button className="btn pri" onClick={restart}><Icon n="refresh" s={18} w={2} />다시 시도</button></div>
    </>;

  return (
    <section className="sec" style={{ paddingTop: 20 }}>
      <ol className="steps">{["파일 선택", "자동 분류", "확인·수정", "등록 완료"].map((l, i) => {
        const dn = i < si || u.stage === "done";
        return <li key={l} className={dn ? "dn" : i === si ? "on" : ""}><i>{dn ? <Icon n="check" s={12} w={3} /> : i + 1}</i><span>{l}</span></li>;
      })}</ol>
      {body}
    </section>
  );
}

export default function TransactionsPage() {
  const { S, set } = useApp();
  const m = S.tm;
  return (
    <Screen label="결제 내역">
      <TopBar title="결제 내역" right={<button className="ib" aria-label={m.search ? "검색 닫기" : "검색"} onClick={() => set((d) => { d.tm.search = !d.tm.search; if (!d.tm.search) d.tm.q = ""; d.tm.tab = "list"; })}><Icon n={m.search ? "x" : "search"} /></button>} />
      <div className="tabs" role="tablist">{([["list", "내역 관리"], ["up", "파일 업로드"]] as const).map(([k, l]) =>
        <button key={k} role="tab" aria-selected={m.tab === k} className={m.tab === k ? "on" : ""} onClick={() => set((d) => { d.tm.tab = k; if (k === "up" && d.up.stage === "done") d.up.stage = "idle"; })}>{l}</button>)}</div>
      <div className="bd">{m.tab === "list" ? <List S={S} /> : <Upload S={S} />}</div>
      <TabBar active="/transactions" />
    </Screen>
  );
}

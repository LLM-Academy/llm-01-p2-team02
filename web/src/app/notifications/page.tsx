"use client";

/** 맞춤 알림 */
import { NK, NT, type Notice } from "@/data/mockup";
import { useApp, type AppState } from "@/lib/appState";
import { Empty, Screen, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";

export default function NotificationsPage() {
  const { S, set, go, ask, openSheet, showToast } = useApp();
  const f = S.nt.f, L = NT.filter((n) => f === "all" || n.k === f);
  const open = (n: Notice) => {
    set((d) => { d.nt.read[n.id] = true; if (n.id === "n1") d.cmp = { sel: "" }; });
    if (n.id === "n3") return ask("최근 간 카페 주변 가맹점 추천해 줘");
    go(n.go);
  };
  const Row = ({ n }: { n: Notice }) => {
    const un = !S.nt.read[n.id];
    return (
      <button className={`nt${un ? " un" : ""}`} onClick={() => open(n)}>
        <span className="nic"><Icon n={n.ic} s={20} /></span>
        <div className="f1"><div className="nt-h"><b>{n.t}</b>{un && <i className="ud" aria-label="읽지 않음" />}</div><p>{n.b}</p><small>{NK[n.k]} · {n.time}</small></div>
      </button>
    );
  };
  const td = L.filter((n) => n.today), old = L.filter((n) => !n.today);
  return (
    <Screen label="알림">
      <TopBar title="알림" back right={<span className="rt">
        <button className="lnk sm" style={{ padding: "0 6px" }} onClick={() => { set((d) => { NT.forEach((n) => { d.nt.read[n.id] = true; }); }); showToast("모든 알림을 읽었어요"); }}>모두 읽음</button>
        <button className="ib" onClick={() => openSheet("nset")} aria-label="알림 설정"><Icon n="gear" /></button>
      </span>} />
      <div className="chips">{([["all", "전체"], ["benefit", "혜택"], ["limit", "한도"], ["rec", "추천"], ["report", "리포트"]] as [AppState["nt"]["f"], string][]).map(([k, l]) =>
        <button key={k} className={`chip${f === k ? " on" : ""}`} onClick={() => set((d) => { d.nt.f = k; })}>{l}</button>)}</div>
      <div className="bd">
        {L.length ? <>
          {td.length > 0 && <><div className="nth">오늘</div>{td.map((n) => <Row key={n.id} n={n} />)}</>}
          {old.length > 0 && <><div className="nth">이전 알림</div>{old.map((n) => <Row key={n.id} n={n} />)}</>}
          <p className="foot">알림은 내 소비 내역과 시연용 정책 데이터로 만들어요.</p>
        </> : <Empty ic="bell" t={`${f === "all" ? "" : NK[f]} 알림이 없어요`} d={f === "limit" ? "혜택 적용 한도를 80% 넘게 쓰면 알려 드릴게요." : "새 소식이 생기면 알려 드릴게요."} btn="알림 설정" onClick={() => openSheet("nset")} />}
      </div>
    </Screen>
  );
}

"use client";

/** 마이페이지. 이름은 가명("한결 님")만 써요. */
import { stats, won } from "@/lib/cashback";
import { useApp, type SheetKey } from "@/lib/appState";
import { Screen, TabBar, TopBar } from "@/components/AppFrame";
import { Icon } from "@/components/Icon";

/** 마이페이지 목록 한 줄 */
function Row({ i, l, v, onClick }: { i: string; l: string; v?: string; onClick: () => void }) {
  return <button className="mlr" onClick={onClick}><Icon n={i} s={22} /><span>{l}</span>{v && <em>{v}</em>}<Icon n="right" s={18} w={2} /></button>;
}

export default function MyPage() {
  const { S, set, openSheet, go } = useApp();
  const t = stats(S.tx), ln = Object.values(S.links).filter(Boolean).length;
  const sh = (k: SheetKey) => () => openSheet(k);
  return (
    <Screen label="마이페이지">
      <TopBar title="마이페이지" right={<button className="ib" onClick={sh("security")} aria-label="설정"><Icon n="gear" /></button>} />
      <div className="bd">
        <section className="prof">
          <div className="pf-a"><Icon n="user" s={30} w={1.6} /></div>
          <div className="f1"><b>한결 님</b><div className="pf-t"><span className="tag">{S.utype}</span><span className="tag">대전 {S.region}</span></div></div>
          <button className="btn sm" style={{ background: "#fff", color: "#333D4B" }} onClick={sh("profile")}>내 정보 수정</button>
        </section>
        <div className="pf-s">
          <button onClick={sh("saved")}><small>저장한 가맹점</small><b className="num">{S.saved.length}곳</b></button>
          <button onClick={sh("link")}><small>연동</small><b className="num">{ln}곳</b></button>
          <button onClick={() => go("/benefit")}><small>이번 달 캐시백</small><b className="num">{won(t.got)}</b></button>
        </div>
        <div className="gap" />
        <section className="ml"><h4>내 정보 및 개인화</h4>
          <Row i="user" l="내 정보 관리" onClick={sh("profile")} />
          <Row i="pin" l="지역 설정" v={"대전 " + S.region} onClick={sh("region")} />
          <Row i="tag" l="사용자 유형 설정" v={S.utype} onClick={sh("utype")} />
          <Row i="bookmark" l="저장한 가맹점" v={S.saved.length + "곳"} onClick={sh("saved")} />
        </section>
        <div className="gap" />
        <section className="ml"><h4>데이터 및 서비스 관리</h4>
          <Row i="link" l="연동" v={ln + "곳 · 예시 데이터"} onClick={sh("link")} />
          <Row i="file" l="등록된 결제 데이터 관리" onClick={() => { set((d) => { d.tm.tab = "up"; }); go("/transactions"); }} />
          <Row i="bell" l="알림 설정" onClick={sh("nset")} />
          <Row i="shield" l="개인정보 및 보안" onClick={sh("security")} />
          <Row i="help" l="서비스 이용 안내" onClick={sh("guide")} />
          <Row i="headset" l="고객센터" onClick={sh("cs")} />
        </section>
        <div className="mfoot"><span>앱 버전 v1.0.0</span></div>
      </div>
      <TabBar active="/me" />
    </Screen>
  );
}

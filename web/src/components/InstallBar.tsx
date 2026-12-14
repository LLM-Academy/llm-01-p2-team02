"use client";

/** 홈 맨 위의 한 줄 설치 안내. 휴대폰 브라우저로 열었을 때만 보이고, 닫으면 이 기기에서는 다시 안 나와요 */
import { useApp } from "@/lib/appState";
import { hideInstall, useInstall } from "@/lib/install";
import { AppIcon, Icon } from "@/components/Icon";

export function InstallBar() {
  const { openSheet } = useApp();
  const i = useInstall();
  if (!i || i.hidden || i.env === "app" || i.env === "pc") return null;
  return (
    <div className="insb">
      <AppIcon s={36} />
      <div className="f1"><b>앱으로 설치하기</b><small>홈 화면에서 바로 열 수 있어요</small></div>
      <button className="btn sm pri" onClick={() => openSheet("install")}>설치</button>
      <button className="ib" onClick={hideInstall} aria-label="설치 안내 닫기"><Icon n="x" s={18} /></button>
    </div>
  );
}

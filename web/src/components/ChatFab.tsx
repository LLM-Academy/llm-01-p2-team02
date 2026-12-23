"use client";

/**
 * AI 비서로 가는 둥근 버튼. AI 비서 화면만 빼고 어디서나 보여요(layout.tsx에서 한 번만 띄워요).
 * 끌면 원하는 자리로 옮겨지고, 옮긴 자리는 이 기기(브라우저)에 남아요.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Icon } from "@/components/Icon";

const POS_KEY = "chaenggyeosyu-fab-v1";
/** 이만큼(px) 넘게 움직여야 끌기로 봐요. 그보다 작으면 그냥 누른 거예요 */
const SLOP = 6;
/** 움직일 수 있는 칸(.fabz) 안의 자리. 0은 왼쪽·위 끝, 1은 오른쪽·아래 끝이라 화면 크기가 달라도 맞아요 */
type Pos = { x: number; y: number };
const in01 = (v: number) => Math.min(1, Math.max(0, v));

export function ChatFab() {
  const path = usePathname();
  const [pos, setPos] = useState<Pos>({ x: 1, y: 1 });
  const [drag, setDrag] = useState(false);
  /** 누른 곳: 화면 위치(sx, sy)와 버튼 안 위치(dx, dy) */
  const from = useRef<{ sx: number; sy: number; dx: number; dy: number } | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(POS_KEY) || "null") as Pos | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) setPos({ x: in01(p.x), y: in01(p.y) });
    } catch { /* 못 읽으면 처음 자리(오른쪽 아래)에 둬요 */ }
  }, []);

  if (path === "/assistant") return null;

  const where = (e: PointerEvent<HTMLAnchorElement>, f: { dx: number; dy: number }): Pos => {
    const b = e.currentTarget, z = b.parentElement!.getBoundingClientRect();
    return { x: in01((e.clientX - f.dx - z.left) / (z.width - b.offsetWidth)), y: in01((e.clientY - f.dy - z.top) / (z.height - b.offsetHeight)) };
  };
  const down = (e: PointerEvent<HTMLAnchorElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    from.current = { sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top };
    moved.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLAnchorElement>) => {
    const f = from.current;
    if (!f || (!moved.current && Math.hypot(e.clientX - f.sx, e.clientY - f.sy) < SLOP)) return;
    moved.current = true;
    setDrag(true);
    setPos(where(e, f));
  };
  const up = (e: PointerEvent<HTMLAnchorElement>) => {
    const f = from.current;
    from.current = null;
    setDrag(false);
    if (!f || !moved.current || e.type === "pointercancel") return;
    try { localStorage.setItem(POS_KEY, JSON.stringify(where(e, f))); } catch { /* 못 남겨도 지금 자리는 그대로예요 */ }
  };

  return (
    <div className="fabz">
      <Link
        className={`fab${drag ? " drag" : ""}`} href="/assistant" aria-label="AI 비서에게 물어보기" draggable={false}
        style={{ left: `calc((100% - 58px) * ${pos.x})`, top: `calc((100% - 58px) * ${pos.y})` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
        // 끌고 손을 뗀 것은 누른 게 아니라서 화면을 안 옮겨요. 키보드로 누르면(detail 0) 그대로 옮겨요
        onClick={(e) => { if (moved.current && e.detail) e.preventDefault(); }}
      ><Icon n="chat" s={28} w={2} /></Link>
    </div>
  );
}

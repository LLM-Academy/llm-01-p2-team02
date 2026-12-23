"use client";

/**
 * 카카오 지도(JavaScript 키: NEXT_PUBLIC_KAKAO_MAP_KEY).
 * 결제한 가게(회색 핀)와 추천 가맹점(번호 핀)을 한 지도에 보여 줘요. 고른 가게는 주황색.
 * - 확대: 두 손가락, 두 번 누르기, +/- 버튼. 아래 버튼을 누르면 그곳을 크게 보여 줘요.
 * - 지도는 가게 목록이 바뀔 때만 다시 맞춰요. 내 위치는 점만 옮겨서 확대한 상태가 풀리지 않아요.
 * - fitKey를 주면 그 값이 같은 동안은 목록이 바뀌어도(내 위치가 움직여 다시 찾았을 때) 손댄 화면을 그대로 둬요.
 * - path를 주면 길 따라 경로 선(도보·차량)을 그리고, 경로까지 다 보이게 맞춰요.
 * - 키가 없거나 지도를 못 불러오면 아무것도 그리지 않아요(지도 보기 버튼은 그대로).
 * 확대 방식은 백엔드 브랜치(frontend/nextjs)의 kakao-map.tsx 를 옮겼어요.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";

const KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;
export const hasKakaoMap = !!KEY;

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global { interface Window { kakao?: any } }
let loader: Promise<any> | null = null;
function loadKakao(): Promise<any> {
  if (typeof window === "undefined" || !KEY) return Promise.reject(new Error("no key"));
  if (window.kakao?.maps?.LatLng) return Promise.resolve(window.kakao);
  if (!loader) loader = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KEY}&autoload=false`;
    s.onload = () => window.kakao.maps.load(() => res(window.kakao));
    s.onerror = () => { loader = null; rej(new Error("load")); };
    document.head.appendChild(s);
  });
  return loader;
}

/** start: 코스의 출발점(AI 비서 코스 지도) */
export interface Pin { id: string; lat: number; lng: number; label: string; kind: "paid" | "alt" | "me" | "start"; /** 번호. 같은 자리의 가게를 묶으면 "1·2"처럼 써요 */ no?: number | string }

/** 한 곳을 크게 볼 때의 지도 단계(1~14, 작을수록 가까워요) */
const CLOSE = 2;

function pinEl(p: Pin): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `kpin ${p.kind}`;
  el.textContent = p.kind === "paid" ? "결제한 곳" : p.kind === "me" ? "내 위치" : p.kind === "start" ? "출발" : String(p.no ?? p.label);
  el.title = p.label;
  el.setAttribute("aria-label", p.kind === "paid" ? `결제한 가게 ${p.label}` : p.kind === "me" ? "내 위치" : p.kind === "start" ? `출발 ${p.label}` : p.no != null ? `${p.no}번 ${p.label}` : p.label);
  return el;
}

export function KakaoMap({ pins, selId, onPick, height = 240, fitKey, path, color = "#1b6ef3", action }: {
  pins: Pin[]; selId?: string; onPick?: (id: string) => void; height?: number; fitKey?: string;
  /** 길 따라 그릴 경로(내 위치 → 가게). 없으면 선을 지워요 */ path?: { lat: number; lng: number }[] | null; color?: string;
  /** 지도 아래 줄에 '모두 보기'와 나란히 놓을 버튼(코스 길찾기). 주면 '가게'·'내 위치' 버튼은 숨겨요 */ action?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const node = useRef<HTMLDivElement | null>(null);
  const shopOv = useRef(new Map<string, { el: HTMLButtonElement; ov: any; pos: any; kind: Pin["kind"] }>());
  const meOv = useRef<any>(null);
  const line = useRef<any>(null);
  /** 손으로 지도를 움직였으면 true. 그 뒤로는 저절로 다시 맞추지 않아요 */
  const touched = useRef(false);
  const [drawn, setDrawn] = useState(0);
  const [err, setErr] = useState(false);

  const me = pins.find((p) => p.kind === "me"), shops = pins.filter((p) => p.kind !== "me");
  const main = shops.find((p) => p.kind === "paid") ?? shops.find((p) => p.id === selId) ?? shops[0];
  const sig = shops.map((p) => `${p.id}:${p.lat}:${p.lng}`).join("|");
  const now = useRef({ pins, onPick, path });
  useEffect(() => { now.current = { pins, onPick, path }; });
  /** 마지막으로 그린 상태. 화면을 새로 맞출지, 고른 가게로 옮길지 가릴 때 써요 */
  const last = useRef({ fit: "", sig: "", drawn: 0 });
  const fit = fitKey ?? sig;

  /** 가게와 내 위치가 모두 보이게 맞춰요 */
  const fitAll = () => {
    const k = window.kakao, m = map.current, L = now.current.pins;
    if (!k || !m || !L.length) return;
    if (L.length === 1) { m.setCenter(new k.maps.LatLng(L[0].lat, L[0].lng)); return; }
    const b = new k.maps.LatLngBounds();
    L.forEach((p) => b.extend(new k.maps.LatLng(p.lat, p.lng)));
    (now.current.path ?? []).forEach((p) => b.extend(new k.maps.LatLng(p.lat, p.lng))); // 길이 돌아가면 그 길까지 보이게
    m.setBounds(b, 40, 30, 30, 30);
  };
  const focus = (p?: Pin) => {
    const k = window.kakao, m = map.current;
    if (!k || !m || !p) return;
    touched.current = true;
    m.setLevel(CLOSE);
    m.panTo(new k.maps.LatLng(p.lat, p.lng));
  };
  const zoom = (by: number) => {
    const m = map.current;
    if (!m) return;
    touched.current = true;
    m.setLevel(m.getLevel() + by, { animate: true });
  };

  // 1) 가게 핀: 가게 목록이 바뀔 때만 다시 그리고 화면을 맞춰요
  useEffect(() => {
    let off = false, t: ReturnType<typeof setTimeout> | undefined;
    loadKakao().then((k) => {
      if (off || !box.current) return;
      if (!map.current || node.current !== box.current) {
        map.current = new k.maps.Map(box.current, { center: new k.maps.LatLng(36.35, 127.38), level: 4 });
        node.current = box.current;
        meOv.current = null;
        line.current = null;
        touched.current = false;
      }
      shopOv.current.forEach((o) => o.ov.setMap(null));
      shopOv.current.clear();
      now.current.pins.filter((p) => p.kind !== "me").forEach((p) => {
        const el = pinEl(p), pos = new k.maps.LatLng(p.lat, p.lng);
        if (p.kind === "alt") el.onclick = () => now.current.onPick?.(p.id);
        const ov = new k.maps.CustomOverlay({ position: pos, content: el, yAnchor: 1, zIndex: p.kind === "paid" ? 2 : 1 });
        ov.setMap(map.current);
        shopOv.current.set(p.id, { el, ov, pos, kind: p.kind });
      });
      if (last.current.fit !== fit) touched.current = false;
      last.current.fit = fit;
      last.current.sig = sig;
      map.current.relayout();
      if (!touched.current) fitAll();
      // 시트가 올라오는 동안 크기가 0이면 지도가 비어 보여서 한 번 더 맞춰요
      t = setTimeout(() => { if (off || !map.current) return; map.current.relayout(); if (!touched.current) fitAll(); }, 350);
      setDrawn((n) => n + 1);
    }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; clearTimeout(t); };
  }, [sig, fit]);

  // 2) 내 위치: 움직이면 점만 옮겨요. 처음 알게 됐을 때만(손대기 전이면) 같이 보이게 맞춰요
  useEffect(() => {
    const k = window.kakao;
    if (!drawn || !map.current || !k) return;
    if (!me) { meOv.current?.setMap(null); meOv.current = null; return; }
    const pos = new k.maps.LatLng(me.lat, me.lng);
    if (meOv.current) { meOv.current.setPosition(pos); return; }
    meOv.current = new k.maps.CustomOverlay({ position: pos, content: pinEl(me), yAnchor: 1, zIndex: 1 });
    meOv.current.setMap(map.current);
    if (!touched.current) fitAll();
  }, [drawn, me?.lat, me?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // 4) 경로 선: 경로가 바뀌면 새로 그리고, 손대기 전이면 경로 전체가 보이게 맞춰요
  useEffect(() => {
    const k = window.kakao;
    line.current?.setMap(null);
    line.current = null;
    if (!drawn || !map.current || !k || !path || path.length < 2) return;
    line.current = new k.maps.Polyline({
      map: map.current, path: path.map((p) => new k.maps.LatLng(p.lat, p.lng)),
      strokeWeight: 6, strokeColor: color, strokeOpacity: 0.85, strokeStyle: "solid",
    });
    if (!touched.current) fitAll();
  }, [drawn, path, color]);

  // 3) 고른 가게: 색만 바꿔요. 직접 고른 가게가 화면 밖에 있을 때만 그쪽으로 옮겨요(목록이 새로 왔을 때는 옮기지 않아요)
  useEffect(() => {
    const picked = last.current.sig === sig && last.current.drawn === drawn;
    last.current.drawn = drawn;
    shopOv.current.forEach((o, id) => {
      const on = id === selId;
      o.el.classList.toggle("on", on);
      o.ov.setZIndex(on ? 3 : o.kind === "paid" ? 2 : 1);
      if (on && picked && touched.current && map.current && !map.current.getBounds().contain(o.pos)) map.current.panTo(o.pos);
    });
  }, [drawn, selId, sig]);

  // 지도를 못 불러와도 길찾기 버튼은 쓸 수 있게 남겨요
  if (!KEY || err || !pins.length) return action ? <div className="mapf two">{action}</div> : null;
  const hand = () => { touched.current = true; };
  return (
    <div className="kmapw">
      <div className="kmapb" style={{ height }}>
        <div ref={box} className="kmap" role="region" aria-label="결제한 가게와 추천 가맹점 지도" onPointerDown={hand} onTouchStart={hand} onWheel={hand} />
        <div className="mapc">
          <button type="button" aria-label="지도 확대" onClick={() => zoom(-1)}><Icon n="plus" s={20} w={2} /></button>
          <button type="button" aria-label="지도 축소" onClick={() => zoom(1)}><Icon n="minus" s={20} w={2} /></button>
        </div>
      </div>
      <div className={`mapf${action ? " two" : ""}`} role="group" aria-label={action ? "지도 전체 보기와 길찾기" : "지도에서 크게 볼 곳"}>
        {!action && <button type="button" disabled={!main} onClick={() => focus(main)}>{main?.kind === "paid" ? "결제한 곳" : "가게"}</button>}
        {!action && <button type="button" disabled={!me} onClick={() => focus(me)}>내 위치</button>}
        <button type="button" disabled={pins.length < 2} onClick={() => { touched.current = true; fitAll(); }}>{action || shops.length > 1 ? "모두 보기" : "둘 다 보기"}</button>
        {action}
      </div>
    </div>
  );
}

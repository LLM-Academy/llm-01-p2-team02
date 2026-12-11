"use client";

/**
 * 카카오 지도(JavaScript 키: NEXT_PUBLIC_KAKAO_MAP_KEY).
 * 결제한 가게(회색 핀)와 추천 가맹점(번호 핀)을 한 지도에 보여 줘요. 고른 가게는 주황색.
 * 키가 없거나 지도를 못 불러오면 아무것도 그리지 않아요(지도 보기 버튼은 그대로).
 */
import { useEffect, useRef, useState } from "react";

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

export interface Pin { id: string; lat: number; lng: number; label: string; kind: "paid" | "alt" | "me"; no?: number }

export function KakaoMap({ pins, selId, onPick, height = 220 }: { pins: Pin[]; selId?: string; onPick?: (id: string) => void; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layers = useRef<any[]>([]);
  const [err, setErr] = useState(false);
  const sig = pins.map((p) => `${p.id}:${p.lat}:${p.lng}`).join("|");

  useEffect(() => {
    let off = false;
    loadKakao().then((kakao) => {
      if (off || !box.current) return;
      if (!map.current) map.current = new kakao.maps.Map(box.current, { center: new kakao.maps.LatLng(36.35, 127.38), level: 4 });
      layers.current.forEach((o) => o.setMap(null));
      layers.current = [];
      const bounds = new kakao.maps.LatLngBounds();
      pins.forEach((p) => {
        const pos = new kakao.maps.LatLng(p.lat, p.lng);
        bounds.extend(pos);
        const el = document.createElement("button");
        el.type = "button";
        el.className = `kpin ${p.kind}${p.id === selId ? " on" : ""}`;
        el.textContent = p.kind === "paid" ? "결제한 곳" : p.kind === "me" ? "내 위치" : String(p.no ?? p.label);
        el.title = p.label;
        el.setAttribute("aria-label", p.kind === "paid" ? `결제한 가게 ${p.label}` : p.kind === "me" ? "내 위치" : p.no != null ? `${p.no}번 ${p.label}` : p.label);
        if (p.kind === "alt" && onPick) el.onclick = () => onPick(p.id);
        const ov = new kakao.maps.CustomOverlay({ position: pos, content: el, yAnchor: 1, zIndex: p.id === selId ? 3 : p.kind === "paid" ? 2 : 1 });
        ov.setMap(map.current);
        layers.current.push(ov);
      });
      const fit = () => {
        if (!map.current) return;
        map.current.relayout();
        if (pins.length > 1) map.current.setBounds(bounds, 40, 30, 30, 30);
        else if (pins.length === 1) map.current.setCenter(new kakao.maps.LatLng(pins[0].lat, pins[0].lng));
      };
      fit();
      setTimeout(fit, 350); // 시트가 올라오는 동안 크기가 0이면 지도가 비어 보여서 한 번 더 맞춰요
    }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; };
  }, [sig, selId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!KEY || err || !pins.length) return null;
  return <div ref={box} className="kmap" style={{ height }} role="region" aria-label="결제한 가게와 추천 가맹점 지도" />;
}

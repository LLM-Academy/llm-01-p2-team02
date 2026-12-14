"use client";

/**
 * 결제 한 건마다 받은·놓친 캐시백을 서버(DB 함수 cashback_by_payment)에서 가져와요.
 * - 계산은 서버 한 곳에서만 해요. AI 비서의 소비 분석(spending_analysis)도 같은 계산을 써서 화면과 챗봇 숫자가 같아요.
 * - 서버는 원본 더미 데이터(hangyeol_transactions)를 복사하지 않고 그대로 읽어요. 결과의 ref 는 원본 결제 id(tx_id)라
 *   화면의 결제(id = tx_id)와 바로 맞춰요.
 * - 서버를 못 쓰면 null → 화면은 앱 안 계산(applyCashback) 값을 그대로 써요. 사용자가 올린 파일 결제도 앱 안 계산이에요.
 */
import { getSupabase } from "@/lib/supabase";

export type ServerCashback = Map<string, { cbr: number; cbm: number }>;

/** 앱의 사용자 유형 → 서버의 사용자 유형 */
const SEGMENT: Record<string, "citizen" | "youth" | "welfare"> = { "일반 사용자": "citizen", 청년: "youth", 복지대상자: "welfare" };

interface Row { ref: string; earned: number; missed: number }

export async function fetchServerCashback(utype: string): Promise<ServerCashback | null> {
  const sb = await getSupabase();
  if (!sb) return null;
  try {
    const { data, error } = await sb.rpc("cashback_by_payment", { p_month: null, p_segment: SEGMENT[utype] ?? "citizen" });
    if (error || !data) {
      console.warn("[cashback] 서버 계산을 못 받아 앱 안 계산을 써요:", error?.message);
      return null;
    }
    const out: ServerCashback = new Map();
    for (const r of data as Row[]) out.set(r.ref, { cbr: r.earned, cbm: r.missed });
    return out.size ? out : null;
  } catch (e) {
    console.warn("[cashback] 서버 계산 실패 → 앱 안 계산:", e);
    return null;
  }
}

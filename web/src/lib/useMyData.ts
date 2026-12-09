"use client";

import { useMemo } from "react";
import { dummyUserById } from "./dummy";
import type { Account } from "./store";

/** 연결된 기관에서 불러온 예시 결제 내역만 돌려준다 (해제한 기관 내역은 사라짐) */
export function useMyData(account: Account | null) {
  return useMemo(() => {
    const user = dummyUserById(account?.demoUserId);
    if (!account || !user) return null;
    const connected = new Set(account.connections.map((c) => c.institutionId));
    return { user, transactions: user.transactions.filter((t) => connected.has(t.institutionId)) };
  }, [account]);
}

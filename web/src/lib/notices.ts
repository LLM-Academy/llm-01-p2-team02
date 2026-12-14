/**
 * 알림은 Supabase 결제(한결)에서 계산해서 만들어요. 앱 안에 적어 둔 가상 알림은 없어요.
 */
import { UPN, type Notice, type Tx } from "@/data/mockup";
import { stats, won } from "@/lib/cashback";
import { topUp } from "@/lib/merchantsApi";

const key = (t: Tx) => t.y * 10000 + t.m * 100 + t.d;

export function buildNotices(txs: Tx[]): Notice[] {
  if (!txs.length) return [];
  const last = txs.reduce((a, b) => (key(b) > key(a) || (key(b) === key(a) && b.h > a.h) ? b : a));
  const lastDay = key(last);
  const when = (t: Tx) => (key(t) === lastDay ? t.h : `${t.m}월 ${t.d}일`);
  const s = stats(txs, last.y, last.m);
  const out: Notice[] = [];

  const miss = txs.filter((t) => t.p !== "on" && !t.app && (t.cbm ?? 0) > 0).sort((a, b) => key(b) - key(a) || b.h.localeCompare(a.h))[0];
  if (miss) out.push({ id: `miss-${miss.id}`, k: "benefit", ic: "coins", t: "놓친 캐시백이 있어요.", b: `${miss.n} 결제에서 ${won(miss.cbm ?? 0)}을 더 받을 수 있었어요.`, time: when(miss), today: key(miss) === lastDay, go: `/recommend/${miss.id}` });

  const used = s.on / s.limit;
  if (used >= 0.8) out.push({ id: `limit-${last.y}${last.m}`, k: "limit", ic: "percent", t: used >= 1 ? `${last.m}월 혜택 적용 한도를 다 썼어요.` : `${last.m}월 혜택 적용 한도가 얼마 안 남았어요.`, b: `온통대전 ${won(s.on)} 사용, 남은 한도 ${won(Math.max(0, s.left))}.`, time: when(last), today: true, go: "/benefit" });

  const fav = topUp(s.tx);
  if (fav) out.push({ id: `rec-${last.y}${last.m}-${fav}`, k: "rec", ic: "pin", t: "자주 가는 곳 주변의 추천 가맹점", b: `${last.m}월에 ${UPN[fav]} 결제가 가장 많았어요. 근처 온통대전 가맹점을 확인해 보세요.`, time: when(last), today: true, go: `ask:${UPN[fav]} 가맹점 추천해 줘` });

  const prevM = last.m - 1;
  if (prevM >= 1 && txs.some((t) => t.y === last.y && t.m === prevM)) out.push({ id: `report-${last.y}${prevM}`, k: "report", ic: "doc", t: "월간 소비 리포트가 준비됐어요.", b: `${prevM}월 소비와 캐시백 현황을 확인해 보세요.`, time: `${last.m}월 1일`, today: false, go: `/report?m=${prevM}` });
  return out;
}

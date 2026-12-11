/** 시안의 선 아이콘(24px, 선 굵기 1.8). 이모지는 쓰지 않아요. */
const IC: Record<string, string> = {
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v10.5a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V9"/>',
  chart: '<path d="M4 20.5h16"/><rect x="5" y="11" width="3.2" height="6.5" rx="1"/><rect x="10.4" y="5" width="3.2" height="12.5" rx="1"/><rect x="15.8" y="8.5" width="3.2" height="9" rx="1"/>',
  store: '<path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>',
  receipt: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-3.9 3.4-6.3 7.5-6.3s7.5 2.4 7.5 6.3"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  pin: '<path d="M12 21s-6.5-5.8-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.2-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  chat: '<path d="M4.5 5.5h15v10.5H10l-5.5 4z"/><path d="M9 10.8h.01M12 10.8h.01M15 10.8h.01" stroke-width="2.4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4 7.4l2.1 1.2M17.9 15.4l2.1 1.2M4 16.6l2.1-1.2M17.9 8.6 20 7.4"/><circle cx="12" cy="12" r="7"/>',
  share: '<path d="M12 14.5V3.5"/><path d="M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', checkc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8L16 9.8"/>',
  upload: '<path d="M12 15V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 14.5v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
  file: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10z"/><path d="M14 3.5v5h5"/><path d="M9 13h6M9 16.5h4"/>',
  doc: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10z"/><path d="M14 3.5v5h5"/><path d="M9 17v-2.5M12 17v-5M15 17v-3.5"/>',
  bookmark: '<path d="M6.5 4h11v16.5L12 16.8l-5.5 3.7z"/>',
  map: '<path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5z"/><path d="M9 4.5v13M15 6.5v13"/>',
  coffee: '<path d="M4.5 9h12v4.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.3a2.5 2.5 0 0 1 0 5h-1.3"/><path d="M8.5 3.5V6M12.5 3.5V6"/>',
  food: '<path d="M7 3.5v17"/><path d="M4.5 3.5V8a2.5 2.5 0 0 0 5 0V3.5"/><path d="M17.5 20.5v-17c-2.2.8-3.5 3.4-3.5 6.5v3.5h3.5"/>',
  bag: '<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>',
  ticket: '<path d="M3.5 7.5h17v3a1.5 1.5 0 0 0 0 3v3h-17v-3a1.5 1.5 0 0 0 0-3z"/><path d="M14.5 7.5v9" stroke-dasharray="1.5 2.2"/>',
  box: '<path d="M4 7.8 12 3.5l8 4.3v8.4L12 20.5 4 16.2z"/><path d="M4 7.8 12 12l8-4.2M12 12v8.5"/>',
  market: '<path d="M3.5 9.5 5.5 4h13l2 5.5"/><path d="M3.5 9.5h17v1.2a2.4 2.4 0 0 1-4.2 1.6 2.4 2.4 0 0 1-4.3 0 2.4 2.4 0 0 1-4.3 0 2.4 2.4 0 0 1-4.2-1.6z"/><path d="M5.5 13.5v7h13v-7"/>',
  coins: '<ellipse cx="9.5" cy="7" rx="5.5" ry="2.8"/><path d="M4 7v3.8c0 1.5 2.5 2.8 5.5 2.8"/><path d="M9 13.5v3.2c0 1.6 2.5 2.8 5.5 2.8s5.5-1.2 5.5-2.8v-4.4c0-1.6-2.5-2.8-5.5-2.8S9 10.7 9 12.3z"/>',
  percent: '<path d="M18.5 5.5l-13 13"/><circle cx="7" cy="7" r="2.3"/><circle cx="17" cy="17" r="2.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.2M12 7.8h.01" stroke-width="2"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.3M12 16.2h.01" stroke-width="2"/>',
  refresh: '<path d="M19.5 11.5A7.5 7.5 0 1 0 17.3 17"/><path d="M20 4.5v6h-6"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.3-3 7.7-7 9-4-1.3-7-4.7-7-9V6z"/><path d="M9 12l2.2 2.2L15.2 10"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 16.8h.01"/>',
  headset: '<path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2"/><rect x="3.5" y="13" width="3.8" height="5.8" rx="1.4"/><rect x="16.7" y="13" width="3.8" height="5.8" rx="1.4"/><path d="M18.5 19c0 1.3-1.7 2-4.5 2"/>',
  link: '<path d="M10.2 13.8a3.8 3.8 0 0 0 5.4 0l3-3a3.8 3.8 0 0 0-5.4-5.4l-1 1"/><path d="M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1-1"/>',
  tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7z"/><circle cx="8" cy="8" r="1.5"/>',
  send: '<path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/>', up: '<path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/>', dn: '<path d="M12 5v13.5M6.5 13l5.5 5.5 5.5-5.5"/>',
  history: '<path d="M3.8 12a8.2 8.2 0 1 0 2.4-5.8L3.8 8.5"/><path d="M3.8 4v4.5h4.5"/><path d="M12 8v4.2l2.8 1.8"/>',
  newchat: '<path d="M11.5 4.5h-5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/><path d="M17.2 3.8a2 2 0 0 1 2.9 2.9L12.5 14.3l-3.7.9.9-3.7z"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="M3 10h18M7 15h4"/>',
  bank: '<path d="M3.5 9 12 4.5 20.5 9"/><path d="M5.5 10.5v7M10 10.5v7M14 10.5v7M18.5 10.5v7M3.5 20h17"/>',
  route: '<circle cx="6" cy="18" r="2.3"/><circle cx="18" cy="6" r="2.3"/><path d="M8.3 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
};

export function Icon({ n, s = 24, w = 1.8 }: { n: string; s?: number; w?: number }) {
  return (
    <svg className="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: IC[n] || "" }} />
  );
}

/** 챙겼슈? 앱 아이콘 */
export function AppIcon({ s = 28 }: { s?: number }) {
  return (
    <span className="appic" style={{ width: s, height: s }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/app-icon.webp" alt="" />
    </span>
  );
}

export const MapMark = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="#191919" /></svg>
);

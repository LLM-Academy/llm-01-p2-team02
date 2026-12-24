// 동선(코스)을 보여 줘도 되는 질문인지 가린다. 지침으로도 말하지만 모델이 가끔 어겨서 코드로 한 번 더 막는다.
// 기준은 2026-12-24 팀에서 정한 것:
//   보여 줌: 코스·동선·루트를 말함 / 데이트 / 친구랑 놀 건데 / 점심부터 저녁까지 놀 거야
//   안 보여 줌(가게 추천만): 한 종류만 찾음 / 아이랑 나들이 / 오늘 ○○동에서 뭐 하지 / 점심 먹고 카페 갈 건데 / 밥집이랑 카페
//   가게 추천 + 동선 버튼: 밥 먹고 갈 만한 근처 카페
//   그 밖에 애매한 질문: 가게 추천만 하고 이어질 질문에 '이 가게들로 동선 짜 줘'를 넣는다

/** '동선 말고', '코스는 필요 없어' */
const REFUSES = /(코스|동선|루트)\s*(은|는|이|가|을|를)?\s*(말고|없이|빼고|필요\s*없|안\s|됐)/;
/** 동선을 직접 말함. '짜 줘'도 여러 곳을 엮어 달라는 말로 본다 */
const ASKS = /코스|동선|루트|경로\s*(를|좀)?\s*(추천|짜)|짜\s*(줘|주|줄)/;
const OUTING = /데이트|(친구|애인|연인|남친|여친)[^.?!]*(놀|만나)/;
/** '데이트하기 좋은 카페 추천해 줘'처럼 한 종류만 찾는 말 */
const ONE_KIND = /(카페|커피|식당|음식점|밥집|맛집|고깃집|술집|빵집|디저트|영화관|노래방)\S{0,2}\s*(좀\s*|한\s*곳\s*|하나\s*)?(추천|알려|찾아|있어|어디)/;
const TWO_KINDS = /(카페|커피|식당|음식점|밥집|맛집|고깃집|술집|빵집|디저트|영화관|노래방)\s*(이랑|랑|하고|과|와|,|·)/;
const ALL_DAY = /(아침|오전|점심|낮|오후)\s*부터[^.?!]*(저녁|밤)[^.?!]*(놀|보내|보낼|돌아|다닐|데이트)/;
/** '밥 먹고 갈 만한 근처 카페'. '점심 먹고 카페 갈 건데'는 아니다 */
const AFTER_MEAL = /(밥|아침|점심|저녁|식사)\S{0,2}\s*(먹고|하고)\s*(나서\s*)?(갈\s*(만한|카페|데|곳|커피|디저트)|가기\s*좋은|들를)/;
/** 이미 짠 코스를 고쳐 달라는 말 */
const CHANGES = /바꿔|바꾸|바꿀|교체|변경|말고|빼/;
const PICKS = /번째|\d\s*번|할게|할래|로\s*해|그걸로|거기|선택|넣어/;

const says = (q: string) => !REFUSES.test(q) &&
  (ASKS.test(q) || ALL_DAY.test(q) || (OUTING.test(q) && (!ONE_KIND.test(q) || TWO_KINDS.test(q))));

/** '밥 먹고 갈 만한 근처 카페'에는 가게만 추천하고 이 버튼을 붙인다. 추천한 카페끼리 잇지 않고 밥집 → 카페로 잇게 쓴다 */
export const MEAL_ROUTE_BUTTON = "밥집부터 카페까지 동선 짜 줘";
export const needsMealRouteButton = (message: string) => AFTER_MEAL.test(message) && !REFUSES.test(message) && !says(message);

/** 새 코스를 짜도 되는지. prev 는 같은 채팅창의 바로 앞 질문과 답 */
export function wantsCourse(message: string, prev?: { question: string; answer: string } | null): boolean {
  if (says(message)) return true;
  if (!prev || REFUSES.test(message)) return false;
  // "어느 동네에서 시작할까요?"에 "둔산동"이라고만 답한 경우
  if (message.length <= 20 && says(prev.question) && /\?|알려\s*주/.test(prev.answer)) return true;
  // 다른 기기에서 이어 가 지금 코스를 모를 때도 고쳐 달라는 말은 받는다
  return CHANGES.test(message) && /코스/.test(prev.answer);
}

const squash = (s: string) => s.replace(/[\s()（）·,.]/g, "").toLowerCase();

/** 지금 코스를 바로 고쳐도 되는지. 아니면('근처에 다른 카페도 있어?', '저녁은 고깃집이 좋겠어') 후보부터 보여 준다 */
export function mayEditCourse(message: string, shopName?: string | null): boolean {
  if (CHANGES.test(message)) return true;
  return Boolean(shopName) && (PICKS.test(message) || squash(message).includes(squash(shopName!)));
}

/** 받침에 맞는 조사 (예: 카페+를, 저녁+을, 커피숍+으로) */
function josa(word: string, withFinal: string, without: string): string {
  const code = (word.trim().replace(/[^가-힣A-Za-z0-9]+$/, "").at(-1) ?? "").charCodeAt(0) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 : 0;
  return word + (final === 0 || (withFinal === "으로" && final === 8) ? without : withFinal);
}

/** 후보 가게마다 '저녁을 ○○로 바꿔 줘' 버튼 글 */
export function pickQuestions(slot: string, names: string[]): string[] {
  return names.slice(0, 3).map((n) => `${josa(slot, "을", "를")} ${josa(n, "으로", "로")} 바꿔 줘`);
}

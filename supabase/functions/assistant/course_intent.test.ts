// 실행: npx -y deno test --no-lock --config supabase/functions/assistant/deno.json supabase/functions/assistant/course_intent.test.ts
import { MEAL_ROUTE_BUTTON, mayEditCourse, needsMealRouteButton, pickQuestions, wantsCourse } from "./course_intent.ts";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`);
};

Deno.test("동선을 보여 주는 질문", () => {
  for (const q of [
    "데이트할 만한 곳 추천해줘", "주말에 친구랑 놀 건데 추천해줘", "점심부터 저녁까지 놀 거야",
    "둔산동 데이트 코스 추천해줘", "동선 알려줘", "루트 추천해줘", "이 가게들로 동선 짜 줘", "카페 빼고 점심·저녁만 짜 줘",
    "대전역에서 카페 갔다가 저녁 먹는 코스 짜줘", "데이트할 건데 밥집이랑 카페 추천해줘",
  ]) eq(wantsCourse(q), true, q);
});

Deno.test("가게만 추천하는 질문", () => {
  for (const q of [
    "밥 먹고 갈 만한 근처 카페", "아이랑 나들이 갈 만한 곳", "오늘 둔산동에서 뭐 하지?", "점심 먹고 카페 갈 건데 추천해줘", "밥집이랑 카페 추천해줘",
    "둔산동 카페 추천해줘", "데이트하기 좋은 카페 추천해줘", "친구랑 갈 카페 추천해줘", "동선 말고 카페만 추천해줘",
    "대전시청 근처 점심 먹을 곳 추천해 줘", "점심부터 저녁까지 여는 식당", "12월에 2만 원 쓰면 캐시백은?",
  ]) eq(wantsCourse(q), false, q);
});

Deno.test("밥 먹고 갈 카페에는 동선 버튼", () => {
  eq(needsMealRouteButton("밥 먹고 갈 만한 근처 카페"), true, "버튼 붙임");
  for (const q of ["점심 먹고 카페 갈 건데 추천해줘", "둔산동 카페 추천해줘", "밥 먹고 갈 만한 카페까지 동선 짜줘"]) eq(needsMealRouteButton(q), false, q);
  eq(wantsCourse(MEAL_ROUTE_BUTTON), true, "버튼을 누르면 동선");
});

Deno.test("앞 대화에 이어진 말", () => {
  const prev = { question: "데이트 코스 추천해줘", answer: "어느 동네에서 시작할까요?" };
  eq(wantsCourse("둔산동", prev), true, "동네만 답함");
  eq(wantsCourse("둔산동", { question: "카페 추천해줘", answer: "어느 동네인가요?" }), false, "카페 질문에 동네만 답함");
});

Deno.test("코스를 바로 고치는 말과 후보부터 보여 주는 말", () => {
  for (const q of ["카페만 다른 데로 바꿔줘", "카페 빼고 다시 짜줘"]) eq(mayEditCourse(q), true, q);
  for (const q of ["근처에 다른 카페도 있어?", "저녁은 고깃집이 좋겠어"]) {
    eq(mayEditCourse(q), false, q);
    eq(mayEditCourse(q, "아무갈비"), false, `${q} (모델이 멋대로 고름)`);
  }
  eq(mayEditCourse("오픈 스페이스가 좋겠어", "오픈스페이스"), true, "이름으로 고름");
  eq(mayEditCourse("두 번째로 할게", "오픈스페이스"), true, "순서로 고름");
});

Deno.test("고르는 버튼의 조사", () => {
  eq(pickQuestions("저녁", ["한밭갈비", "숯불촌", "서울"]), ["저녁을 한밭갈비로 바꿔 줘", "저녁을 숯불촌으로 바꿔 줘", "저녁을 서울로 바꿔 줘"], "조사");
  eq(pickQuestions("카페", ["왓어커피"]), ["카페를 왓어커피로 바꿔 줘"], "조사");
});

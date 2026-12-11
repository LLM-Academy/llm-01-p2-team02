# AI 비서 Edge Function (`assistant`)

챙겼슈? AI 비서 화면이 부르는 서버 함수예요. 질문을 받으면 Claude가 **스킬 지침**(`skills/chaenggyeosyu/`)을 따라
**도구 5개**(주변 가맹점 찾기, 대체 가맹점 추천, 가맹점 이름 검색, 캐시백 계산, 내 소비 요약)를 골라 쓰고 답을 만들어요.
첫 화면의 **추천 질문**도 이 함수가 퍼소나(일반 시민·청년·복지대상자)와 사용자 상태로 골라 줘요.

## 파일
| 파일 | 내용 |
| --- | --- |
| `index.ts` | 요청 받기, 사용자 확인, 대화 불러오기·저장, Claude 호출 |
| `tools.ts` | Claude가 쓰는 도구 5개 (설명·입력 형식·결과 모양) |
| `suggestions.ts` | 첫 화면 추천 질문 규칙 (Claude 를 부르지 않음) |
| `skill_text.ts` | **자동 생성**: `skills/chaenggyeosyu/*.md` 를 묶은 지침. 직접 고치지 말고 `node scripts/build-assistant-skill.mjs` 실행 |
| `../_shared/merchants.ts` | 가맹점 조회 (DB 함수 `nearby_merchants`, `recommend_alternatives`, 이름 검색), 중복 합치기, 지도 링크 |
| `../_shared/cashback.ts` | 캐시백 규칙과 계산 (프론트 `web/src/data/rules.ts`와 같은 값) |
| `../_shared/categories.ts` | 업종 19개, 구 5개 |
| `../_shared/spending.ts` | 결제 내역 요약 (업종 분류, 자주 간 가게, 온통대전 비율, 놓친 예상 캐시백) |

## 첫 화면 추천 질문 (AI 비서 화면을 열 때)
```ts
const { data } = await supabase.functions.invoke("assistant", {
  body: { mode: "suggestions", user_type: "복지대상자", location, transactions },
});
// data = { greeting: "무엇을 챙겨드릴까요? ...", suggestions: [{ label: "온통대전 충전 방법", message: "온통대전 충전은 어떻게 해?" }, ...] }
```
- `label`은 버튼 글, 버튼을 누르면 `message`를 아래 질문 API로 보내요. 최대 6개.
- 고르는 기준: 결제 내역이 있으면 '내 소비 패턴 분석'과 '자주 가던 ○○는 어디로 대체해?'(가장 자주 간 가게),
  없으면 '결제 내역은 어떻게 연결해?' → 퍼소나 질문(복지대상자 우대 캐시백 / 청년 혜택) → 위치가 있으면 시간대별 질문(점심·저녁·주변 혜택)
  → '이 앱은 어떻게 쓰나요?', '온통대전 충전 방법' → 나머지.
- Claude 를 부르지 않아 빠르고 비용이 없으며, 하루 질문 수에도 세지 않아요.

## 부르는 법 (프론트엔드)
```ts
// supabase = 로그인(익명 로그인 포함)된 supabase-js 클라이언트
const { data, error } = await supabase.functions.invoke("assistant", {
  body: {
    message: "궁동 근처 커피집 추천해 줘",       // 필수, 1~500자
    location: { lat: 36.3628, lng: 127.3466 },   // 선택. 위치 허용 시에만. 서버에 저장하지 않음
    user_type: "일반 시민",                       // 선택: "일반 시민" | "청년" | "복지대상자" (기본 일반 시민)
    region_gu: "유성구",                          // 선택: 마이페이지 지역 설정
    transactions: [                               // 선택: 금융 연동 전 시연용 예시 결제 내역 (최대 500건)
      { date: "2026-12-05", merchant: "메가커피 궁동점", amount: 2000, category: "카페/베이커리", paid_with_ontong: false },
    ],                                            // DB(transactions)에 내역이 있으면 DB 를 먼저 써요
  },
});
```

### 응답
```json
{
  "answer": "궁동 근처 커피 가맹점 세 곳을 찾았어요. ...",
  "places": [
    {
      "id": 123, "name": "오픈스페이스", "category_label": "카페/베이커리", "sub_type": "커피",
      "address": "대전 유성구 ...", "gu": "유성구", "dong": "궁동",
      "distance_m": 84, "is_location_approx": false,
      "is_good_price": false, "is_franchise": false,
      "cashback_rate_percent": 13,
      "map_url": "https://map.naver.com/p/search/..."
    }
  ],
  "evidence": [{ "tool": "주변 가맹점 찾기", "summary": "반경 1000m, 업종 카페/베이커리 → 10곳" }]
}
```
- `answer`: 말풍선에 그대로 보여 줘요.
- `places`: 답에 이름이 나온 가게만, 나온 순서대로 최대 5곳. 가게 카드(저장·지도 보기)에 써요.
- `evidence`: 시안의 '답변 근거 확인'에 써요.

### 오류
| 상태 | 뜻 | 화면 처리 |
| --- | --- | --- |
| 400 | 질문이 비었거나 500자 초과 | `error` 문구 표시 |
| 401 | 로그인 토큰 없음·만료 | 익명 로그인 다시 하기 |
| 429 | 하루 질문 수 초과(기본 50개) 또는 Claude 요청 많음 | `error` 문구 표시 |
| 500·502 | 서버·Claude 오류 | "잠시 후 다시" 안내 |

## 시안에서 쓰는 곳
| 화면 | 버튼·영역 |
| --- | --- |
| AI 비서 (`/assistant`) | 질문 입력창, 추천 질문 버튼, 답변 근거 확인 |
| 홈 | '비서에게 물어보기', '맞춤 가맹점 추천받기' → 비서 화면으로 이동하며 질문 전달 |
| 소비 분석 | '비서에게 가맹점 추천받기' |

## 배포 전에 필요한 것
1. 팀 DB에 `supabase/migrations/20261210000200_nearby_merchants.sql` 적용 (SQL 편집기에서 실행. `supabase db push` 는 쓰지 않음)
2. Supabase 인증에서 **익명 로그인(Anonymous sign-ins) 켜기** — 시안이 로그인 없이 시작하므로
3. Claude API 키 등록 (터미널에서 직접): `supabase secrets set ANTHROPIC_API_KEY=...`
4. 스킬을 고쳤으면: `node scripts/build-assistant-skill.mjs --check` 로 `skill_text.ts` 최신인지 확인
5. 배포: `supabase functions deploy assistant`

선택 설정(비밀값): `ASSISTANT_DAILY_LIMIT`(사용자당 하루 질문 수, 기본 50), `ASSISTANT_ALLOWED_ORIGIN`(CORS 허용 주소, 기본 `*`).

## 알아 둘 것
- 모델: `claude-opus-5-5`, effort `medium`. 안전 분류기 거절 시 서버 쪽 대체 모델 시도(`fallbacks: "default"`)를 켜 두었어요.
- 지침(스킬)은 프롬프트 캐시를 써서 두 번째 질문부터 입력 비용이 줄어요.
- 대화는 `chat_messages`에 저장되고 7일 뒤 자동으로 지워져요(DB 예약 작업). 위치는 저장하지 않아요.
- 소비 분석은 DB `transactions` 최근 31일을 먼저 보고, 없으면 앱이 보낸 `transactions`(예시 데이터)를 써요. 답에 "예시 데이터 기준"이라고 밝혀요.
- 온통대전 충전·발급·고객센터 안내는 `skills/chaenggyeosyu/ontong-guide.md`(공식 누리집 2026-12-11 확인분)에 있는 내용만 답해요. 충전 한도·지급 시점처럼 확인하지 못한 것은 고객센터·누리집으로 안내해요.

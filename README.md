<div align="center">

<img src="docs/images/icon.webp" width="120" alt="챙겼슈? 앱 아이콘">

<h1>챙겼슈?</h1>

<h3>온통대전 캐시백, AI 비서가 대신 챙겨 줘요</h3>

<p><b>내 결제 내역을 보고, 캐시백을 어디서 얼마나 더 받을 수 있는지 숫자로 알려 주는 AI 챗봇</b></p>

<p>K-뉴딜 아카데미 대전 1기 실전 AX 프로젝트 · 데이터·서비스 트랙 2조 (2026.12.07 ~ 12.18)<br>
임수민 · 김영인 · 윤현수 · 박규정</p>

<br>

<table>
  <tr>
    <td align="center"><img src="docs/images/screen-home.webp" width="190" alt="홈 화면"></td>
    <td align="center"><img src="docs/images/screen-chat.webp" width="190" alt="AI 비서 첫 화면"></td>
    <td align="center"><img src="docs/images/screen-answer.webp" width="209" alt="AI 비서 답변"></td>
    <td align="center"><img src="docs/images/screen-analysis.webp" width="190" alt="소비 분석 화면"></td>
  </tr>
  <tr>
    <td align="center"><b>홈</b><br>이번 달 한도·캐시백</td>
    <td align="center"><b>AI 비서</b><br>대화로 물어보기</td>
    <td align="center"><b>AI 답변</b><br>대신 갈 가맹점 추천</td>
    <td align="center"><b>소비 분석</b><br>달별·업종별 지출</td>
  </tr>
</table>

</div>

<br>

> 핵심 기능은 **AI 챗봇 하나**예요. 소비 분석과 가맹점 추천은 챗봇이 답할 때 쓰는 재료예요.

- 최종 기획안: [`docs/ontong-assistant/02_planning_doc.md`](docs/ontong-assistant/02_planning_doc.md) · [PDF](docs/ontong-assistant/ontong_assistant_plan.pdf)
- 챗봇 안내서: [`docs/ai-assistant-guide.md`](docs/ai-assistant-guide.md)
- 서비스 바로가기(AI 비서): [https://chaenggyeosyu.vercel.app/assistant](https://chaenggyeosyu.vercel.app/assistant)
- 발표자료: _12/17 제출 후 링크 추가_ · 영상: 아래 [시연영상](#영상)

---

## 영상

### 시연영상

[▶ 시연영상 보기 (Google Drive)](https://drive.google.com/file/d/187ATMU3rxIuAq0FwRAFecewDkCWrQmMz/view?usp=sharing)

## 1. 왜 만들었나

대전 시민 121명 설문 (2026-12-10, 지인을 통한 간이 조사) → [`data/survey/설문_결과_요약.md`](data/survey/설문_결과_요약.md)

| 지표 | 결과 |
|---|---|
| 카드를 만들고도 안 쓰거나 가입만 함 | **63%** |
| 착한가격업소 추가 캐시백을 처음 들음 | **73%** |
| 이번 달 캐시백 요율을 정확히 모름 | **87%** |
| 가게를 따로 찾지 않거나 가던 곳에서 씀 | **83%** (앱 지도 사용 7%) |
| AI에게 대화로 물어볼 의향 | **85%** |

못 쓰는 이유는 네 가지로 고르게 나뉘었어요.

| 이유 | 비율 |
|---|---|
| ① 혜택을 몰라서 | 22% |
| ② 방법을 몰라서 | 26% |
| ③ 가던 곳이 가맹점이 아니라서 | 26% |
| ④ 더 이득을 보고 싶어서 | 10% |

이 네 유형을 한 사람의 이야기로 묶은 대표 페르소나가 **한결**이에요.
- 27세 학원 신입 직원이에요. 도마동에서 자취하고 둔산동으로 버스 출근해요.
- 10월에 온통대전을 만들었지만 거의 안 쓰고, 일반 카드로 결제해 왔어요.
- 데이트 외식과 배달에 쓰는 돈이 많아요 (한 달 약 140만 원).
- 한결은 **가상 인물**이에요. 결제 내역 579건(2026년 7~12월) → [`data/hangyeol/`](data/hangyeol/)

## 2. 이용 흐름

```
한결의 질문 (예: "가맹점 아닌 데서 쓰던 건 어떡해?")
  → ① 질문 이해: 혜택 / 쓸 곳 / 비가맹점 대안 / 최대로 받기 중 무엇인지
  → ② 데이터 조회: 내 결제 내역 · 공공데이터 가맹점 · 캐시백 규칙표
  → ③ 계산: 금액·거리·캐시백은 코드(SQL)로 계산 (AI가 숫자를 지어내지 않게)
  → ④ 답: 계산 결과를 AI가 쉬운 말로 설명 + 추천 가게 카드
  → 조건을 바꿔 다시 물으면 (예: "둔산동 술집 알려줘") 같은 데이터로 다시 분석
```

| 질문 | 챗봇 답 (한결 데이터 기준) |
|---|---|
| 온통대전 꼭 써야 돼? | 11월에 받은 캐시백 37,440원, 놓친 캐시백 67,560원 |
| 가맹점 아닌 데서 쓰던 건 어떡해? | 스타벅스 대신 걸어서 9분 거리 커피광장 (착한가격업소 15%) |
| 남은 기간 최대로 받으려면? | 남은 한도로 계획대로 쓰면 12월 99,730원 |

### 사람이 검토하는 곳
- 캐시백 규칙표는 사람이 온통대전 공식 공지를 보고 관리해요 → [`skills/chaenggyeosyu/benefit-rules.md`](skills/chaenggyeosyu/benefit-rules.md)
- 규칙이 바뀌었는지는 매주 자동으로 확인해요. 바꿀 때는 사람이 승인해요 (`supabase/functions/rule-watch`, `rule-review`).
- 추천 기준은 팀이 정했어요. 공통 규칙은 **착한가격업소 먼저, 그다음 가까운 순**이에요. 화면마다 세부 순서는 이래요.
  - 혜택 비교 화면(대신 갈 가맹점): 1km 안 → 같은 동 → 같은 구 순서로 가까운 곳을 먼저 보여 주고, 그 안에서 같은 종류를 앞에 둬요. 프랜차이즈는 뒤로 보내요. 거리가 비슷하면(250m 단위) 착한가격업소를 앞에 둬요. 위치가 대략인 가게는 맨 뒤예요.
  - AI 비서(순위를 물을 때): 같은 음식 → 착한가격업소 → 평소 취향 → 프랜차이즈가 아닌 동네 가게 → 거리 순서예요.
- 확인할 수 없는 질문에는 AI가 단정하지 않고 공식 창구로 안내해요.

## 3. 실행 방법

### 앱 화면 (`web/`)
```bash
cd web
npm install
cp .env.example .env.local   # Supabase 주소·공개 키(publishable key), 카카오맵 키를 채워요
npm run dev                  # http://localhost:3000 (휴대폰 화면 크기로 보는 걸 추천)
```
화면별 설명은 [`web/README.md`](web/README.md)에 있어요.

### AI 챗봇 서버 (`supabase/functions/assistant/`)
```bash
supabase secrets set ANTHROPIC_API_KEY=...   # Claude API 키는 Supabase 비밀 설정에만 넣어요
supabase functions deploy assistant          # 챗봇 서버 올리기
```
- 챗봇이 따르는 지침(스킬)은 [`skills/chaenggyeosyu/`](skills/chaenggyeosyu/)에 있어요. 지침을 바꾼 뒤에는 `node scripts/build-assistant-skill.mjs`를 실행해요.
- 구조와 도구 설명은 [`supabase/functions/assistant/README.md`](supabase/functions/assistant/README.md)에 있어요.

### 데이터베이스
- 표와 계산 함수: `supabase/migrations/` (번호 순서대로 실행)
- 한결 결제 표: [`data/hangyeol/supabase_table.sql`](data/hangyeol/supabase_table.sql) → 지도용 뷰: [`supabase_geo_view.sql`](data/hangyeol/supabase_geo_view.sql)
- 가맹점 데이터: `supabase/seed/`, 데이터를 만드는 스크립트: `scripts/`
- 한결 데이터를 다시 만들기: `python data/hangyeol/make_hangyeol.py` (같은 결과가 나와요)

> **API 키·비밀번호·토큰은 저장소에 올리지 않아요.** 화면용 값은 `web/.env.local`(커밋 안 함)에, 서버용 키는 Supabase Secrets에만 넣어요.

## 4. 폴더

| 폴더 | 내용 | 주로 만든 사람 |
|---|---|---|
| `web/` | 앱 화면 (Next.js 모바일 웹앱): 홈, 소비 분석, AI 비서, 결제 내역, 가맹점 추천·지도, 혜택, 리포트 | 임수민, 박규정 |
| `supabase/functions/` | AI 챗봇 서버(`assistant`), 캐시백 규칙 주간 감시(`rule-watch`)·승인(`rule-review`) | 박규정 |
| `supabase/migrations/` | 표 설정, 소비 분석·근처 가맹점·대체 가맹점·캐시백 계산 함수 | 박규정, 윤현수 |
| `supabase/seed/`, `scripts/` | 공공데이터 가맹점 정리·좌표 변환·업로드 | 윤현수 |
| `skills/chaenggyeosyu/` | 챗봇이 따르는 지침 (답 형식, 혜택 규칙, 업종, 온통대전 안내) | 박규정 |
| `data/survey/` | 설문 응답 코드(개인정보 없음), 집계 스크립트, 결과 요약 | 김영인 |
| `data/hangyeol/` | 한결 결제 내역 579건, 만드는 스크립트, 캐시백 규칙표, 표 SQL | 김영인 |
| `docs/` | 기획안, 유사 서비스 조사, 챗봇 안내서 | 팀 |

## 5. 데이터 출처

| 데이터 | 출처 | 기준일 |
|---|---|---|
| 온통대전 가맹점 | 공공데이터포털 '대전광역시_온통대전 가맹점 정보' | 2026-11-06 |
| 착한가격업소 | 공공데이터포털 '행정안전부_착한가격업소 현황' | 2026-09-30 |
| 캐시백 규칙 | 온통대전 앱 공지사항, 대전시 누리집 공보 글 | 2026-12-11 확인 |
| 땡겨요 배달 캐시백 15% | 땡겨요 앱 표기 (12/10에는 '대전 최대 7%'였음) | 2026-12-22 |
| 설문 | 구글 설문 "대전 시민의 온통대전 사용 경험 조사" 121명 | 2026-12-10 |
| 한결 결제 내역 | 가상 데이터 (가게는 실제 가맹점, 날짜·금액은 만든 값) | 2026-07 ~ 12 |

- 설문에서는 이름·연락처를 받지 않았어요. 저장소에는 응답을 기호로 바꾼 `data/survey/codes.txt`만 올렸어요.

## 6. AI 사용 기록

| 어디에 | 도구 | 무엇을 | 사람이 확인한 것 |
|---|---|---|---|
| 서비스 안 (챗봇) | Claude API (Supabase Edge Function `assistant`) | 질문 이해, 도구 골라 쓰기, 답 문장 만들기 | 숫자는 서버 함수로 계산, 규칙 변경은 사람이 승인 |
| 설문 분석 | Claude Code | 응답 코드화, 집계 스크립트, 유형 분류 | 분류 기준을 사람이 정하고 결과 검토 |
| 페르소나·더미 데이터 | Claude Code | 한결 이야기, 결제 579건 생성 스크립트 | 금액이 챗봇 계산과 같은지 대조 (12/14) |
| 기획서·발표자료 | Claude | 초안 작성, 슬라이드 디자인 | 숫자를 데이터와 대조, 팀이 수정 |
| 앱 화면·코드 | Claude Code | 화면 개발, 가맹점 데이터 정리, 지도 연결 | 화면을 직접 눌러 보며 확인, Pull Request로 팀원 검토 |
| 챗봇 검증 (골든셋) | Claude Code, Claude API (채점관) | 시험 문제 37개, 자동 채점 프로그램, 답의 질 채점 | 기대 숫자를 DB 계산값과 대조, 사람 확인 문항은 직접 읽고 판정 |

## 7. 검증과 한계

- 만들면서 고친 것

| 문제 | 고친 방법 |
|---|---|
| 지도 위치가 모두 유성온천으로 나옴 | 실제 가맹점 좌표 연결 |
| 데이터와 챗봇의 놓친 캐시백 숫자가 다름 | 계산을 챗봇 규칙표 하나로 통일 |
| 배달 소비가 빠져 있음 | 배민·땡겨요 데이터 추가 |
| 땡겨요 캐시백을 7%로 계산함 | 12/22 땡겨요 앱 표기를 확인해 15%로 바꿈(규칙표·계산·챗봇·한결 데이터). 11월 놓친 캐시백 58,720원 → 67,560원 |
| 챗봇 품질을 숫자로 보여 줄 수 없었음 | 골든셋 37문항(정답을 정해 둔 시험 문제)과 자동 채점을 만듦. 숫자·도구·추천 가게를 문항마다 3번씩 채점하고, 다른 Claude가 묻지 않은 문장(군더더기)까지 골라냄 → [`evals/assistant/`](evals/assistant/) |
| 챗봇 모델 비용이 큼 | **Opus 5.5 → Haiku 5.5로 변경** (12/22). 같은 골든셋에서 Opus 30/33(장소 3문항은 카카오 한도 초과로 실패), Haiku 37/37. 질문 하나 비용 약 $0.03 → $0.001 |
| Haiku가 가끔 도구 없이 "확인해 볼게요"만 답함 | 그런 답이면 서버가 한 번 더 묻게 함, 골든셋 문항 추가 |
| 답에 묻지 않은 문장이 섞임 (예: 동네 설명) | 지침에 '물은 것만 답하는 예시'와 '쓰지 않는 것'을 넣음. 군더더기가 섞인 답 29% → 9% |

- 한계
  - 실제 결제 연동 전이라 예시 데이터로 계산해요.
  - 실제 사용자 테스트는 하지 않았어요. 챗봇은 골든셋 37문항으로만 검증했어요.
  - 캐시백 정책이 자주 바뀌어요.
  - 땡겨요 요율은 12/22 앱 표기로 15%를 확인했어요(대전시 공식 글은 못 찾음).

## 8. 역할과 기여

| 이름 | 역할 | 맡은 일 |
|---|---|---|
| 임수민 | 조장 · 프론트엔드 | 화면 UI 디자인·개발, 발표, 팀원 일정 조율, 기획서, 앱 아이콘 제작 |
| 김영인 | 데이터 · 기획 | 설문, 페르소나, 더미 데이터, 데이터, 기획서 |
| 윤현수 | 백엔드 | 백엔드 개발, 온통대전 가맹점 데이터 분석, 인앱 지도 구현, 기획서 |
| 박규정 | 백엔드 · AI | 백엔드 개발, AI 챗봇, 소비패턴분석 리포트, 기획서, 캐시백 규칙 자동 업데이트 |

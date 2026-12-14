# 챙겼슈? 웹앱

온통대전을 어디서 쓰면 캐시백을 더 받는지 알려 주는 모바일 웹앱이에요. 결제 내역은 팀이 만든 더미 데이터(한결)를 쓰고, 가맹점은 공공데이터포털 '대전광역시_온통대전 가맹점 정보'를 써요.

로그인·가입 화면은 없어요. 앱을 열면 바로 홈이 나와요. 데이터를 읽을 때만 Supabase 익명 로그인을 화면 뒤에서 써요.

## 실행

```bash
cd web
npm install
npm run dev   # http://localhost:3000 (휴대폰 화면 크기로 보는 걸 추천)
```

`.env.example`을 복사해 `.env.local`을 만들고 값을 넣어요. `.env.local`은 GitHub에 올리지 않아요. Supabase 값이 없으면 데이터가 나오지 않아요.

## 화면

| 주소 | 하는 일 |
|---|---|
| `/` | 이번 달 한도, 소비 요약, 받은·놓친 캐시백, 내 소비에 맞는 가맹점 |
| `/analysis` | 월별·업종별 소비, 자주 가는 가게, 온통대전 사용 비율 |
| `/assistant` | AI 비서. 구조와 쓰는 법은 `docs/ai-assistant-guide.md` |
| `/transactions` | 결제 내역, 카드사 파일(CSV·엑셀) 올리기 |
| `/recommend/[결제 id]` | 결제한 가게와 근처 가맹점의 캐시백 비교, 지도. 배달 결제는 주문 안내 |
| `/benefit` | 남은 한도, 남은 한도 사용 계획, 혜택 규칙 |
| `/report` | 월간 소비 리포트와 공유 |
| `/notifications`, `/me` | 알림, 지역·사용자 유형 설정 |

## 데이터

| 쓰는 것 | 어디서 |
|---|---|
| 결제 내역 | `hangyeol_transactions_geo` (오늘까지의 결제만) |
| 업종 | `hangyeol_transactions_categorized` |
| 가맹점 | `merchants`, 함수 `nearby_merchants`·`recommend_alternatives` |
| 캐시백률·월 한도 | `cashback_rules` (못 읽을 때만 `src/data/rules.ts`의 예비 값) |
| AI 비서 | 서버 함수 `assistant`, 지난 대화는 `chat_messages`(7일 보관) |

- 캐시백 계산은 `src/lib/cashback.ts`에 있어요. 팀 데이터, 챗봇 서버(`cashback_month`)와 같은 방식이에요.
- 걸어서 걸리는 시간은 직선거리를 1분에 80m로 나눈 어림값이에요.
- 올린 카드사 파일은 브라우저 안에서만 읽고 서버로 보내지 않아요. 그래서 AI 비서 답에는 들어가지 않아요.

## 올리기 전 확인

```bash
npx tsc --noEmit
npm run lint
npm run build
```

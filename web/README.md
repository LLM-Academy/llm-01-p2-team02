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
| `/transactions` | 결제 내역(달·결제수단·업종으로 거르기, 가게 이름으로 찾기) |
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

- 결제마다 받은·놓친 캐시백은 서버 함수 `cashback_by_payment`가 계산해요(`src/lib/cashbackApi.ts`). 서버 값이 오기 전이나 못 받을 때만 `src/lib/cashback.ts`의 예비 계산을 써요.
- 걸어서 걸리는 시간은 직선거리를 1분에 80m로 나눈 어림값이에요.

## 지도

- 앱 안 지도(`KakaoMap`)는 두 손가락, 두 번 누르기, +/- 버튼으로 확대해요. 내 위치가 바뀌어도 점만 옮기고 확대 상태는 그대로예요. `내 위치 주변`은 50m 넘게 움직였을 때만 가맹점을 다시 찾고, 찾는 동안에도 지도를 그대로 둬요.
- `지도 보기`와 `길찾기`(`MapLink`)는 휴대폰이면 카카오맵 앱을 열어요. 앱이 없거나 PC면 웹으로 열어요.
- `지도 보기`가 가게 상세를 바로 열려면 서버에 `KAKAO_REST_API_KEY`가 있어야 해요. 없으면 가게 좌표에 지도를 열어요.

## 휴대폰에 앱으로 설치

앱 스토어 없이 홈 화면에 추가해서 써요. https 주소에서만 돼요.

- 이름·아이콘: `src/app/manifest.ts`, `public/icon-*.png`, `public/apple-icon.png`
- 링크 미리보기 그림: `src/app/opengraph-image.png`
- 설치 안내: 홈 맨 위 한 줄(`InstallBar`)과 마이 → 앱 설치하고 공유하기(`lib/install.ts`)
- 로그인 없는 접속은 한 와이파이(IP)에서 한 시간에 30번이 기본 한도예요(Supabase → Authentication → Rate Limits에서 바꿀 수 있어요). 넘으면 화면에 '다시 시도'가 나와요.

## 올리기 전 확인

```bash
npx tsc --noEmit
npm run lint
npm run build
```

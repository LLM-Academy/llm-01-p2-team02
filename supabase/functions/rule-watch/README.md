# rule-watch: 캐시백 규칙 주간 감시

매주 **월요일 오전 9시(한국 시간)**에 공식 출처를 읽고, 캐시백 규칙이 바뀌었는지 확인합니다.

| 출처 | 읽는 방법 |
| --- | --- |
| 대전시 누리집 'Story대전'(공보담당관 글) | 제목에 "온통대전", "캐시백"이 들어간 최근 글 목록 → 새 글의 본문 |
| 온통대전 누리집 공지사항 | 공지 목록 데이터(수정 시각 포함) → 새 공지나 고친 공지의 본문·그림 |

## 하는 일
1. 새 글이나 고친 공지를 찾으면 `rule_watch_findings`에 남깁니다. 요율·한도가 들어간 짧은 문장과 링크만 저장하고, 글 전문은 저장하지 않습니다.
2. **Claude 키(`ANTHROPIC_API_KEY`)가 있으면** 본문과 그림에서 기간·요율·한도를 뽑아 지금 규칙과 비교합니다. **달라진 것만** `cashback_rules`에 **후보(`pending`)**로 넣습니다. 그림은 함수가 직접 내려받아 Claude에 넘깁니다. 키가 없으면 이 단계만 건너뜁니다.
3. 적용 중인 마지막 규칙이 21일 안에 끝나는데 다음 규칙이 없으면 알립니다.
4. 실행 기록은 `sync_runs`(job = `cashback_rules_watch`)에 남습니다.
5. `RULE_WATCH_WEBHOOK_URL`이 있으면 **매주 한 번 꼭** 슬랙으로 알립니다.
   - 🔔 규칙이 바뀜: 바뀐 점만 보여 줍니다(예: `12/15~12/31: 일반 13% → 15%`). 후보마다 [적용] [거절] 버튼이 붙습니다.
   - 👀 새 공식 글을 자동으로 못 읽음: 사람이 볼 링크를 보냅니다.
   - ✅ 변동 없음: "이번 주는 캐시백 규칙 변동이 없어요"를 보냅니다.

처음 실행할 때는 이미 있는 글을 '기준선(`baseline`)'으로만 저장합니다. 그 글들은 새 글로 치지 않습니다.

**후보는 사람이 확인해야 적용됩니다.** 기사끼리, 또는 기사와 공식 글이 다른 경우가 있었기 때문입니다. 확인하고 적용하는 SQL은 `supabase/migrations/20261211000100_rule_watch.sql` 맨 위에 있습니다.

## 설치 (팀 확인 후)
1. 표 만들기: SQL Editor에서 `20261211000000_spending_analysis.sql` → `20261211000100_rule_watch.sql` 순서로 실행합니다.
2. 비밀값: `RULE_WATCH_SECRET`(긴 무작위 값)을 `supabase/.env.local`에 넣고 `supabase secrets set --env-file supabase/.env.local`을 실행합니다.
3. 배포: `supabase functions deploy rule-watch --no-verify-jwt`
4. 예약: `20261211000200_rule_watch_schedule.sql`의 안내대로 Vault에 주소와 비밀값을 넣은 뒤 실행합니다.

## 슬랙 [적용] [거절] 버튼
후보 규칙이 생기면 슬랙 메시지에 후보마다 버튼이 붙습니다. 후보는 Claude 키가 있을 때만 만들어집니다.

- **적용**: 확인 창이 뜬 뒤 `cashback_rules`의 그 후보가 `active`가 됩니다. 같은 날 시작하던 기존 규칙은 `retired`로 보관됩니다. 앱과 소비 분석은 바로, AI 비서는 10분 안에 새 규칙을 씁니다.
- **거절**: 후보가 `retired`가 됩니다.
- 누른 뒤에는 메시지의 버튼이 "✅ 적용됨 — @이름 (시각)"으로 바뀝니다. 두 사람이 동시에 눌러도 한 번만 처리됩니다.
- 한 글의 후보가 모두 처리되면 `rule_watch_findings`의 그 글이 `reviewed`로 바뀝니다.
- 버튼 클릭은 `rule-review` 함수가 받습니다. 슬랙 서명(Signing Secret)으로 진짜 슬랙 요청인지 확인합니다.

### 슬랙 앱 설정 (배포 후 한 번)
1. https://api.slack.com/apps → "챙겼슈 규칙 알림" → **Interactivity & Shortcuts** → On
2. **Request URL**: `https://xdpxykxeiihzgpxizrvk.supabase.co/functions/v1/rule-review` → Save Changes
3. **Basic Information** → **App Credentials** → **Signing Secret**의 Show → 복사 → `supabase/.env.local`에 `SLACK_SIGNING_SECRET=...`
4. (선택) 버튼을 누를 수 있는 사람 제한: `SLACK_APPROVER_IDS=U...,U...` (슬랙 프로필 → ⋮ → 멤버 ID 복사)
5. (선택) 워크스페이스 제한: `SLACK_TEAM_ID=T...`
6. `supabase secrets set --env-file supabase/.env.local` → `supabase functions deploy rule-review --no-verify-jwt`

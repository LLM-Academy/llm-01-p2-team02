# rule-watch: 캐시백 규칙 주간 감시

매주 **월요일 오전 9시(한국 시간)**에 공식 출처를 읽고, 캐시백 규칙이 바뀌었는지 확인합니다.

| 출처 | 읽는 방법 |
| --- | --- |
| 대전시 누리집 'Story대전'(공보담당관 글) | 제목에 "온통대전", "캐시백"이 들어간 최근 글 목록 → 새 글의 본문 |
| 온통대전 누리집 공지사항 | 공지 목록 데이터(수정 시각 포함) → 새 공지나 고친 공지의 본문·그림 |

## 하는 일
1. 새 글이나 고친 공지를 찾으면 `rule_watch_findings`에 남깁니다. 요율·한도가 들어간 짧은 문장과 링크만 저장하고, 글 전문은 저장하지 않습니다.
2. **Claude 키(`ANTHROPIC_API_KEY`)가 있으면** 본문과 그림에서 기간·요율·한도를 뽑아 `cashback_rules`에 **후보(`pending`)**로 넣습니다. 키가 없으면 이 단계만 건너뜁니다.
3. 적용 중인 마지막 규칙이 21일 안에 끝나는데 다음 규칙이 없으면 알립니다.
4. 실행 기록은 `sync_runs`(job = `cashback_rules_watch`)에 남습니다.
5. 알릴 것이 있고 `RULE_WATCH_WEBHOOK_URL`이 있으면 그 주소로 요약을 보냅니다.

처음 실행할 때는 이미 있는 글을 '기준선(`baseline`)'으로만 저장하고 알리지 않습니다.

**후보는 사람이 확인해야 적용됩니다.** 기사끼리, 또는 기사와 공식 글이 다른 경우가 있었기 때문입니다. 확인하고 적용하는 SQL은 `supabase/migrations/20261211000100_rule_watch.sql` 맨 위에 있습니다.

## 설치 (팀 확인 후)
1. 표 만들기: SQL Editor에서 `20261211000000_spending_analysis.sql` → `20261211000100_rule_watch.sql` 순서로 실행합니다.
2. 비밀값: `RULE_WATCH_SECRET`(긴 무작위 값)을 `supabase/.env.local`에 넣고 `supabase secrets set --env-file supabase/.env.local`을 실행합니다.
3. 배포: `supabase functions deploy rule-watch --no-verify-jwt`
4. 예약: `20261211000200_rule_watch_schedule.sql`의 안내대로 Vault에 주소와 비밀값을 넣은 뒤 실행합니다.

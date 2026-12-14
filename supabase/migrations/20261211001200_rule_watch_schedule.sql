-- =====================================================================
-- 캐시백 규칙 감시 예약: 매주 월요일 오전 9시(한국 시간) = 월요일 00:00 UTC
--
-- 이 파일은 rule-watch 함수를 배포하고 비밀값을 넣은 "뒤에" SQL Editor 에서 실행한다.
--   1) supabase secrets set RULE_WATCH_SECRET=<긴 무작위 값>     (터미널: openssl rand -hex 32)
--   2) supabase functions deploy rule-watch --no-verify-jwt
--   3) SQL Editor 에서 Vault 에 같은 값 저장(값은 이 파일에 적지 않는다):
--        select vault.create_secret('https://xdpxykxeiihzgpxizrvk.supabase.co', 'project_url');
--        select vault.create_secret('<1)과 같은 값>', 'rule_watch_secret');
--   4) 이 파일 실행
-- 시험 삼아 바로 한 번 돌리기: select net.http_post(...) 부분만 따로 실행
-- 끄기: select cron.unschedule('cashback-rule-watch-weekly');
-- =====================================================================

create extension if not exists pg_net with schema extensions;

select cron.unschedule('cashback-rule-watch-weekly')
where exists (select 1 from cron.job where jobname = 'cashback-rule-watch-weekly');

select cron.schedule(
  'cashback-rule-watch-weekly',
  '0 0 * * 1',   -- 매주 월요일 00:00 UTC = 한국 시간 월요일 오전 9시
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/rule-watch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-watch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'rule_watch_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);

-- =====================================================================
-- 땡겨요 캐시백 15% (2026-12-22)
--   * 땡겨요(대전 공공배달앱)에서 온통대전으로 결제한 주문은 15%. 팀원이 땡겨요 앱 화면의 표기로 확인(대전시 공식 글은 못 찾음).
--     예전 값 7%는 12/10 앱 표기 '대전 최대 7%'를 옮긴 것이었다.
--   * 다른 배달앱(배달의민족 등)은 온통대전으로 결제할 수 없다. 그 주문은 "땡겨요에서 온통대전으로 시켰다면 받았을 캐시백"을
--     놓친 캐시백으로 본다(혜택 비교 화면의 '땡겨요로 챙기기' 안내와 같은 뜻). 계산 함수는 그대로 rate_delivery_app 을 쓴다.
--   * 캐시백이 중단된 7~8월(2026-07-01 규칙)은 0% 그대로.
-- 적용: supabase db query --remote --yes -f 이 파일   (supabase db push 는 쓰지 않음)
-- 되돌리기: 아래 update 의 15 를 7 로, default 를 7 로
-- =====================================================================
begin;

update public.cashback_rules
   set rate_delivery_app = 15
 where valid_from >= '2026-09-01'
   and rate_delivery_app = 7;

alter table public.cashback_rules alter column rate_delivery_app set default 15;

comment on column public.cashback_rules.rate_delivery_app is
  '땡겨요(대전 공공배달앱)에서 온통대전으로 결제한 주문의 요율(%). 2026-12-22 땡겨요 앱 표기 15%(팀 확인, 대전시 공식 글 미확인). 다른 배달앱 주문은 이 요율로 "땡겨요로 시켰다면 받았을 캐시백"을 놓친 캐시백으로 본다.';

comment on table public.cashback_rules is
  '온통대전 캐시백 규칙(기간별 요율·월 한도). 우대가 겹치면 가장 높은 요율 하나만 적용(추가 캐시백 중복 불가, 헤럴드경제 2026-09-29 보도). 복지대상자 우대는 추가 캐시백을 신청해야 받음(온통대전 누리집, 12/31까지 신청). 배달 주문은 rate_delivery_app(땡겨요 온통대전 결제 15%, 2026-12-22 앱 표기로 팀 확인).';

commit;

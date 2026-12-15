-- =====================================================================
-- 쓰지 않는 소비 분석 정리 (팀 결정, 2026-12-15)
--   * transaction_facts(뷰), spending_summary·spending_by_category·monthly_spending(함수):
--     팀 DB에만 있던 다른 소비 분석. 앱 화면·AI 비서 어디에서도 부르지 않는다.
--   * 소비 분석은 spending_analysis · my_spending_preferences · cashback_by_payment 로 일원화한다.
--     (결제한 날의 캐시백 요율·월 한도를 반영하고, 원본 더미 데이터를 payment_rows 로 바로 읽는다)
-- 함수가 뷰를 읽으므로 함수를 먼저 지운다.
-- 실행 순서: chat_conversations → 이 파일
-- =====================================================================

drop function if exists public.spending_summary(date);
drop function if exists public.spending_by_category(date);
drop function if exists public.monthly_spending(integer);
drop view if exists public.transaction_facts;

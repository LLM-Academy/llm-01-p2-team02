-- =====================================================================
-- 쓰지 않는 것 정리 (팀 결정, 2026-12-14)
--   * cashback_policies, sample_transactions: 처음 설계 때 만든 빈 표. 캐시백 규칙은 cashback_rules,
--     예시 결제는 원본 hangyeol_transactions 를 바로 읽는다(payment_rows).
--   * load_sample_transactions, clear_sample_transactions: 예전 '사용자별 복사본' 방식용. 지금은 복사하지 않는다.
-- 원본 더미 데이터(hangyeol_*)와 팀원이 만든 transaction_facts·분석 함수는 건드리지 않는다.
-- 실행 순서: original_data_source → 이 파일
-- =====================================================================

drop function if exists public.load_sample_transactions();
drop function if exists public.clear_sample_transactions();
drop table if exists public.sample_transactions;
drop table if exists public.cashback_policies;

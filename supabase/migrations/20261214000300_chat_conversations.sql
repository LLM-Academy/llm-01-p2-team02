-- =====================================================================
-- AI 비서 대화를 '채팅창(대화)' 단위로 묶기
--   * chat_messages.conversation_id: 앱이 채팅창마다 만드는 번호(uuid). 같은 채팅창의 질문·답은 같은 번호.
--   * 앱의 '이전 대화' 목록은 이 번호로 묶어 날짜·시간으로 보여 준다.
--   * AI 비서는 같은 번호의 대화만 기억한다('새 대화'를 누르면 새 번호 → 앞 대화와 섞이지 않음).
--   * 예전 기록(번호 없음)은 지우지 않는다. 앱이 30분 안에 이어진 질문끼리 묶어서 보여 준다.
-- 실행 순서: drop_unused → 이 파일
-- =====================================================================

alter table public.chat_messages add column if not exists conversation_id uuid;

create index if not exists chat_messages_user_conv_idx
  on public.chat_messages (user_id, conversation_id, id);

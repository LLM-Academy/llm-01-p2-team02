-- =====================================================================
-- 한결 페르소나 결제내역(hangyeol_transactions)에 19개 업종(category_key)을 붙이는 뷰
--   hangyeol_transactions_categorized : 원래 열 전부 + category_key / category_label / category_source
--
-- 업종을 정하는 순서
--   1) 우리 가맹점(merchants)과 연결된 결제(merchant_id 있음) -> 가맹점 DB 의 category_key 를 그대로 쓴다. (category_source = 'merchant')
--   2) 연결이 없는 결제(백화점·대형마트·영화관 등 온통대전 가맹점이 아닌 곳) -> sub_type, 없으면 group 으로 정한다. (category_source = 'rule')
--      백화점 -> fashion / 대형마트 -> mart / 영화관 -> culture / 카페 -> cafe ...
--   이렇게 하면 롯데백화점·이마트·롯데시네마·스타벅스가 '기타'로 떨어지지 않는다.
--
-- 보안: security_invoker 라서 원래 표(hangyeol_transactions)의 읽기 규칙을 그대로 따른다.
-- 실행 순서: merchant_taxonomy -> 이 파일 (SQL Editor 에서 실행)
-- =====================================================================
create or replace view public.hangyeol_transactions_categorized with (security_invoker = true) as
select
  t.*,
  c.key       as category_key,
  c.label_ko  as category_label,
  case when m.category_key is not null then 'merchant' else 'rule' end as category_source
from public.hangyeol_transactions t
left join public.merchants m on m.id = t.merchant_id
join public.merchant_categories c on c.key = coalesce(
  m.category_key,
  case
    when t.sub_type like '%백화점%'                       then 'fashion'
    when t.sub_type like '%대형마트%'                     then 'mart'
    when t.sub_type like '%영화관%'                       then 'culture'
    when t.sub_type like '%커피%' or t.sub_type like '%베이커리%' then 'cafe'
    else case t."group"
      when '카페'        then 'cafe'
      when '식사'        then 'restaurant'
      when '데이트 외식' then 'restaurant'
      when '장보기'      then 'mart'
      when '미용'        then 'beauty'
      when '세탁'        then 'beauty'
      when '영화'        then 'culture'
      when '쇼핑'        then 'fashion'
      else 'etc'
    end
  end
);

comment on view public.hangyeol_transactions_categorized is '한결 결제내역 + 19개 업종. 가맹점 연결이 있으면 그 업종, 없으면 sub_type/group 규칙으로 정한다.';

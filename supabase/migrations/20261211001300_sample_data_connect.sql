-- =====================================================================
-- 시연용 예시 결제 내역 연결 (금융 연동 전)
--   * 예시 페르소나 '한결'의 결제 내역(public.hangyeol_transactions)을
--     로그인한 사용자(익명 로그인 포함)의 결제 내역(public.transactions)으로 복사한다.
--   * 결제수단에 따라 기관을 나눈다: 온통대전 → '온통대전', 신용카드 → '신용카드(예시)'.
--     소비 분석(spending_analysis)은 이 기관 종류로 온통대전 결제인지 판단한다.
--   * 오늘 이후 날짜의 행은 넣지 않는다. 날이 지나 다시 부르면 그만큼 더 들어간다.
--   * 다시 불러도 안전하다: 이 사용자의 예시 내역(is_sample)을 지우고 새로 넣는다.
--
-- 화면에서 부르는 법 (supabase-js):
--   await supabase.rpc('load_sample_transactions')   // 예시 내역 넣기 → 결과 요약 jsonb
--   await supabase.rpc('clear_sample_transactions')  // 예시 내역과 예시 연결 지우기
--
-- 실행 순서: init_schema → merchant_taxonomy → spending_analysis → 이 파일
-- =====================================================================

insert into public.institutions (name, type) values
  ('온통대전', 'onnuri_daejeon'),
  ('신용카드(예시)', 'card')
on conflict (name) do nothing;

-- 가맹점 표에 없는 가게(백화점·대형마트·영화관 등)의 19개 업종.
-- 팀 뷰 hangyeol_transactions_categorized(20261211000200_hangyeol_category.sql)와 같은 규칙
create or replace function public.sample_category_key(p_sub_type text, p_group text)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_sub_type like '%백화점%'   then 'fashion'
    when p_sub_type like '%대형마트%' then 'mart'
    when p_sub_type like '%영화관%'   then 'culture'
    when p_sub_type like '%커피%' or p_sub_type like '%베이커리%' then 'cafe'
    else case p_group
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
$$;

-- 예시 내역의 업종 묶음 → 결제내역 6분류
create or replace function public.sample_group_category(p_group text)
returns public.spend_category
language sql immutable
set search_path = ''
as $$
  select case p_group
    when '카페'        then 'cafe'
    when '식사'        then 'food'
    when '배달'        then 'food'
    when '데이트 외식' then 'food'
    when '장보기'      then 'living'
    when '세탁'        then 'living'
    when '미용'        then 'living'
    when '영화'        then 'culture'
    when '쇼핑'        then 'shopping'
    else 'other'
  end::public.spend_category
$$;

create or replace function public.load_sample_transactions()
returns jsonb
language plpgsql
security definer             -- 사용자는 연결·내역 표에 직접 쓸 수 없어서 함수가 대신 쓴다
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_ontong    bigint;        -- 이 사용자의 '온통대전' 연결 id
  v_card      bigint;        -- 이 사용자의 '신용카드(예시)' 연결 id
  v_inserted  int;
  v_future    int;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;

  insert into public.user_connections (user_id, institution_id)
  select v_uid, i.id from public.institutions i
  where i.name in ('온통대전', '신용카드(예시)')
  on conflict (user_id, institution_id) do nothing;

  select c.id into v_ontong from public.user_connections c
    join public.institutions i on i.id = c.institution_id
    where c.user_id = v_uid and i.name = '온통대전';
  select c.id into v_card from public.user_connections c
    join public.institutions i on i.id = c.institution_id
    where c.user_id = v_uid and i.name = '신용카드(예시)';
  if v_ontong is null or v_card is null then
    raise exception '예시 기관이 없습니다. 이 파일의 institutions 입력을 먼저 실행해 주세요.';
  end if;

  delete from public.transactions where user_id = v_uid and is_sample;

  insert into public.transactions
    (user_id, connection_id, merchant_id, merchant_name, industry, category, category_key, amount_krw, paid_at, is_sample)
  select
    v_uid,
    case when h.pay_method = '온통대전' then v_ontong else v_card end,
    m.id,                                         -- 가맹점 표에 없는 가게(비가맹점)는 null
    h.merchant_name,
    coalesce(nullif(h.sub_type, ''), h."group", '기타'),
    public.sample_group_category(h."group"),
    coalesce(m.category_key, public.sample_category_key(h.sub_type, h."group")),
    h.amount,
    h.approved_at,
    true
  from public.hangyeol_transactions h
  left join public.merchants m on m.id = h.merchant_id
  where h.approved_at <= now()
    and h.amount > 0;
  get diagnostics v_inserted = row_count;

  select count(*) into v_future from public.hangyeol_transactions h where h.approved_at > now();

  return (
    select jsonb_build_object(
      'inserted', v_inserted,
      'skipped_future', v_future,
      'ontong_count', count(*) filter (where t.connection_id = v_ontong),
      'card_count',   count(*) filter (where t.connection_id = v_card),
      'from', min(t.paid_at at time zone 'Asia/Seoul')::date,
      'to',   max(t.paid_at at time zone 'Asia/Seoul')::date
    )
    from public.transactions t
    where t.user_id = v_uid and t.is_sample
  );
end $$;

create or replace function public.clear_sample_transactions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_deleted int;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;

  delete from public.transactions where user_id = v_uid and is_sample;
  get diagnostics v_deleted = row_count;

  -- 예시 연결은 남은 실제 내역이 없을 때만 지운다
  delete from public.user_connections c
  using public.institutions i
  where i.id = c.institution_id
    and c.user_id = v_uid
    and i.name in ('온통대전', '신용카드(예시)')
    and not exists (select 1 from public.transactions t where t.connection_id = c.id);

  return jsonb_build_object('deleted', v_deleted);
end $$;

revoke all on function public.load_sample_transactions()  from public, anon;
revoke all on function public.clear_sample_transactions() from public, anon;
grant execute on function public.load_sample_transactions()  to authenticated;
grant execute on function public.clear_sample_transactions() to authenticated;

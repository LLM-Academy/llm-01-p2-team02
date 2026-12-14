-- =====================================================================
-- 내 소비 취향 요약 (AI 비서의 '내 취향 맞춤 추천'용)
--
--   select public.my_spending_preferences();      -- 최근 90일
--   select public.my_spending_preferences(60);    -- 최근 60일
--
-- * 로그인한 사용자 본인 결제내역만 읽는다(security invoker + transactions RLS).
-- * 업종·세부 종류는 팀 데이터를 그대로 읽기만 한다:
--     가맹점이면 merchants.category_key / sub_type / is_franchise / gu / dong
--     가맹점이 아니면 transactions.category_key 와 industry(예: '커피(프랜차이즈 직영)' → 세부 종류 '커피', 프랜차이즈)
-- * 기간: 마지막 결제일에서 p_days 일 전까지. '한 달 평균'은 그 기간 일수로 나눠 30.4일 기준으로 맞춘다.
-- 실행 순서: spending_analysis → 이 파일
-- =====================================================================

create or replace function public.my_spending_preferences(p_days int default 90)
returns jsonb
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_last   timestamptz;
  v_from   timestamptz;
  v_days   numeric;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;

  select max(t.paid_at) into v_last
  from public.transactions t
  where t.user_id = v_uid and t.amount_krw > 0;

  if v_last is null then
    return jsonb_build_object('has_data', false, 'message', '결제 내역이 없어요.');
  end if;

  v_from := v_last - make_interval(days => least(greatest(coalesce(p_days, 90), 14), 365));
  v_days := greatest(1, extract(epoch from (v_last - v_from)) / 86400.0);

  with
  tx as materialized (
    select
      t.paid_at,
      t.amount_krw as amount,
      t.merchant_name,
      t.merchant_id,
      coalesce(t.merchant_id::text, regexp_replace(t.merchant_name, '[[:space:],]', '', 'g')) as merchant_key,
      coalesce(m.category_key, t.category_key) as category_key,
      case when m.id is not null then m.sub_type                    -- 가맹점: 팀 데이터의 세부 종류(없으면 비움)
           else nullif(trim(regexp_replace(t.industry, '\s*\(.*\)\s*$', '')), '') end as sub_type,
      coalesce(m.is_franchise, t.industry like '%프랜차이즈%') as is_franchise,
      coalesce(m.is_onnuri, false) as is_member,
      coalesce(m.is_good_price, false) as is_good_price,
      m.gu, m.dong,
      coalesce(i.type = 'onnuri_daejeon', false) as is_ontong,
      t.order_app is not null as is_delivery_app,
      case
        when extract(hour from t.paid_at at time zone 'Asia/Seoul') between 6 and 10  then '아침'
        when extract(hour from t.paid_at at time zone 'Asia/Seoul') between 11 and 13 then '점심'
        when extract(hour from t.paid_at at time zone 'Asia/Seoul') between 14 and 16 then '오후'
        when extract(hour from t.paid_at at time zone 'Asia/Seoul') between 17 and 20 then '저녁'
        else '밤'
      end as time_slot
    from public.transactions t
    left join public.user_connections c on c.id = t.connection_id
    left join public.institutions i     on i.id = c.institution_id
    left join public.merchants m        on m.id = t.merchant_id
    where t.user_id = v_uid
      and t.amount_krw > 0
      and t.paid_at > v_from and t.paid_at <= v_last
  ),
  tot as (select count(*) as cnt, sum(amount) as amt from tx),

  -- 주 생활 동네: 가맹점 결제의 동(가맹점이 아닌 곳은 주소를 몰라 뺀다)
  area as (
    select gu, dong, count(*) as cnt
    from tx where dong is not null
    group by gu, dong
  ),

  -- 시간대별로 주로 있는 동네(예: 점심은 회사 근처 둔산동, 저녁은 집 근처 도마동)
  slot_area as (
    select distinct on (time_slot) time_slot, gu, dong, count(*) as cnt
    from tx where dong is not null
    group by time_slot, gu, dong
    order by time_slot, count(*) desc
  ),

  -- 세부 종류별 습관
  kinds as (
    select category_key, sub_type, count(*) as cnt, sum(amount) as amt,
           round(avg(amount)) as avg_amt,
           round(100.0 * count(*) filter (where is_franchise) / count(*), 0) as franchise_pct,
           mode() within group (order by time_slot) as usual_time
    from tx
    group by category_key, sub_type
  ),

  -- 자주 가는 가게(기간 안 3번 이상)
  fav as (
    select merchant_key,
           max(merchant_name) as merchant_name,
           max(merchant_id) as merchant_id,
           bool_or(is_member) as is_member,
           bool_or(is_good_price) as is_good_price,
           bool_or(is_franchise) as is_franchise,
           bool_or(is_delivery_app) as via_delivery_app,
           mode() within group (order by category_key) as category_key,
           mode() within group (order by sub_type) as sub_type,
           max(gu) as gu, max(dong) as dong,
           count(*) as cnt, sum(amount) as amt, round(avg(amount)) as avg_amt,
           sum(amount) filter (where not is_ontong) as not_ontong_amt,
           count(*) filter (where is_ontong) as ontong_cnt,
           mode() within group (order by time_slot) as usual_time
    from tx
    group by merchant_key
    having count(*) >= 3
  )

  select jsonb_build_object(
    'has_data', true,
    'period', jsonb_build_object(
      'from', to_char(v_from at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
      'to',   to_char(v_last at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
      'days', round(v_days)
    ),
    'payment_count', tot.cnt,
    'monthly_spend_krw', round(tot.amt * 30.4 / v_days),
    'home_area', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'gu', gu, 'dong', dong, 'count', cnt,
        'share_percent', round(100.0 * cnt / (select sum(cnt) from area), 1)
      ) order by cnt desc), '[]'::jsonb)
      from (select * from area order by cnt desc limit 3) a
    ),
    'area_by_time', (
      select coalesce(jsonb_agg(jsonb_build_object('slot', time_slot, 'gu', gu, 'dong', dong) order by time_slot), '[]'::jsonb)
      from slot_area
    ),
    'franchise_share_percent', (select round(100.0 * count(*) filter (where is_franchise) / nullif(count(*), 0), 1) from tx),
    'time_pattern', (
      select coalesce(jsonb_agg(jsonb_build_object('slot', time_slot, 'count', n) order by n desc), '[]'::jsonb)
      from (select time_slot, count(*) as n from tx group by time_slot) s
    ),
    'favorite_kinds', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'category_key', k.category_key,
        'category_label', (select mc.label_ko from public.merchant_categories mc where mc.key = k.category_key),
        'sub_type', k.sub_type,
        'visits_per_month', round(k.cnt * 30.4 / v_days, 1),
        'avg_amount_krw', k.avg_amt,
        'monthly_spend_krw', round(k.amt * 30.4 / v_days),
        'share_percent', round(100.0 * k.amt / nullif(tot.amt, 0), 1),
        'franchise_percent', k.franchise_pct,
        'usual_time', k.usual_time
      ) order by k.amt desc), '[]'::jsonb)
      from (select * from kinds order by amt desc limit 6) k
    ),
    'favorite_places', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'merchant_name', f.merchant_name,
        'merchant_id', f.merchant_id,
        'is_ontong_merchant', f.is_member,
        'is_good_price', f.is_good_price,
        'is_franchise', f.is_franchise,
        'via_delivery_app', f.via_delivery_app,
        'category_key', f.category_key,
        'category_label', (select mc.label_ko from public.merchant_categories mc where mc.key = f.category_key),
        'sub_type', f.sub_type,
        'gu', f.gu, 'dong', f.dong,
        -- 주소를 모르는 가게(비가맹점)는 그 가게에 주로 가는 시간대의 동네로 추정
        'likely_gu',   coalesce(f.gu,   (select sa.gu   from slot_area sa where sa.time_slot = f.usual_time)),
        'likely_dong', coalesce(f.dong, (select sa.dong from slot_area sa where sa.time_slot = f.usual_time)),
        'visits_per_month', round(f.cnt * 30.4 / v_days, 1),
        'avg_amount_krw', f.avg_amt,
        'monthly_spend_krw', round(f.amt * 30.4 / v_days),
        'monthly_not_ontong_krw', round(coalesce(f.not_ontong_amt, 0) * 30.4 / v_days),
        'ontong_share_percent', round(100.0 * f.ontong_cnt / f.cnt, 0),
        'usual_time', f.usual_time
      ) order by f.amt desc), '[]'::jsonb)
      from (select * from fav order by amt desc limit 8) f
    ),
    'notes', jsonb_build_array(
      '한 달 값은 기간 일수로 나눠 30.4일 기준으로 맞춘 평균',
      '가맹점이 아닌 곳은 주소를 몰라 주 생활 동네 계산에서 빼고, 그 가게에 주로 가는 시간대의 동네로 위치를 추정(likely_dong)'
    )
  )
  into v_result
  from tot;

  return v_result;
end $$;

comment on function public.my_spending_preferences is
  '로그인한 사용자의 소비 취향 요약(주 생활 동네·세부 종류별 습관·자주 가는 가게·프랜차이즈 비율·시간대). 업종은 팀 데이터 그대로. jsonb 반환.';

revoke all on function public.my_spending_preferences(int) from public, anon;
grant execute on function public.my_spending_preferences(int) to authenticated, service_role;

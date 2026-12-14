-- =====================================================================
-- 원본 더미 데이터를 복사하지 않고 바로 분석하기 + 결제 한 건마다 캐시백을 서버에서 계산하기
--
-- 1) payment_rows(): 분석할 결제의 단일 입구
--    * 로그인한 사용자의 '실제' 결제 내역(transactions, is_sample=false)이 있으면 그것을,
--    * 없으면 원본 더미 데이터 hangyeol_transactions(오늘까지)를 그대로 읽는다. 사용자별 복사본을 만들지 않는다.
--    * 원본은 읽기만 한다.
-- 2) spending_rows / my_spending_preferences 가 payment_rows() 를 읽게 바꾼다(결과 열은 그대로).
-- 3) load_sample_transactions 는 더 이상 복사하지 않는다(예전 앱 호환용으로 이름만 남김).
-- 4) cashback_by_payment(): 결제 한 건마다 받은·놓친 캐시백. 앱 화면과 AI 비서(spending_analysis)가 같은 계산을 쓴다.
--    cashback_month 는 이 함수의 합계.
--
-- 계산 방식(팀 더미 데이터의 cashback_received / cashback_missed 와 같은 방식)
--   * 달마다 결제 시각 순서(같으면 금액 작은 것 먼저). 요율·월 한도는 결제한 날의 규칙(cashback_rules).
--   * 받은: 온통대전 결제를 차례로 그날 월 한도까지, 결제마다 반올림.
--   * 놓친: 가맹점 결제를 모두 온통대전으로 냈다고 보고 한도를 채운 금액 × 요율(반올림)을 카드 결제에 둔다.
--     뒤의 온통대전 결제가 앞선 카드 결제 때문에 한도 밖으로 밀리면 그만큼 바로 앞 카드 결제들의 놓친 값에서 뺀다.
--   * 가맹점이 아닌 곳은 0원.
-- 실행 순서: spending_analysis → spending_preferences → 이 파일
-- =====================================================================

create or replace function public.payment_rows()
returns table (
  ref text, paid_at timestamptz, amount int, merchant_id bigint, merchant_name text,
  category_key text, industry text, order_app text, is_ontong boolean, is_sample boolean
)
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;

  if exists (select 1 from public.transactions t where t.user_id = v_uid and not t.is_sample) then
    return query
      select t.id::text, t.paid_at, t.amount_krw, t.merchant_id, t.merchant_name,
             t.category_key, t.industry, t.order_app,
             coalesce(i.type = 'onnuri_daejeon', false), false
      from public.transactions t
      left join public.user_connections c on c.id = t.connection_id
      left join public.institutions i     on i.id = c.institution_id
      where t.user_id = v_uid and not t.is_sample;
  else
    -- 원본 더미 데이터(한결). 업종은 팀원 뷰에서, 나머지는 원본 표에서 그대로
    return query
      select h.tx_id, h.approved_at, h.amount, h.merchant_id, h.merchant_name,
             v.category_key, coalesce(nullif(h.sub_type, ''), h."group", '기타'), h.order_app,
             h.pay_method = '온통대전', true
      from public.hangyeol_transactions h
      left join public.hangyeol_transactions_categorized v on v.tx_id = h.tx_id
      where h.approved_at <= now();
  end if;
end $$;

comment on function public.payment_rows is
  '분석할 결제: 사용자의 실제 결제 내역이 있으면 그것, 없으면 원본 더미 데이터(hangyeol_transactions, 오늘까지). 복사본을 만들지 않음.';

-- 소비 분석이 읽는 결제(결과 열은 그대로)
create or replace function public.spending_rows()
returns table (
  paid_at timestamptz, month date, amount int,
  merchant_name text, merchant_key text, category_key text, is_delivery_app boolean,
  is_ontong boolean, is_member boolean, is_good_price boolean, is_sample boolean
)
language sql stable
security invoker
set search_path = ''
as $$
  select
    p.paid_at,
    date_trunc('month', p.paid_at at time zone 'Asia/Seoul')::date,
    p.amount,
    p.merchant_name,
    coalesce(p.merchant_id::text, regexp_replace(p.merchant_name, '[[:space:],]', '', 'g')),
    coalesce(m.category_key, p.category_key),
    p.order_app is not null,
    p.is_ontong,
    coalesce(m.is_onnuri, false),
    coalesce(m.is_good_price, false),
    p.is_sample
  from public.payment_rows() p
  left join public.merchants m on m.id = p.merchant_id
  where p.amount > 0
$$;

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

  select max(p.paid_at) into v_last
  from public.payment_rows() p
  where p.amount > 0;

  if v_last is null then
    return jsonb_build_object('has_data', false, 'message', '결제 내역이 없어요.');
  end if;

  v_from := v_last - make_interval(days => least(greatest(coalesce(p_days, 90), 14), 365));
  v_days := greatest(1, extract(epoch from (v_last - v_from)) / 86400.0);

  with
  tx as materialized (
    select
      p.paid_at,
      p.amount,
      p.merchant_name,
      p.merchant_id,
      coalesce(p.merchant_id::text, regexp_replace(p.merchant_name, '[[:space:],]', '', 'g')) as merchant_key,
      coalesce(m.category_key, p.category_key) as category_key,
      case when m.id is not null then m.sub_type                    -- 가맹점: 팀 데이터의 세부 종류(없으면 비움)
           else nullif(trim(regexp_replace(p.industry, '\s*\(.*\)\s*$', '')), '') end as sub_type,
      coalesce(m.is_franchise, p.industry like '%프랜차이즈%') as is_franchise,
      coalesce(m.is_onnuri, false) as is_member,
      coalesce(m.is_good_price, false) as is_good_price,
      m.gu, m.dong,
      p.is_ontong,
      p.order_app is not null as is_delivery_app,
      case
        when extract(hour from p.paid_at at time zone 'Asia/Seoul') between 6 and 10  then '아침'
        when extract(hour from p.paid_at at time zone 'Asia/Seoul') between 11 and 13 then '점심'
        when extract(hour from p.paid_at at time zone 'Asia/Seoul') between 14 and 16 then '오후'
        when extract(hour from p.paid_at at time zone 'Asia/Seoul') between 17 and 20 then '저녁'
        else '밤'
      end as time_slot
    from public.payment_rows() p
    left join public.merchants m on m.id = p.merchant_id
    where p.amount > 0
      and p.paid_at > v_from and p.paid_at <= v_last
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

create or replace function public.cashback_by_payment(
  p_month   date default null,                 -- 그 달의 아무 날짜. null 이면 모든 달
  p_segment public.user_segment default null   -- null 이면 프로필의 segment, 없으면 일반 시민
)
returns table (
  ref text, month date, paid_at timestamptz, amount int,
  is_ontong boolean, is_member boolean, rate numeric, limit_used int, earned int, missed int
)
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_seg     public.user_segment;
  r         record;
  v_month   date := null;
  v_on      numeric;   -- 그달 실제 온통대전 결제로 채운 한도
  v_all     numeric;   -- 그달 모두 온통대전으로 냈다고 볼 때 채운 한도
  v_lim     numeric;
  v_rate    numeric;
  v_ifall   numeric;
  v_real    numeric;
  v_cut     numeric;
  v_take    numeric;
  refs      text[]        := '{}';
  months    date[]        := '{}';
  ats       timestamptz[] := '{}';
  amts      int[]         := '{}';
  ons       boolean[]     := '{}';
  mems      boolean[]     := '{}';
  rates     numeric[]     := '{}';
  useds     int[]         := '{}';
  earns     int[]         := '{}';
  misses    int[]         := '{}';
  cards     int[]         := '{}';   -- 그달 카드 결제의 배열 위치(뒤에서부터 놓친 값을 뺀다)
  n         int := 0;
  i         int;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;
  v_seg := coalesce(p_segment, (select pr.segment from public.profiles pr where pr.id = v_uid), 'citizen');

  for r in
    select p.ref as pref, p.paid_at as pat, p.amount as amt,
           date_trunc('month', p.paid_at at time zone 'Asia/Seoul')::date as m,
           p.is_ontong as on_pay,
           coalesce(mm.is_onnuri, false) as mem,
           coalesce(mm.is_good_price, false) as good,
           p.order_app is not null as deliv
    from public.payment_rows() p
    left join public.merchants mm on mm.id = p.merchant_id
    where p.amount > 0
      and (p_month is null or date_trunc('month', p.paid_at at time zone 'Asia/Seoul')::date = date_trunc('month', p_month)::date)
    order by date_trunc('month', p.paid_at at time zone 'Asia/Seoul'), p.paid_at, p.amount, p.ref
  loop
    if v_month is distinct from r.m then
      v_month := r.m; v_on := 0; v_all := 0; cards := '{}';
    end if;
    n := n + 1;
    refs[n] := r.pref; months[n] := r.m; ats[n] := r.pat; amts[n] := r.amt;
    ons[n] := r.on_pay; mems[n] := r.mem; rates[n] := 0; useds[n] := 0; earns[n] := 0; misses[n] := 0;
    continue when not r.mem;

    v_lim  := coalesce((public.cashback_rule_at(r.pat)).monthly_limit_krw, 0);
    v_rate := coalesce(public.cashback_rate_percent(r.pat, v_seg, r.good, r.deliv), 0);
    rates[n] := v_rate;

    v_ifall := greatest(0, least(r.amt, v_lim - v_all));
    v_all := v_all + v_ifall;

    if not r.on_pay then
      misses[n] := round(v_ifall * v_rate / 100);
      cards := cards || n;
      continue;
    end if;

    v_real := greatest(0, least(r.amt, v_lim - v_on));
    v_on := v_on + v_real;
    useds[n] := v_real;
    earns[n] := round(v_real * v_rate / 100);

    v_cut := earns[n] - round(v_ifall * v_rate / 100);
    i := coalesce(array_length(cards, 1), 0);
    while i >= 1 and v_cut > 0 loop
      v_take := least(misses[cards[i]], v_cut);
      misses[cards[i]] := misses[cards[i]] - v_take;
      v_cut := v_cut - v_take;
      i := i - 1;
    end loop;
  end loop;

  for i in 1..n loop
    ref := refs[i]; month := months[i]; paid_at := ats[i]; amount := amts[i];
    is_ontong := ons[i]; is_member := mems[i]; rate := rates[i]; limit_used := useds[i];
    earned := earns[i]; missed := misses[i];
    return next;
  end loop;
end $$;

comment on function public.cashback_by_payment is
  '결제 한 건마다 받은·놓친 캐시백(ref = 원본 결제 id). 앱 화면과 AI 비서(spending_analysis)가 같은 계산을 쓴다.';

-- 한 달 합계: 결제마다 계산한 값을 더한다
create or replace function public.cashback_month(p_month date, p_segment public.user_segment)
returns table (ontong_used bigint, earned bigint, missed_payment bigint, missed bigint)
language sql stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(b.limit_used), 0)::bigint,
    coalesce(sum(b.earned), 0)::bigint,
    coalesce(sum(b.amount) filter (where b.is_member and not b.is_ontong), 0)::bigint,
    coalesce(sum(b.missed), 0)::bigint
  from public.cashback_by_payment(p_month, p_segment) b
$$;


-- 예전 방식(사용자마다 원본을 transactions 에 복사)은 쓰지 않는다.
-- 예전 앱 코드가 불러도 오류 없이 넘어가도록 이름은 남기고, 아무것도 복사하지 않는다.
create or replace function public.load_sample_transactions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'inserted', 0,
    'message', '복사하지 않아요. 소비 분석은 원본 더미 데이터(hangyeol_transactions)를 바로 읽어요.'
  );
end $$;

revoke all on function public.payment_rows() from public, anon;
grant execute on function public.payment_rows() to authenticated, service_role;
revoke all on function public.cashback_by_payment(date, public.user_segment) from public, anon;
grant execute on function public.cashback_by_payment(date, public.user_segment) to authenticated, service_role;
revoke all on function public.cashback_month(date, public.user_segment) from public, anon;
grant execute on function public.cashback_month(date, public.user_segment) to authenticated, service_role;

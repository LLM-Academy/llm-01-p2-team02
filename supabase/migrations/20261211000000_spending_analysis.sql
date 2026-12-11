-- =====================================================================
-- 소비 패턴 분석 (홈 요약 · 소비 분석 화면 · 월간 리포트 · AI 비서가 함께 쓰는 집계)
--
--   select public.spending_analysis();                 -- 기본 달(결제 15건 이상인 가장 최근 달)
--   select public.spending_analysis('2026-11-01');     -- 특정 달
--   select public.spending_analysis(null, 'youth');    -- 사용자 유형을 바꿔서 계산(시연용)
--
-- 프론트: supabase.rpc('spending_analysis', { p_month: '2026-11-01' })
--
-- * 로그인한 사용자 본인 결제내역만 읽는다(security invoker + transactions RLS).
-- * '온통대전으로 결제' = 연결 기관 종류가 onnuri_daejeon 인 결제.
-- * '가맹점 결제' = merchants.is_onnuri 인 가게에서의 결제. merchant_id 가 없으면 비가맹점으로 본다.
-- * 캐시백 규칙은 public.cashback_rules 표 하나에서 읽는다(아래). 규칙이 바뀌면 표에 행을 추가한다.
--   우대 요율이 겹치면 가장 높은 요율 하나만 적용(대전시 확인 전 가정).
-- * 모든 금액은 '예상'이다. 예시 데이터(is_sample)면 화면에 '예시 데이터'를 표시한다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 캐시백 규칙 표 (규칙의 단일 원본)
--   요율·한도가 바뀌면 이 표에 행을 추가한다. 코드·함수는 이 표를 읽는다.
--   AI 비서(Edge Function)도 이 표를 읽고, 읽지 못할 때만 코드에 넣어 둔 예비 값을 쓴다.
--   status: active(적용 중) / pending(자동 확인으로 찾은 후보, 사람이 확인 전) / retired(폐기)
--   confidence: official(대전시·온통대전 공식 글) / news(기사) / plan(팀 기획서만, 원문 미확인)
-- ---------------------------------------------------------------------
create table if not exists public.cashback_rules (
  id                text primary key,                       -- 보통 시작일 'YYYY-MM-DD'
  valid_from        date not null,
  valid_to          date not null,
  rate_citizen      numeric(4,1) not null,                  -- %
  rate_youth        numeric(4,1) not null,
  rate_welfare      numeric(4,1) not null,
  rate_good_price   numeric(4,1) not null default 0,        -- 착한가격업소
  monthly_limit_krw int not null,
  limit_basis       text not null default 'charge' check (limit_basis in ('charge', 'payment')),
  confidence        text not null check (confidence in ('official', 'news', 'plan')),
  sources           text[] not null default '{}',
  note              text,
  status            text not null default 'active' check (status in ('active', 'pending', 'retired')),
  verified_at       date not null,
  reviewed_by       text,                                   -- 후보를 적용·거절한 사람(슬랙 이름 등)
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  check (valid_from <= valid_to)
);
create index if not exists cashback_rules_active_idx on public.cashback_rules (valid_from desc) where status = 'active';

alter table public.cashback_rules enable row level security;
drop policy if exists "read active cashback rules" on public.cashback_rules;
create policy "read active cashback rules" on public.cashback_rules
  for select to anon, authenticated using (status = 'active');
-- 쓰기 정책 없음: 관리자(SQL Editor)나 서버(service_role)만 고친다.

insert into public.cashback_rules
  (id, valid_from, valid_to, rate_citizen, rate_youth, rate_welfare, rate_good_price, monthly_limit_krw, confidence, sources, note, verified_at)
values
  ('2026-07-01', '2026-07-01', '2026-08-31', 0, 0, 0, 0, 300000, 'plan',
   '{docs/ontong-assistant/02_planning_doc.md}',
   '재정 문제로 캐시백 일시 중단(팀 기획서 기준, 공식 글 미확인)', '2026-12-11'),
  ('2026-09-01', '2026-09-01', '2026-09-30', 15, 15, 15, 15, 300000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1523074468}',
   '대전시 2026-09-21 글: 기본 캐시백은 월 충전한도 30만 원 10%, 9월 한 달 15%', '2026-12-11'),
  ('2026-10-01', '2026-10-01', '2026-10-19', 10, 10, 13, 15, 300000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1524207925,https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1523074468}',
   '대전시 2026-10-08 글: 일반 10%, 복지대상자·청년소상공인 가맹점·전통시장·상점가·골목형상점가 최대 13%, 착한가격업소 최대 15%', '2026-12-11'),
  ('2026-10-20', '2026-10-20', '2026-10-28', 10, 10, 13, 15, 500000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1524952642,https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1524207925}',
   '대전시 2026-10-20 글: 10월 20일~31일 월 충전한도 50만 원, 캐시백 10%. 10월 29일부터는 15%로 올라감(11-02 글 그림)', '2026-12-11'),
  ('2026-10-29', '2026-10-29', '2026-10-31', 15, 15, 18, 15, 500000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1525737698,https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1524952642}',
   '대전시 2026-11-02 글 그림: 10월 29일~11월 15일 캐시백 15%. 복지대상자 18%는 같은 글의 ''11월 15일까지 최대 18%''로 판단. 10월 충전한도 50만 원(10-20 글)', '2026-12-11'),
  ('2026-11-01', '2026-11-01', '2026-11-15', 15, 15, 18, 15, 700000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1525737698}',
   '대전시 2026-11-02 글: 11월 15일까지 15%, 복지대상자 최대 18%, 11~12월 월 충전한도 70만 원. 착한가격업소 요율은 언급 없음(15% 유지로 둠)', '2026-12-11'),
  ('2026-11-16', '2026-11-16', '2026-12-31', 13, 13, 16, 15, 700000, 'official',
   '{https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1525737698,https://www.daejeon.go.kr/drh/drhStoryDaejeonView.do?boardId=blog_0001&menuSeq=1479&ntatcSeq=1524952642}',
   '대전시 2026-11-02 글: 11월 16일부터 일반 13%, 복지대상자 16%. 착한가격업소 요율은 언급 없음(15% 유지로 둠)', '2026-12-11')
on conflict (id) do nothing;

comment on table public.cashback_rules is
  '온통대전 캐시백 규칙(기간별 요율·월 한도). 우대가 겹치면 가장 높은 요율 하나만 적용(대전시 확인 전 가정). 복지대상자 우대는 추가 캐시백을 신청해야 받음(온통대전 누리집, 12/31까지 신청).';

-- 그 시점에 적용되는 규칙. 표에 없는 날짜면 가장 최근 규칙을 돌려준다(cashback_rule_known 으로 구분)
create or replace function public.cashback_rule_at(p_at timestamptz)
returns public.cashback_rules
language sql stable
set search_path = ''
as $$
  select r.*
  from public.cashback_rules r
  where r.status = 'active'
  order by ((p_at at time zone 'Asia/Seoul')::date between r.valid_from and r.valid_to) desc,
           r.valid_from desc,     -- 기간이 겹치면 늦게 시작한 규칙이 이긴다
           r.reviewed_at desc nulls last, r.created_at desc
  limit 1
$$;

-- 그 날짜가 규칙 표에 있는 기간인지
create or replace function public.cashback_rule_known(p_at timestamptz)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.cashback_rules r
    where r.status = 'active'
      and (p_at at time zone 'Asia/Seoul')::date between r.valid_from and r.valid_to
  )
$$;

-- 결제 시점·사용자 유형·착한가격업소 여부에 맞는 캐시백 요율(%). 우대가 겹치면 높은 쪽 하나
create or replace function public.cashback_rate_percent(
  p_at         timestamptz,
  p_segment    public.user_segment,
  p_good_price boolean default false
) returns numeric
language sql stable
set search_path = ''
as $$
  select greatest(
    case p_segment when 'welfare' then r.rate_welfare when 'youth' then r.rate_youth else r.rate_citizen end,
    case when coalesce(p_good_price, false) then r.rate_good_price else 0 end
  )
  from public.cashback_rule_at(p_at) r
$$;


-- 로그인한 사용자 본인 결제 한 건씩(분석용으로 기관·가맹점 정보를 붙인 것). 취소(음수)는 뺀다
-- 결제내역의 19개 업종 열(팀 DB에는 이미 있음). 새 DB에서도 돌도록 없으면 만든다.
alter table public.transactions add column if not exists category_key text;

create or replace function public.spending_rows()
returns table (
  paid_at timestamptz, month date, amount int, category text,
  merchant_name text, merchant_key text, detail_key text,
  is_ontong boolean, is_member boolean, is_good_price boolean, is_sample boolean
)
language sql stable
security invoker
set search_path = ''
as $$
  select
    t.paid_at,
    date_trunc('month', t.paid_at at time zone 'Asia/Seoul')::date,
    t.amount_krw,
    t.category::text,
    t.merchant_name,
    coalesce(t.merchant_id::text, regexp_replace(t.merchant_name, '[[:space:],]', '', 'g')),
    coalesce(m.category_key, t.category_key),   -- 비가맹점은 내역에 적힌 업종(category_key 열, 팀 DB에 있음)
    coalesce(i.type = 'onnuri_daejeon', false),
    coalesce(m.is_onnuri, false),
    coalesce(m.is_good_price, false),
    t.is_sample
  from public.transactions t
  left join public.user_connections c on c.id = t.connection_id
  left join public.institutions i     on i.id = c.institution_id
  left join public.merchants m        on m.id = t.merchant_id
  where t.user_id = (select auth.uid())
    and t.amount_krw > 0
$$;

create or replace function public.spending_analysis(
  p_month     date default null,                -- 그 달의 아무 날짜. null 이면 기본 달
  p_user_type public.user_segment default null  -- null 이면 프로필의 segment, 그것도 없으면 일반 시민
) returns jsonb
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  v_uid          uuid := auth.uid();
  v_segment      public.user_segment;
  v_months       text[];
  v_month        date;
  v_month_end    date;
  v_limit        int;             -- 월 한도(그달 말일 규칙 기준)
  v_rule         public.cashback_rules;
  v_month_start_at timestamptz;   -- 그달 1일 0시(한국 시간)
  v_month_last_at  timestamptz;   -- 그달 마지막 순간(한국 시간)
  v_result       jsonb;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다' using errcode = '28000';
  end if;

  v_segment := coalesce(
    p_user_type,
    (select p.segment from public.profiles p where p.id = v_uid),
    'citizen'
  );

  select array_agg(to_char(x.month, 'YYYY-MM') order by x.month desc)
    into v_months
  from (select distinct r.month from public.spending_rows() r) x;

  if v_months is null then
    return jsonb_build_object(
      'has_data', false,
      'user_type', v_segment,
      'message', '연결된 결제 내역이 없어요. 카드·계좌를 연결하면 소비 분석을 볼 수 있어요.'
    );
  end if;

  if p_month is not null then
    v_month := date_trunc('month', p_month)::date;
  else
    -- 이번 달 결제가 적으면(월초) 지난달을 기본으로: 15건 이상인 가장 최근 달, 없으면 가장 최근 달
    select coalesce(
      (select r.month from public.spending_rows() r group by r.month having count(*) >= 15 order by r.month desc limit 1),
      (select max(r.month) from public.spending_rows() r)
    ) into v_month;
  end if;
  v_month_end := (v_month + interval '1 month')::date;
  -- 그달 규칙(지난달이면 말일, 이번 달이면 오늘 기준)
  v_month_start_at := v_month::timestamp at time zone 'Asia/Seoul';
  v_month_last_at  := (v_month_end::timestamp at time zone 'Asia/Seoul') - interval '1 second';
  v_rule  := public.cashback_rule_at(least(now(), v_month_last_at));
  v_limit := coalesce(v_rule.monthly_limit_krw, 0);

  with
  tx as materialized (select * from public.spending_rows()),
  cur as (select * from tx where month = v_month),
  prev as (select * from tx where month = (v_month - interval '1 month')::date),
  tot as (
    select coalesce(sum(amount), 0)::bigint as total, count(*) as cnt,
           coalesce(sum(amount) filter (where is_ontong), 0)::bigint as ontong_amt,
           count(*) filter (where is_ontong) as ontong_cnt,
           coalesce(bool_or(is_sample), false) as is_sample
    from cur
  ),
  prev_tot as (select coalesce(sum(amount), 0)::bigint as total, count(*) as cnt from prev),

  -- 카테고리(음식·카페·문화·쇼핑·생활·기타)
  cat_labels(key, label, ord) as (
    values ('food','음식',1), ('cafe','카페',2), ('culture','문화',3),
           ('shopping','쇼핑',4), ('living','생활',5), ('other','기타',6)
  ),
  by_cat as (
    select l.key, l.label, l.ord,
           coalesce((select sum(c.amount) from cur c where c.category = l.key), 0)::bigint as total,
           (select count(*) from cur c where c.category = l.key) as cnt,
           coalesce((select sum(p.amount) from prev p where p.category = l.key), 0)::bigint as prev_total
    from cat_labels l
  ),

  -- 가맹점 세부 업종(19개). 가맹점과 연결된 결제만
  by_detail as (
    select c.detail_key as key, mc.label_ko as label, sum(c.amount)::bigint as total, count(*) as cnt
    from cur c
    join public.merchant_categories mc on mc.key = c.detail_key
    group by c.detail_key, mc.label_ko
  ),

  -- 반복 소비: 같은 가게 3번 이상
  repeats as (
    select max(merchant_name) as merchant_name,
           mode() within group (order by category) as category,
           count(*) as cnt, sum(amount)::bigint as total,
           bool_or(is_member) as is_member,
           bool_and(is_ontong) as always_ontong
    from cur
    group by merchant_key
    having count(*) >= 3
  ),

  -- 시간대
  by_time as (
    select b.key, b.label, b.ord,
           coalesce(sum(c.amount), 0)::bigint as total, count(c.amount) as cnt
    from (values ('morning','아침(6~11시)',1), ('lunch','점심(11~14시)',2),
                 ('afternoon','오후(14~17시)',3), ('evening','저녁(17~21시)',4),
                 ('night','밤(21~6시)',5)) b(key, label, ord)
    left join cur c on b.key = case
      when extract(hour from c.paid_at at time zone 'Asia/Seoul') between 6 and 10  then 'morning'
      when extract(hour from c.paid_at at time zone 'Asia/Seoul') between 11 and 13 then 'lunch'
      when extract(hour from c.paid_at at time zone 'Asia/Seoul') between 14 and 16 then 'afternoon'
      when extract(hour from c.paid_at at time zone 'Asia/Seoul') between 17 and 20 then 'evening'
      else 'night' end
    group by b.key, b.label, b.ord
  ),

  -- 캐시백: 결제 시점 규칙으로, 시간 순서대로 월 한도를 채운다
  earned_rows as (
    select amount, public.cashback_rate_percent(paid_at, v_segment, is_good_price) as rate,
           coalesce(sum(amount) over (order by paid_at, amount rows between unbounded preceding and 1 preceding), 0) as used_before
    from cur where is_ontong and is_member
  ),
  earned as (
    select coalesce(sum(greatest(0, least(amount, v_limit - used_before))), 0)::bigint as used,
           coalesce(floor(sum(greatest(0, least(amount, v_limit - used_before)) * rate / 100)), 0)::bigint as cashback
    from earned_rows
  ),
  -- 놓친 캐시백: 다른 카드로 온통대전 가맹점에서 결제한 금액. 남은 한도 안에서만 센다
  missed_rows as (
    select amount, public.cashback_rate_percent(paid_at, v_segment, is_good_price) as rate,
           coalesce(sum(amount) over (order by paid_at, amount rows between unbounded preceding and 1 preceding), 0) as before
    from cur where not is_ontong and is_member
  ),
  missed as (
    select coalesce(sum(amount), 0)::bigint as amount,
           coalesce(floor(sum(greatest(0, least(amount, v_limit - (select used from earned) - before)) * rate / 100)), 0)::bigint as cashback
    from missed_rows
  ),
  non_member as (
    select coalesce(sum(amount), 0)::bigint as amount, count(*) as cnt from cur where not is_member
  ),

  -- 최근 6개월 추이
  trend as (
    select to_char(m.month, 'YYYY-MM') as month,
           coalesce(sum(t.amount), 0)::bigint as total,
           coalesce(sum(t.amount) filter (where t.is_ontong), 0)::bigint as ontong
    from generate_series(v_month - interval '5 months', v_month, interval '1 month') m(month)
    left join tx t on t.month = m.month::date
    group by m.month
  )

  select jsonb_build_object(
    'has_data', true,
    'month', to_char(v_month, 'YYYY-MM'),
    'available_months', to_jsonb(v_months),
    'user_type', v_segment,
    'is_sample', tot.is_sample,
    'payment_count', tot.cnt,
    'total_krw', tot.total,
    'prev_month', jsonb_build_object(
      'total_krw', prev_tot.total,
      'payment_count', prev_tot.cnt,
      'change_percent', case when prev_tot.total > 0
        then round((tot.total - prev_tot.total) * 100.0 / prev_tot.total, 1) end
    ),
    'by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'key', key, 'label', label, 'total_krw', total, 'count', cnt,
        'share_percent', case when tot.total > 0 then round(total * 100.0 / tot.total, 1) else 0 end,
        'prev_total_krw', prev_total
      ) order by total desc, ord), '[]'::jsonb)
      from by_cat where total > 0
    ),
    'top_category', (select label from by_cat where total > 0 order by total desc, ord limit 1),
    'by_detail', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'key', key, 'label', label, 'total_krw', total, 'count', cnt
      ) order by total desc), '[]'::jsonb)
      from by_detail
    ),
    'repeats', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'merchant_name', merchant_name, 'category', category, 'count', cnt, 'total_krw', total,
        'is_ontong_merchant', is_member, 'always_paid_with_ontong', always_ontong
      ) order by cnt desc, total desc), '[]'::jsonb)
      from (select * from repeats order by cnt desc, total desc limit 5) r
    ),
    'by_time', (
      select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'total_krw', total, 'count', cnt) order by ord)
      from by_time
    ),
    'ontong', jsonb_build_object(
      'paid_krw', tot.ontong_amt,
      'payment_count', tot.ontong_cnt,
      'share_percent', case when tot.total > 0 then round(tot.ontong_amt * 100.0 / tot.total, 1) else 0 end
    ),
    'cashback', jsonb_build_object(
      'base_rate_percent', public.cashback_rate_percent(least(now(), v_month_last_at), v_segment, false),
      'rule_period', to_char(v_rule.valid_from, 'YYYY-MM-DD') || ' ~ ' || to_char(v_rule.valid_to, 'YYYY-MM-DD'),
      'rule_confidence', v_rule.confidence,
      'limit_basis', v_rule.limit_basis,
      'monthly_limit_krw', v_limit,
      'earned_krw', earned.cashback,
      'used_toward_limit_krw', earned.used,
      'remaining_limit_krw', v_limit - earned.used,
      'missed_krw', missed.cashback,
      'missed_payment_krw', missed.amount,
      'non_member_spend_krw', non_member.amount,
      'non_member_count', non_member.cnt,
      'rule_is_current', public.cashback_rule_known(v_month_start_at)
                          and public.cashback_rule_known(v_month_last_at)
    ),
    'trend', (select jsonb_agg(jsonb_build_object('month', month, 'total_krw', total, 'ontong_krw', ontong) order by month) from trend),
    'notes', jsonb_build_array(
      '캐시백은 예상 금액이며 실제 지급액과 다를 수 있음',
      '온통대전 가맹점에서 온통대전으로 결제해야 캐시백이 붙음',
      '월 한도는 충전 한도인데, 충전한 돈을 그달에 쓴다고 보고 결제 금액으로 계산함'
    ) || case when tot.is_sample then jsonb_build_array('예시 데이터 기준') else '[]'::jsonb end
      || case when not (public.cashback_rule_known(v_month_start_at)
                        and public.cashback_rule_known(v_month_last_at))
              then jsonb_build_array('이 달의 캐시백 규칙을 확인하지 못해 가장 최근 규칙으로 계산함') else '[]'::jsonb end
  )
  into v_result
  from tot, prev_tot, earned, missed, non_member;

  return v_result;
end
$$;

comment on function public.spending_analysis is
  '로그인한 사용자 본인의 월별 소비 분석(카테고리·반복 소비·시간대·온통대전 비율·받은/놓친 캐시백·6개월 추이). jsonb 반환.';

revoke all on function public.spending_analysis(date, public.user_segment) from public, anon;
grant execute on function public.spending_analysis(date, public.user_segment) to authenticated, service_role;
grant execute on function public.cashback_rate_percent(timestamptz, public.user_segment, boolean) to anon, authenticated, service_role;
grant execute on function public.cashback_rule_known(timestamptz) to authenticated, service_role;
grant execute on function public.cashback_rule_at(timestamptz) to anon, authenticated, service_role;
grant select on public.cashback_rules to anon, authenticated;
revoke all on function public.spending_rows() from public, anon;
grant execute on function public.spending_rows() to authenticated, service_role;

-- =====================================================================
-- 대체 가맹점 추천 함수
--   예) 메가커피를 자주 쓰는 사람에게 같은 종류(커피)의 동네 카페를 추천한다.
--
-- 규칙
--   1. 후보: 온통대전 가맹점 중 같은 카테고리. 세부 종류(p_sub_type)가 주어지면 같은 세부 종류만.
--      세부 종류를 모르면(null/빈 값) 카테고리까지만 맞춘다.
--   2. 범위: 사용자 좌표가 있으면 p_max_distance_m 이내('near'),
--            그 밖에는 같은 동('dong') → 같은 구('gu') 순으로 넓힌다.
--   3. 정렬: 프랜차이즈는 제외하지 않고 맨 뒤로 → 범위 순(near → dong → gu)
--            → 거리 가까운 순 → 착한가격업소 먼저.
--   * 사용자 좌표는 저장하지 않고 호출 인자로만 받아 거리 계산에 쓴다.
--   * 좌표가 '대략 위치'(is_location_approx)인 가게는 거리가 수백 m 틀릴 수 있다.
--   * 캐시백 %는 앱 설정값으로 계산하므로 여기서는 is_good_price 만 돌려준다.
-- =====================================================================

create or replace function public.recommend_alternatives(
  p_category        text,
  p_gu              text,
  p_dong            text             default null,
  p_sub_type        text             default null,
  p_lat             double precision default null,
  p_lng             double precision default null,
  p_exclude_id      bigint           default null,
  p_max_distance_m  int              default 2000,
  p_limit           int              default 10
)
returns table (
  id                 bigint,
  name               text,
  address            text,
  gu                 text,
  dong               text,
  category_key       text,
  sub_type           text,
  is_franchise       boolean,
  is_good_price      boolean,
  is_location_approx boolean,
  distance_m         int,
  area_tier          text
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with me as (
    select case
             when p_lat is not null and p_lng is not null
             then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography
           end as pt
  ),
  cand as (
    select
      m.id, m.name, m.address, m.gu, m.dong, m.category_key, m.sub_type,
      m.is_franchise, m.is_good_price, m.is_location_approx,
      case when me.pt is not null and m.location is not null
           then st_distance(m.location, me.pt)::int
      end as dist
    from public.merchants m
    cross join me
    where m.is_onnuri
      and m.is_active
      and m.category_key = p_category
      and (nullif(p_sub_type, '') is null or m.sub_type = p_sub_type)
      and (p_exclude_id is null or m.id <> p_exclude_id)
  ),
  tiered as (
    select c.*,
      case
        when c.dist is not null and c.dist <= p_max_distance_m             then 'near'
        when p_dong is not null and c.gu = p_gu and c.dong = p_dong        then 'dong'
        when c.gu = p_gu                                                   then 'gu'
      end as tier
    from cand c
  )
  select t.id, t.name, t.address, t.gu, t.dong, t.category_key, t.sub_type,
         t.is_franchise, t.is_good_price, t.is_location_approx,
         t.dist as distance_m, t.tier as area_tier
  from tiered t
  where t.tier is not null
  order by
    t.is_franchise,                                              -- 프랜차이즈는 뒤로
    case t.tier when 'near' then 0 when 'dong' then 1 else 2 end,
    t.dist nulls last,
    t.is_good_price desc,                                        -- 같은 조건이면 착한가격업소 먼저
    t.id
  limit greatest(p_limit, 1)
$$;

comment on function public.recommend_alternatives is
  '같은 카테고리(+세부 종류)의 대체 가맹점. 좌표가 있으면 거리, 없으면 같은 동→같은 구. 프랜차이즈는 뒤로.';

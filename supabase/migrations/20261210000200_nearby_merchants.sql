-- =====================================================================
-- 내 주변 가맹점 찾기 (업종 없이도 동작)
--   예) "내 주변 캐시백 높은 가게 알려줘", 혜택 비교 화면의 '전체'(가까운 10곳)
--
-- recommend_alternatives 와 다른 점
--   * 업종(p_category)과 구(gu)가 없어도 된다. 업종을 주면 그 업종만 찾는다.
--   * 사용자 좌표가 꼭 필요하다. 좌표가 없으면 빈 결과를 돌려준다
--     (좌표 없이 찾을 때는 recommend_alternatives 의 같은 동 → 같은 구 규칙을 쓴다).
--
-- 규칙
--   1. 범위: 사용자 좌표에서 p_max_distance_m 이내 (100m ~ 5km 로 제한).
--   2. 정렬
--      - 기본(p_prefer_benefit = false): 거리 가까운 순.
--      - 혜택 우선(p_prefer_benefit = true): 착한가격업소 먼저 → 프랜차이즈 뒤로 → 거리 순.
--        캐시백 %는 앱 설정값으로 계산하므로 여기서는 우대 여부(is_good_price)만 본다.
--   3. 개수: p_limit (1 ~ 50, 기본 10).
--   * 사용자 좌표는 저장하지 않고 호출 인자로만 받아 거리 계산에 쓴다.
--   * 지도 링크를 만들 수 있게 가게 좌표(lat, lng)를 함께 돌려준다.
--   * 좌표가 '대략 위치'(is_location_approx)인 가게는 거리가 수백 m 틀릴 수 있다.
-- =====================================================================

create or replace function public.nearby_merchants(
  p_lat             double precision,
  p_lng             double precision,
  p_category        text    default null,
  p_max_distance_m  int     default 1000,
  p_limit           int     default 10,
  p_prefer_benefit  boolean default false
)
returns table (
  id                 bigint,
  name               text,
  address            text,
  gu                 text,
  dong               text,
  category_key       text,
  category_label     text,
  sub_type           text,
  is_franchise       boolean,
  is_good_price      boolean,
  is_location_approx boolean,
  distance_m         int,
  lat                double precision,
  lng                double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with me as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as pt
    where p_lat is not null and p_lng is not null
  ),
  cand as (
    select
      m.id, m.name, m.address, m.gu, m.dong, m.category_key,
      c.label_ko as category_label, m.sub_type,
      m.is_franchise, m.is_good_price, m.is_location_approx,
      st_distance(m.location, me.pt)::int as dist,
      st_y(m.location::geometry) as lat,
      st_x(m.location::geometry) as lng
    from public.merchants m
    cross join me
    left join public.merchant_categories c on c.key = m.category_key
    where m.is_onnuri
      and m.is_active
      and m.location is not null
      and (nullif(p_category, '') is null or m.category_key = p_category)
      and st_dwithin(m.location, me.pt, least(greatest(p_max_distance_m, 100), 5000))
  )
  select t.id, t.name, t.address, t.gu, t.dong, t.category_key, t.category_label, t.sub_type,
         t.is_franchise, t.is_good_price, t.is_location_approx,
         t.dist as distance_m, t.lat, t.lng
  from cand t
  order by
    case when p_prefer_benefit then not t.is_good_price else false end,  -- 혜택 우선: 착한가격업소 먼저
    case when p_prefer_benefit then t.is_franchise      else false end,  -- 혜택 우선: 프랜차이즈 뒤로
    t.dist,
    t.id
  limit least(greatest(p_limit, 1), 50)
$$;

comment on function public.nearby_merchants is
  '사용자 좌표 주변 온통대전 가맹점. 업종은 선택(없으면 전체). 기본은 거리순, p_prefer_benefit=true면 착한가격업소 먼저·프랜차이즈 뒤로.';

grant execute on function public.nearby_merchants(double precision, double precision, text, int, int, boolean)
  to authenticated, service_role;

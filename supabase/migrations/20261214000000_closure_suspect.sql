-- =====================================================================
-- 폐업 의심 표시(closure_suspect) + 추천에서 맨 뒤로 보내기
--
-- 배경: 인허가로 판정할 수 없는 업종(마트·옷·생활용품·자동차 등) 중
--       상가정보(소상공인시장진흥공단, 2026-09)에도, 카카오맵(가게 좌표 300m 안)에도 없는 가맹점 12,312곳.
--       표본 보정으로 약 70~75%가 폐업으로 추정되지만 가게별로 구분할 수 없어 숨기지 않고 표시만 한다.
--       (근거 목록: supabase/seed/closure_suspect.csv, 표시 넣기: python -I scripts/mark_closed.py)
-- 추천: 폐업 의심 가게는 다른 조건과 상관없이 목록 맨 뒤로 간다. 반환 열은 그대로.
-- 실행 순서: merchant_coords -> 이 파일 (SQL Editor 에서 실행) -> scripts/mark_closed.py
-- 되돌리기: update public.merchants set closure_suspect = false;
-- =====================================================================
alter table public.merchants
  add column if not exists closure_suspect boolean not null default false;

comment on column public.merchants.closure_suspect is
  '폐업 의심(상가정보·카카오맵 모두 없음). 숨기지 않고 추천 순서만 맨 뒤로.';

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
  area_tier          text,
  lat                double precision,   -- 지도 보기 버튼용 (merchants.location 에서 꺼낸 위도)
  lng                double precision    -- 경도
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
      m.is_franchise, m.is_good_price, m.is_location_approx, m.closure_suspect,
      extensions.st_y(m.location::extensions.geometry) as lat,
      extensions.st_x(m.location::extensions.geometry) as lng,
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
         t.dist as distance_m, t.tier as area_tier, t.lat, t.lng
  from tiered t
  where t.tier is not null
  order by
    t.closure_suspect,                                           -- 폐업 의심은 맨 뒤로
    t.is_franchise,                                              -- 프랜차이즈는 뒤로
    case t.tier when 'near' then 0 when 'dong' then 1 else 2 end,
    t.dist nulls last,
    t.is_good_price desc,                                        -- 같은 조건이면 착한가격업소 먼저
    t.id
  limit greatest(p_limit, 1)
$$;

comment on function public.recommend_alternatives is
  '같은 카테고리(+세부 종류)의 대체 가맹점. 좌표가 있으면 거리, 없으면 같은 동→같은 구. 폐업 의심은 맨 뒤, 프랜차이즈는 그다음 뒤로.';

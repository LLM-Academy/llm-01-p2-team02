-- =====================================================================
-- 좌표를 위도·경도 숫자로 꺼내기 (지도 '상세 보기' 버튼용)
--   1) 뷰 merchant_places      : 가게 목록·상세 화면용. lat/lng 가 숫자 열로 나온다.
--   2) recommend_alternatives  : 결과에 lat/lng 를 추가 (반환 열이 바뀌어 한 번 지우고 다시 만든다).
--
-- ⚠ 좌표 공개 주의: merchants 는 로그인한 사용자(익명 로그인 포함)가 모두 읽을 수 있고, 이 뷰·함수는 좌표를 숫자로 바로 주기 때문에
--   시연 단계에서는 괜찮지만 공개 배포 전에는 반드시 다시 막아야 한다(카카오 좌표 저장·재배포 약관 확인 포함).
--   막는 방법 예: 이 뷰를 지우고 '지도 보기' 요청을 서버(/api/place)가 가맹점 id 로 직접 조회하게 바꾼다.
-- 실행 순서: recommend_alternatives(20261210000100) → 이 파일
-- =====================================================================

-- 1) 뷰: security_invoker 라서 merchants 의 읽기 규칙(로그인한 사용자만)이 그대로 적용된다.
create or replace view public.merchant_places with (security_invoker = true) as
select
  m.id, m.name, m.address, m.gu, m.dong,
  m.category_key, c.label_ko as category_label, m.sub_type,
  m.is_franchise, m.is_good_price, m.is_location_approx,
  extensions.st_y(m.location::extensions.geometry) as lat,
  extensions.st_x(m.location::extensions.geometry) as lng
from public.merchants m
left join public.merchant_categories c on c.key = m.category_key
where m.is_onnuri and m.is_active;

comment on view public.merchant_places is '가맹점 + 카테고리 이름 + 위도(lat)·경도(lng) 숫자. 화면의 지도 보기 버튼이 그대로 쓴다. 좌표 공개 주의.';

-- 2) 추천 함수: 반환 열이 늘어나서 기존 함수를 지우고 다시 만든다(같은 인자).
drop function if exists public.recommend_alternatives(text, text, text, text, double precision, double precision, bigint, int, int);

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
      m.is_franchise, m.is_good_price, m.is_location_approx,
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
    t.is_franchise,                                              -- 프랜차이즈는 뒤로
    case t.tier when 'near' then 0 when 'dong' then 1 else 2 end,
    t.dist nulls last,
    t.is_good_price desc,                                        -- 같은 조건이면 착한가격업소 먼저
    t.id
  limit greatest(p_limit, 1)
$$;

comment on function public.recommend_alternatives is
  '같은 카테고리(+세부 종류)의 대체 가맹점. 좌표가 있으면 거리, 없으면 같은 동→같은 구. 프랜차이즈는 뒤로.';

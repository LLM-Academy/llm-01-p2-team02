-- =====================================================================
-- 추천용 세부 그룹(rec_group) — 화면 카테고리는 19개 그대로, 백엔드에서만 더 잘게 나눈다
--   * merchant_groups : 세부 그룹 140개. family 가 같으면 '비슷한 결'(영화관↔공연장, 주점↔포차·술집·바, 한식↔국밥·고기 …)로 넉넉하게 본다.
--   * merchants.rec_group : 가게마다 붙는 세부 그룹 (scripts/build_merchants.py 가 계산 -> upload_merchants.py 로 올림)
--   * recommend_alternatives : 같은 rec_group 먼저, 부족하면 같은 family 까지만. 카테고리 전체로는 넓히지 않는다.
--       (예: 롯데시네마 -> 영화관·공연장. 웨딩·점술·사진관은 같은 '도서/문화/공연'이어도 나오지 않는다.)
--   * 정렬: 범위(근처 1km -> 같은 동 -> 같은 구) -> 같은 그룹 우선 -> 프랜차이즈 뒤로 -> 250m 단위 거리 구간 안에서는 착한가격업소 먼저 -> 가까운 순.
--   * 정확한 좌표가 없는 가게(대략 위치·좌표 없음)는 거리를 계산하지 않고 맨 뒤에 둔다. 후보에서 빼지는 않는다(다른 후보가 없을 때도 정직하게 보여준다).
--   * 한결 결제내역 뷰에도 rec_group 열을 붙인다 (백화점 -> department, 영화관 -> cinema ...).
-- 실행 순서: 이 파일(SQL Editor) -> python -I scripts/upload_merchants.py (rec_group 채우기)
-- =====================================================================

create table if not exists public.merchant_groups (
  key          text primary key,
  label_ko     text not null,
  category_key text not null references public.merchant_categories (key),
  family       text not null,
  broad_family text,                      -- 더 넓은 '같은 류'. 같은 그룹·같은 family 로도 모자랄 때만 마지막으로 쓴다
  sort_order   smallint not null unique
);

insert into public.merchant_groups (key, label_ko, category_key, family, sort_order) values
  ('pharmacy', '약국', 'hospital', 'pharmacy', 1),
  ('dental', '치과', 'hospital', 'dental', 2),
  ('oriental', '한의원·한방', 'hospital', 'oriental', 3),
  ('internal', '내과·일반병원', 'hospital', 'clinic', 4),
  ('pediatric', '소아과', 'hospital', 'clinic', 5),
  ('ent', '이비인후과', 'hospital', 'clinic', 6),
  ('ortho', '정형외과', 'hospital', 'clinic', 7),
  ('derma', '피부과·성형외과', 'hospital', 'derma', 8),
  ('obgyn', '산부인과', 'hospital', 'obgyn', 9),
  ('eye', '안과', 'hospital', 'eye', 10),
  ('psych', '신경정신과', 'hospital', 'psych', 11),
  ('surgery', '외과', 'hospital', 'clinic', 12),
  ('vet', '동물병원', 'hospital', 'vet', 13),
  ('nursing', '요양병원', 'hospital', 'nursing', 14),
  ('hospital_other', '기타 의료', 'hospital', 'clinic', 15),
  ('convenience', '편의점', 'mart', 'grocery', 16),
  ('produce', '청과·농산물', 'mart', 'fresh', 17),
  ('meat', '정육', 'mart', 'fresh', 18),
  ('seafood', '수산·건어물', 'mart', 'fresh', 19),
  ('supermarket', '슈퍼·마트', 'mart', 'grocery', 20),
  ('sidedish', '반찬가게', 'mart', 'grocery', 21),
  ('health_food', '건강식품·인삼', 'mart', 'health_food', 22),
  ('pet', '반려동물용품', 'mart', 'pet', 23),
  ('agri', '농자재·사료', 'mart', 'agri', 24),
  ('gym', '헬스·피트니스', 'sports', 'fitness', 25),
  ('pilates_yoga', '필라테스·요가', 'sports', 'fitness', 26),
  ('martial', '무술도장', 'sports', 'fitness', 27),
  ('golf', '골프·스크린골프', 'sports', 'ball_golf', 28),
  ('ball_sports', '볼링·탁구·구기', 'sports', 'ball_golf', 29),
  ('swim', '수영', 'sports', 'fitness', 30),
  ('sports_goods', '스포츠용품', 'sports', 'sports_goods', 31),
  ('sports_other', '기타 스포츠', 'sports', 'ball_golf', 32),
  ('hair', '미용실·이발소', 'beauty', 'hair', 33),
  ('skin', '피부·체형관리', 'beauty', 'body_care', 34),
  ('nail', '네일·왁싱', 'beauty', 'body_care', 35),
  ('cosmetics', '화장품', 'beauty', 'cosmetics', 36),
  ('laundry', '세탁', 'beauty', 'laundry', 37),
  ('bath', '목욕·찜질방', 'beauty', 'body_care', 38),
  ('massage', '마사지·안마', 'beauty', 'body_care', 39),
  ('beauty_supply', '미용재료·가발', 'beauty', 'beauty_supply', 40),
  ('beauty_other', '기타 미용·위생', 'beauty', 'body_care', 41),
  ('karaoke', '노래방', 'leisure', 'play', 42),
  ('billiards', '당구장', 'leisure', 'play', 43),
  ('arcade', '오락실·게임', 'leisure', 'play', 44),
  ('travel', '여행사', 'leisure', 'travel', 45),
  ('themepark', '놀이시설', 'leisure', 'themepark', 46),
  ('escape_board', '방탈출·보드게임·만화카페', 'leisure', 'play', 47),
  ('leisure_other', '기타 레저', 'leisure', 'leisure_other', 48),
  ('tutoring', '입시·보습학원', 'academy', 'study', 49),
  ('arts_academy', '예체능학원', 'academy', 'arts_academy', 50),
  ('language', '외국어학원', 'academy', 'study', 51),
  ('vocational', '직업훈련학원', 'academy', 'study', 52),
  ('kindergarten', '유치원', 'academy', 'kindergarten', 53),
  ('school', '학교', 'academy', 'school', 54),
  ('driving', '운전학원', 'academy', 'driving', 55),
  ('study_abroad', '유학·이민', 'academy', 'study_abroad', 56),
  ('edu_goods', '교구·교재', 'academy', 'stationery', 57),
  ('stationery', '문구·사무용품', 'academy', 'stationery', 58),
  ('uniform', '교복', 'academy', 'uniform', 59),
  ('academy_other', '기타 교육', 'academy', 'study', 60),
  ('furniture', '가구', 'home', 'living', 61),
  ('interior', '인테리어·도배', 'home', 'living', 62),
  ('bedding', '침구·커튼', 'home', 'living', 63),
  ('building_equip', '건축자재·보일러·샷시', 'home', 'living', 64),
  ('kitchenware', '주방·생활용품', 'home', 'living', 65),
  ('lighting', '조명·전기', 'home', 'living', 66),
  ('home_appliance', '가전·정수기', 'home', 'living', 67),
  ('home_other', '기타 주방·인테리어', 'home', 'living', 68),
  ('hotel', '호텔·숙박', 'stay', 'hotel', 69),
  ('stay_other', '기타 숙박', 'stay', 'hotel', 70),
  ('bookstore', '서점', 'culture', 'bookstore', 71),
  ('cinema', '영화관', 'culture', 'show', 72),
  ('performance', '공연장', 'culture', 'show', 73),
  ('music_inst', '악기', 'culture', 'music_inst', 74),
  ('art_supply', '화방·미술용품', 'culture', 'art_supply', 75),
  ('art_craft', '공예·예술품·기념품', 'culture', 'art_craft', 76),
  ('photo', '사진관', 'culture', 'photo', 77),
  ('camera', '카메라', 'culture', 'camera', 78),
  ('toy', '완구', 'culture', 'toy', 79),
  ('music_media', '음반·비디오', 'culture', 'music_media', 80),
  ('wedding', '웨딩·예식', 'culture', 'wedding', 81),
  ('fortune', '점술', 'culture', 'fortune', 82),
  ('workshop', '공방·체험', 'culture', 'workshop', 83),
  ('culture_other', '기타 문화', 'culture', 'culture_other', 84),
  ('chicken', '치킨', 'restaurant', 'quick_meal', 85),
  ('chinese', '중식', 'restaurant', 'chinese', 86),
  ('japanese', '일식', 'restaurant', 'japanese', 87),
  ('western', '양식', 'restaurant', 'western', 88),
  ('fastfood', '패스트푸드', 'restaurant', 'quick_meal', 89),
  ('gukbap', '국밥·탕', 'restaurant', 'korean_meal', 90),
  ('bbq', '고기·구이', 'restaurant', 'korean_meal', 91),
  ('raw_fish', '횟집·해산물', 'restaurant', 'korean_meal', 92),
  ('noodle', '면요리', 'restaurant', 'korean_meal', 93),
  ('pho', '쌀국수·아시안', 'restaurant', 'pho', 94),
  ('korean', '한식(백반·찌개)', 'restaurant', 'korean_meal', 95),
  ('pub', '주점', 'restaurant', 'drink', 96),
  ('buffet', '뷔페', 'restaurant', 'buffet', 97),
  ('restaurant_other', '기타 음식점', 'restaurant', 'korean_meal', 98),
  ('snack', '분식', 'snack', 'quick_meal', 99),
  ('coffee', '커피·카페', 'cafe', 'dessert', 100),
  ('bakery', '제과·베이커리', 'cafe', 'dessert', 101),
  ('icecream', '아이스크림', 'cafe', 'dessert', 102),
  ('ricecake', '떡·방앗간', 'cafe', 'dessert', 103),
  ('dessert_other', '기타 디저트', 'cafe', 'dessert', 104),
  ('postpartum', '산후조리원', 'baby', 'postpartum', 105),
  ('kids_clothing', '아동복', 'baby', 'kids_clothing', 106),
  ('care_facility', '보육·복지시설', 'baby', 'care_facility', 107),
  ('baby_other', '기타 산모·육아', 'baby', 'baby_other', 108),
  ('clothes', '의류', 'fashion', 'apparel', 109),
  ('underwear', '내의', 'fashion', 'apparel', 110),
  ('shoes', '신발', 'fashion', 'apparel', 111),
  ('bag', '가방', 'fashion', 'apparel', 112),
  ('department', '백화점', 'fashion', 'apparel', 113),
  ('glasses', '안경', 'fashion', 'accessory', 114),
  ('jewelry', '시계·귀금속', 'fashion', 'accessory', 115),
  ('flower', '꽃집', 'fashion', 'flower', 116),
  ('gift', '선물용품', 'fashion', 'accessory', 117),
  ('hanbok', '한복·양복', 'fashion', 'apparel', 118),
  ('fashion_other', '기타 잡화', 'fashion', 'apparel', 119),
  ('car_repair', '자동차정비', 'car', 'car_service', 120),
  ('car_parts', '차량용품', 'car', 'car_service', 121),
  ('carwash', '세차', 'car', 'car_service', 122),
  ('tire', '타이어', 'car', 'car_service', 123),
  ('two_wheel', '자전거·오토바이', 'car', 'two_wheel', 124),
  ('parking', '주차장', 'car', 'parking', 125),
  ('car_rental', '렌터카', 'car', 'car_rental', 126),
  ('used_car', '중고차', 'car', 'used_car', 127),
  ('car_other', '기타 자동차', 'car', 'car_service', 128),
  ('gas_station', '주유소', 'gas', 'gas_station', 129),
  ('ev_charge', '충전소', 'gas', 'ev_charge', 130),
  ('phone', '휴대폰·통신기기', 'appliance', 'phone', 131),
  ('computer', '컴퓨터', 'appliance', 'computer', 132),
  ('telecom_sales', '통신 판매', 'appliance', 'phone', 133),
  ('appliance_other', '기타 가전', 'appliance', 'appliance_other', 134),
  ('realty', '부동산', 'realty', 'realty', 135),
  ('parcel', '택배', 'etc', 'parcel', 136),
  ('repair_misc', '수리·수선', 'etc', 'repair_misc', 137),
  ('used_goods', '중고품', 'etc', 'used_goods', 138),
  ('etc_other', '기타', 'etc', 'etc_other', 139),
  ('nightlife', '유흥·단란주점', 'restaurant', 'nightlife', 140)
on conflict (key) do update set label_ko = excluded.label_ko, category_key = excluded.category_key,
  family = excluded.family, sort_order = excluded.sort_order;

-- 한·중·일·양식은 같은 류의 음식점을 먼저 추천하고, 모자라면 서로 대체로도 추천한다 (일식 -> 중·양·한식)
update public.merchant_groups set broad_family = 'meal'
 where key in ('korean','gukbap','bbq','raw_fish','noodle','restaurant_other','japanese','chinese','western','pho','buffet');

alter table public.merchant_groups enable row level security;
drop policy if exists "read merchant_groups" on public.merchant_groups;
create policy "read merchant_groups" on public.merchant_groups for select to authenticated using (true);

alter table public.merchants add column if not exists rec_group text references public.merchant_groups (key);
create index if not exists merchants_rec_group_idx on public.merchants (rec_group, gu, dong) where is_onnuri and is_active;

-- 추천 함수: 인자가 바뀌므로(p_sub_type -> p_group) 예전 함수를 지우고 새로 만든다
drop function if exists public.recommend_alternatives(text, text, text, text, double precision, double precision, bigint, int, int);

drop function if exists public.recommend_alternatives(text, text, text, double precision, double precision, bigint, int, int);  -- 다시 실행해도 되도록(반환 열이 바뀌면 create or replace 가 안 된다)

create or replace function public.recommend_alternatives(
  p_group           text,
  p_gu              text,
  p_dong            text             default null,
  p_lat             double precision default null,
  p_lng             double precision default null,
  p_exclude_id      bigint           default null,
  p_max_distance_m  int              default 1000,
  p_limit           int              default 10
)
returns table (
  id bigint, name text, address text, gu text, dong text, category_key text, rec_group text,
  is_franchise boolean, is_good_price boolean, is_location_approx boolean,
  distance_m int, area_tier text,
  match_level text,    -- 'same' 같은 그룹 / 'family' 비슷한 그룹 / 'broad' 넓은 같은 류
  lat double precision, lng double precision   -- 지도 보기 버튼용 (20261211000100 에서 추가한 열을 그대로 유지)
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with me as (
    select case when p_lat is not null and p_lng is not null
                then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography end as pt
  ),
  want as (select g.key, g.family, g.broad_family from public.merchant_groups g where g.key = p_group),
  cand as (
    select
      m.id, m.name, m.address, m.gu, m.dong, m.category_key, m.rec_group,
      m.is_franchise, m.is_good_price, m.is_location_approx,
      extensions.st_y(m.location::extensions.geometry) as lat,
      extensions.st_x(m.location::extensions.geometry) as lng,
      case when m.rec_group = w.key then 'same'
           when mg.family = w.family then 'family'
           else 'broad' end as match_level,
      -- 대략 위치(같은 동 평균)는 거리를 믿을 수 없으므로 거리를 계산하지 않는다 -> '근처(near)'로도 잡히지 않는다
      case when me.pt is not null and m.location is not null and not m.is_location_approx
           then st_distance(m.location, me.pt)::int end as dist
    from public.merchants m
    join public.merchant_groups mg on mg.key = m.rec_group
    join want w on mg.family = w.family
                or (w.broad_family is not null and mg.broad_family = w.broad_family)
    cross join me
    where m.is_onnuri and m.is_active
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
  select t.id, t.name, t.address, t.gu, t.dong, t.category_key, t.rec_group,
         t.is_franchise, t.is_good_price, t.is_location_approx,
         t.dist as distance_m, t.tier as area_tier, t.match_level, t.lat, t.lng
  from tiered t
  where t.tier is not null
  order by
    (t.is_location_approx or t.lat is null),                     -- 정확한 좌표가 없는 가게(대략 위치·좌표 없음)는 맨 뒤로
    case t.tier when 'near' then 0 when 'dong' then 1 else 2 end, -- 가까운 범위 먼저: 근처(1km) -> 같은 동 -> 같은 구
    case t.match_level when 'same' then 0 when 'family' then 1 else 2 end,   -- 같은 그룹 -> 비슷한 그룹 -> 넓은 같은 류
    t.is_franchise,                                              -- 프랜차이즈는 뒤로
    coalesce(t.dist / 250, 100000),                              -- 250m 단위로 '비슷한 거리'를 묶는다
    t.is_good_price desc,                                        -- 비슷한 거리 안에서는 착한가격업소 먼저
    t.dist nulls last,                                           -- 그다음 가까운 순
    t.id
  limit greatest(p_limit, 1)
$$;

comment on function public.recommend_alternatives is
  '같은 세부 그룹(rec_group) -> 같은 family -> 넓은 같은 류(broad_family) 순의 대체 가맹점. 좌표가 있으면 거리, 없으면 같은 동->같은 구. 프랜차이즈는 뒤로.';

-- 한결 결제내역 뷰: 기존 열 + rec_group / rec_group_label
-- 결제내역 표에 열이 늘어나(t.*) 열 순서가 달라졌으므로 create or replace 가 안 된다 -> 지우고 다시 만든다
drop view if exists public.hangyeol_transactions_categorized;
create view public.hangyeol_transactions_categorized with (security_invoker = true) as
select
  t.*,
  c.key       as category_key,
  c.label_ko  as category_label,
  case when m.category_key is not null then 'merchant' else 'rule' end as category_source,
  g.key       as rec_group,
  g.label_ko  as rec_group_label
from public.hangyeol_transactions t
left join public.merchants m on m.id = t.merchant_id
join public.merchant_groups g on g.key = coalesce(
  m.rec_group,
  case
    when t.sub_type like '%백화점%'                       then 'department'
    when t.sub_type like '%대형마트%'                     then 'supermarket'
    when t.sub_type like '%영화관%'                       then 'cinema'
    when t.sub_type like '%베이커리%'                     then 'bakery'
    when t.sub_type like '%커피%'                         then 'coffee'
    else case t."group"
      when '카페'        then 'coffee'
      when '식사'        then 'restaurant_other'
      when '데이트 외식' then 'restaurant_other'
      when '장보기'      then 'supermarket'
      when '미용'        then 'hair'
      when '세탁'        then 'laundry'
      when '영화'        then 'cinema'
      when '쇼핑'        then 'fashion_other'
      else 'etc_other'
    end
  end
)
join public.merchant_categories c on c.key = g.category_key;

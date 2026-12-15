-- 한결 결제 내역에 가게 좌표를 붙인 뷰 (2026-12-11 Supabase에 적용함)
-- 지도(카카오맵)에는 hangyeol_transactions_geo 의 lat / lng 를 쓴다.
-- 가맹점 좌표 = merchant_places, 비가맹점(N01~N04) 좌표 = hangyeol_nonmerchants (좌표 값은 저장소에 없음, 팀 DB에만 있음)

create table if not exists public.hangyeol_nonmerchants (
  store_ref text primary key,
  store_name text not null,
  address text,
  dong text,
  lat double precision,          -- 좌표는 저장소에 넣지 않음(팀 DB에는 채워져 있음)
  lng double precision,
  coord_note text
);
alter table public.hangyeol_nonmerchants enable row level security;
create policy "hangyeol_nonmerchants read for all" on public.hangyeol_nonmerchants
  for select to anon, authenticated using (true);

-- 비가맹점 4곳. 이름·주소는 그대로, 좌표(lat, lng)만 비워 둔다.
--   좌표는 카카오 로컬 API 결과(같은 건물 가맹점 좌표)라 약관 확인 전까지 공개 저장소에 올리지 않기로 팀이 정했다.
--   팀 Supabase 의 hangyeol_nonmerchants 에는 좌표가 이미 들어 있어 앱 지도는 그대로 동작한다.
--   새 DB를 만들 때 지도에 핀을 띄우려면 각자 update ... set lat = <위도>, lng = <경도> 로 채운다(값은 저장소에 올리지 않기).
insert into public.hangyeol_nonmerchants (store_ref, store_name, address, dong, lat, lng, coord_note) values
 ('N01','스타벅스 대전둔산점','대전 서구 대덕대로 189','둔산동',null,null,'같은 건물(대덕대로189) 가맹점 좌표'),
 ('N02','이마트 둔산점','대전 서구 둔산북로 41','둔산동',null,null,'같은 건물(둔산북로41) 가맹점 좌표'),
 ('N03','롯데시네마 대전센트럴','대전 서구 대덕대로 216','둔산동',null,null,'같은 건물(대덕대로216) 가맹점 좌표'),
 ('N04','롯데백화점 대전점','대전 서구 계룡로 598','괴정동',null,null,'같은 건물(계룡로598) 가맹점 좌표')
on conflict (store_ref) do nothing;

create or replace view public.hangyeol_transactions_geo with (security_invoker = true) as
select t.*,
  coalesce(p.address, n.address) as store_address,
  coalesce(p.dong, n.dong)       as store_dong,
  coalesce(p.lat, n.lat)         as lat,
  coalesce(p.lng, n.lng)         as lng
from public.hangyeol_transactions t
left join public.merchant_places p on p.id = t.merchant_id
left join public.hangyeol_nonmerchants n on n.store_ref = t.store_ref;
grant select on public.hangyeol_transactions_geo to anon, authenticated;

-- 로그인 없이(anon)도 가맹점 좌표를 읽을 수 있게 읽기 전용 허용 (2026-12-11 적용)
-- 가맹점 정보는 공공데이터(이름·주소·업종·좌표)라 공개해도 됨. 쓰기 권한은 주지 않음.
create policy "read merchants anon" on public.merchants for select to anon using (true);
create policy "read merchant_categories anon" on public.merchant_categories for select to anon using (true);

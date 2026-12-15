-- 한결 결제 내역에 가게 좌표를 붙인 뷰 (2026-12-11 Supabase에 적용함)
-- 지도(카카오맵)에는 hangyeol_transactions_geo 의 lat / lng 를 쓴다.
-- 가맹점 좌표 = merchant_places, 비가맹점(N01~N04) 좌표 = hangyeol_nonmerchants (좌표 값은 저장소에 없음, 팀 DB에만 있음)

create table if not exists public.hangyeol_nonmerchants (
  store_ref text primary key,
  store_name text not null,
  address text,
  dong text,
  lat double precision not null,
  lng double precision not null,
  coord_note text
);
alter table public.hangyeol_nonmerchants enable row level security;
create policy "hangyeol_nonmerchants read for all" on public.hangyeol_nonmerchants
  for select to anon, authenticated using (true);

-- 비가맹점 4곳(N01~N04)의 좌표 값은 저장소에 넣지 않는다.
--   좌표는 카카오 로컬 API 결과(같은 건물 가맹점 좌표)라, 약관 확인 전까지 공개 저장소에 올리지 않기로 팀이 정했다.
--   팀 Supabase 의 hangyeol_nonmerchants 표에는 이미 들어 있어 앱 지도는 그대로 동작한다.
--   새 DB를 만들 때는 각자 아래 모양으로 좌표를 넣는다(값은 저장소에 올리지 않기).
--   insert into public.hangyeol_nonmerchants (store_ref, store_name, address, dong, lat, lng, coord_note) values
--    ('N01','스타벅스 대전둔산점','대전 서구 대덕대로 189','둔산동', <위도>, <경도>, '같은 건물 가맹점 좌표'), ...
--   on conflict (store_ref) do nothing;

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

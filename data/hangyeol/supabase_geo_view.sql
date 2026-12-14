-- 한결 결제 내역에 가게 좌표를 붙인 뷰 (2026-12-11 Supabase에 적용함)
-- 지도(카카오맵)에는 hangyeol_transactions_geo 의 lat / lng 를 쓴다.
-- 가맹점 좌표 = merchant_places, 비가맹점(N01~N04) 좌표 = hangyeol_nonmerchants (nonmerchants.csv 와 같은 값)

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

insert into public.hangyeol_nonmerchants (store_ref, store_name, address, dong, lat, lng, coord_note) values
 ('N01','스타벅스 대전둔산점','대전 서구 대덕대로 189','둔산동',36.350247,127.377256,'같은 건물(대덕대로189) 가맹점 좌표'),
 ('N02','이마트 둔산점','대전 서구 둔산북로 41','둔산동',36.356380,127.377764,'같은 건물(둔산북로41) 가맹점 좌표'),
 ('N03','롯데시네마 대전센트럴','대전 서구 대덕대로 216','둔산동',36.351951,127.379506,'같은 건물(대덕대로216) 가맹점 좌표'),
 ('N04','롯데백화점 대전점','대전 서구 계룡로 598','괴정동',36.340686,127.389548,'같은 건물(계룡로598) 가맹점 좌표')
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

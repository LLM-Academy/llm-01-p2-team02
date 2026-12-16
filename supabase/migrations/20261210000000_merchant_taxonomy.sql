-- =====================================================================
-- 가맹점 분류 체계 (카테고리 19개 + 착한가격업소)
--   * '전체'는 화면 필터일 뿐이라 저장하지 않는다 (필터 없음 = 전체).
--   * 기존 merchants.category (spend_category enum)는 결제내역 분류용으로 그대로 두고,
--     가맹점 추천 화면의 카테고리는 category_key 를 쓴다.
--   * 구(gu)는 기존 컬럼을 그대로 사용 (동구/중구/서구/유성구/대덕구).
--   * 캐시백 비율(일반 13% / 복지 16% / 착한가격 15% 등)은 앱 설정값으로 관리하고 여기에 두지 않는다.
-- 실행 순서: init_schema → 이 파일 → merchants_seed.csv 임포트
-- =====================================================================

create table public.merchant_categories (
  key        text primary key,
  label_ko   text not null,
  sort_order smallint not null unique
);

insert into public.merchant_categories (key, label_ko, sort_order) values
  ('hospital',   '병원/약국',        1),
  ('mart',       '슈퍼/마트',        2),
  ('sports',     '스포츠/헬스',      3),
  ('beauty',     '미용/뷰티/위생',   4),
  ('leisure',    '레저',             5),
  ('academy',    '학원/교육',        6),
  ('home',       '주방/가전/인테리어', 7),
  ('stay',       '숙박/캠핑',        8),
  ('culture',    '도서/문화/공연',   9),
  ('restaurant', '일반음식점',      10),
  ('snack',      '분식',            11),
  ('cafe',       '카페/베이커리',   12),
  ('baby',       '산모/육아',       13),
  ('fashion',    '의류/잡화/안경',  14),
  ('car',        '자동차/자전거',   15),
  ('gas',        '주유소',          16),
  ('appliance',  '가전/통신',       17),
  ('etc',        '기타',            18),
  ('realty',     '부동산',          19);

alter table public.merchants
  add column category_key  text references public.merchant_categories (key),
  add column dong          text,                              -- 주소에서 추출한 동 (같은 동 우선 추천용, 약 99.6% 추출)
  add column sub_type      text,                              -- 세부 종류(커피·치킨·국밥…). 비어 있으면 카테고리까지만 추천
  add column is_location_approx boolean not null default false, -- true면 정확한 좌표가 아니라 '같은 동 평균 위치' (거리는 대략값)
  add column is_franchise  boolean not null default false,    -- 프랜차이즈(이름 목록 기준) → 추천에서 제외하지 않고 뒤로 정렬
  add column is_good_price boolean not null default false;   -- 착한가격업소 (행정안전부 2026.9.30 기준, 이름+도로명주소 매칭)

alter table public.merchants
  add constraint merchants_gu_check check (gu is null or gu in ('동구', '중구', '서구', '유성구', '대덕구'));

-- 카테고리·구 필터 조회용
create index merchants_category_gu_idx on public.merchants (category_key, gu)
  where is_onnuri and is_active;
create index merchants_dong_idx on public.merchants (gu, dong, category_key, sub_type)
  where is_onnuri and is_active;
create index merchants_good_price_idx on public.merchants (gu) where is_good_price and is_onnuri and is_active;

-- 읽기 전용 참조 테이블 (로그인 사용자 조회)
alter table public.merchant_categories enable row level security;
create policy "read merchant_categories" on public.merchant_categories for select to authenticated using (true);

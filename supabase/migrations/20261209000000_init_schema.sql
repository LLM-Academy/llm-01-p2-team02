-- =====================================================================
-- 챙겼슈 (온통대전 가맹점 추천 서비스) - 초기 스키마 (초안 v0.1)
-- 원칙
--   1. 사용자 데이터는 전부 auth.users 와 on delete cascade → 탈퇴 시 일괄 삭제
--   2. RLS: 사용자는 본인 행만 조회. 결제내역·연동·챗봇 쓰기는 서버(함수)만 수행
--   3. 카드번호·계좌번호·인증서 비밀번호 컬럼은 어디에도 두지 않음
-- =====================================================================

create extension if not exists postgis with schema extensions;

-- ---------- 공통 타입 ----------
-- TODO: 'other' 유지 여부는 온통대전 가맹점 API의 업종 분류를 확인한 뒤 결정
create type public.spend_category as enum ('food', 'cafe', 'culture', 'shopping', 'living', 'other');
create type public.user_segment   as enum ('citizen', 'welfare', 'youth');          -- 일반 시민·복지대상자·청년 (정책지원금 대상 판단용)
create type public.app_lock_type  as enum ('none', 'pin', 'biometric');
create type public.institution_type as enum ('onnuri_daejeon', 'card', 'bank');
create type public.consent_type   as enum (
  'terms',                 -- 서비스 이용약관
  'privacy',               -- 개인정보 수집·이용
  'data_transfer',         -- 기관별 정보 전송 (institution_id 필수)
  'policy_personalization',-- 정책지원금 개인별 추천에 거주지역·연령대 활용
  'location'               -- 위치 기반 추천
);
create type public.chat_role as enum ('user', 'assistant');
create type public.reco_event_type as enum ('impression', 'detail_view', 'intent', 'directions', 'share', 'rating');

-- updated_at 자동 갱신
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- =====================================================================
-- 1. 사용자
-- =====================================================================
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nickname           text,
  phone_verified_at  timestamptz,                 -- 휴대폰 본인인증 완료 시각 (현재는 모의)
  segment            public.user_segment,         -- 정책지원금 추천용 (동의 시에만 사용)
  -- 현재 위치(GPS)는 저장하지 않음: 요청할 때마다 좌표를 전달받아 거리 계산에만 사용
  region_gu          text,                        -- 거주 자치구 (동의 시에만 정책 추천에 사용)
  age_group          text check (age_group in ('10s','20s','30s','40s','50s','60s+')),
  preferred_categories public.spend_category[] not null default '{}',
  max_distance_m     int not null default 2000 check (max_distance_m between 100 and 50000),
  app_lock           public.app_lock_type not null default 'none',  -- PIN 자체는 기기 보안저장소에만
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- 가입 시 프로필 자동 생성
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 관리자 역할 (추천 관리자 / 가맹점·캐시백 관리자 / 보안 관리자)
create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role    text not null check (role in ('reco_admin', 'merchant_admin', 'security_admin')),
  primary key (user_id, role)
);

-- =====================================================================
-- 2. 동의·철회 기록 (append-only)
-- =====================================================================
create table public.institutions (
  id         smallserial primary key,
  name       text not null unique,
  type       public.institution_type not null,
  is_active  boolean not null default true
);

create table public.consent_logs (
  id              bigserial primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,
  consent_type    public.consent_type not null,
  institution_id  smallint references public.institutions (id),
  granted         boolean not null,               -- true=동의, false=철회
  scope           jsonb not null default '{}',    -- 전송 범위·목적·약관 버전 등
  created_at      timestamptz not null default now(),
  check (consent_type <> 'data_transfer' or institution_id is not null)
);
create index on public.consent_logs (user_id, consent_type, created_at desc);

-- 현재 동의 상태 (가장 최근 기록 기준)
create view public.current_consents with (security_invoker = true) as
select distinct on (user_id, consent_type, institution_id)
  user_id, consent_type, institution_id, granted, scope, created_at
from public.consent_logs
order by user_id, consent_type, institution_id, created_at desc;

-- =====================================================================
-- 3. 가맹점·캐시백 (공공데이터 + 예시 결제용 비가맹점)
-- =====================================================================
create table public.merchants (
  id            bigserial primary key,
  source        text not null check (source in ('public_data', 'manual')),
  source_key    text,                              -- 공공데이터 원본 식별자 (upsert 키)
  name          text not null,
  industry_raw  text,                              -- 원본 업종명
  category      public.spend_category not null default 'other',
  address       text,
  gu            text,                              -- 자치구
  location      extensions.geography(point, 4326),
  is_onnuri     boolean not null default true,     -- 온통대전 가맹점 여부
  is_alley_shop boolean not null default false,    -- 골목가게 우대 대상 여부
  is_active     boolean not null default true,
  last_synced_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (source, source_key)
);
create index merchants_location_idx on public.merchants using gist (location);
create index on public.merchants (category) where is_onnuri and is_active;
create trigger merchants_updated_at before update on public.merchants
  for each row execute function public.set_updated_at();

create table public.cashback_policies (
  id            serial primary key,
  name          text not null,
  rate          numeric(5,2) not null check (rate >= 0 and rate <= 100),  -- %
  applies_to    text not null default 'all' check (applies_to in ('all', 'alley_shop', 'category')),
  category      public.spend_category,
  monthly_cap_krw int,
  valid_from    date not null,
  valid_to      date,
  source_url    text,
  verified_at   timestamptz not null default now()
);

-- 일일 동기화 기록 (갱신 성공률 99% 지표)
create table public.sync_runs (
  id          bigserial primary key,
  job         text not null,                       -- 'merchants' | 'cashback' | 'policy_programs'
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  success     boolean,
  row_count   int,
  error       text
);

-- =====================================================================
-- 4. 예시(더미) 결제내역 템플릿 - 시연용 페르소나 1명 (상세 정보는 추후 확정)
--    기관을 연결하면 그 기관(institution_id)에 해당하는 행만 사용자 transactions 로 복사
-- =====================================================================
create table public.sample_transactions (
  id             bigserial primary key,
  institution_id smallint not null references public.institutions (id),
  merchant_id    bigint references public.merchants (id),
  merchant_name  text not null,
  industry       text not null,
  category       public.spend_category not null,
  amount_krw     int not null check (amount_krw > 0),
  day_offset     int not null,                     -- 연결 시점 기준 며칠 전
  time_of_day    time not null
);

-- =====================================================================
-- 5. 기관 연동 & 사용자 결제내역
-- =====================================================================
create table public.user_connections (
  id             bigserial primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  institution_id smallint not null references public.institutions (id),
  consent_log_id bigint references public.consent_logs (id),
  connected_at   timestamptz not null default now(),
  unique (user_id, institution_id)
);

-- 연결 해제 = user_connections 행 삭제 → 해당 기관 내역 cascade 삭제
create table public.transactions (
  id             bigserial primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  connection_id  bigint not null references public.user_connections (id) on delete cascade,
  merchant_id    bigint references public.merchants (id),
  merchant_name  text not null,
  industry       text not null,
  category       public.spend_category not null,
  amount_krw     int not null,
  paid_at        timestamptz not null,
  is_sample      boolean not null default true     -- 화면에 '예시 데이터' 표시
);
create index on public.transactions (user_id, paid_at desc);

-- =====================================================================
-- 6. 정책지원금 · 챗봇 · 추천 이벤트
-- =====================================================================
create table public.policy_programs (
  id              serial primary key,
  title           text not null,
  summary         text,
  target_regions  text[],                          -- null = 대전 전체
  target_age_groups text[],
  target_segments public.user_segment[],
  apply_start     date,
  apply_end       date,
  official_url    text not null,
  verified_at     timestamptz                      -- 최신 조건 확인 시각 (오래되면 개인 추천 보류)
);

create table public.chat_messages (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.chat_role not null,
  content    text not null,
  created_at timestamptz not null default now()
);
create index on public.chat_messages (user_id, created_at);
create index on public.chat_messages (created_at);

create table public.recommendation_events (
  id          bigserial primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  merchant_id bigint references public.merchants (id),
  event       public.reco_event_type not null,
  rating      smallint check (rating between 1 and 5),
  created_at  timestamptz not null default now()
);

-- =====================================================================
-- 7. RLS
-- =====================================================================
alter table public.profiles              enable row level security;
alter table public.user_roles            enable row level security;
alter table public.institutions          enable row level security;
alter table public.consent_logs          enable row level security;
alter table public.merchants             enable row level security;
alter table public.cashback_policies     enable row level security;
alter table public.sync_runs             enable row level security;
alter table public.sample_transactions   enable row level security;
alter table public.user_connections      enable row level security;
alter table public.transactions          enable row level security;
alter table public.policy_programs       enable row level security;
alter table public.chat_messages         enable row level security;
alter table public.recommendation_events enable row level security;

-- 본인 프로필 조회·수정
create policy "own profile read"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid()));

create policy "own roles read" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

-- 공개 참조 데이터 (로그인 사용자 읽기 전용)
create policy "read institutions"  on public.institutions      for select to authenticated using (true);
create policy "read merchants"     on public.merchants         for select to authenticated using (true);
create policy "read cashback"      on public.cashback_policies for select to authenticated using (true);
create policy "read policies"      on public.policy_programs   for select to authenticated using (true);

-- 동의 기록: 본인 조회 + 본인 추가만 (수정·삭제 불가)
create policy "own consents read"   on public.consent_logs for select to authenticated using (user_id = (select auth.uid()));
create policy "own consents insert" on public.consent_logs for insert to authenticated with check (user_id = (select auth.uid()));

-- 연동·결제내역·챗봇: 본인 조회만. 쓰기는 security definer 함수/Edge Function이 담당
create policy "own connections read"  on public.user_connections for select to authenticated using (user_id = (select auth.uid()));
create policy "own transactions read" on public.transactions     for select to authenticated using (user_id = (select auth.uid()));
create policy "own chat read"         on public.chat_messages    for select to authenticated using (user_id = (select auth.uid()));

-- 추천 이벤트: 본인 추가·조회
create policy "own reco events read"   on public.recommendation_events for select to authenticated using (user_id = (select auth.uid()));
create policy "own reco events insert" on public.recommendation_events for insert to authenticated with check (user_id = (select auth.uid()));

-- sample_transactions, sync_runs: 정책 없음 → 클라이언트 접근 불가 (서버 전용)

-- =====================================================================
-- 8. 챗봇 메시지 7일 보관 (pg_cron, 매시간)
-- =====================================================================
create extension if not exists pg_cron;
select cron.schedule(
  'purge-chat-messages-7d',
  '0 * * * *',
  $$ delete from public.chat_messages where created_at < now() - interval '7 days' $$
);

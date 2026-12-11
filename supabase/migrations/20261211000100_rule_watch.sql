-- =====================================================================
-- 캐시백 규칙 감시 기록
--   rule-watch Edge Function 이 매주 공식 출처(대전시 Story대전, 온통대전 공지)를 읽고
--   새 글·바뀐 공지를 여기에 남긴다. 요율 후보는 cashback_rules 에 status='pending' 으로 들어간다.
--
--   사람이 할 일(관리자, SQL Editor):
--     select * from public.rule_watch_findings where status in ('new','extracted') order by found_at desc;
--     select * from public.cashback_rules where status = 'pending';
--     -- 맞으면 적용, 틀리면 폐기
--     update public.cashback_rules set status = 'active', verified_at = current_date where id = 'pending-12-1';
--     update public.cashback_rules set status = 'retired' where id = 'pending-12-2';
--     update public.rule_watch_findings set status = 'reviewed', reviewed_at = now(), review_note = '반영함' where id = 12;
-- 실행 순서: 20261211000000_spending_analysis.sql(cashback_rules) 다음
-- =====================================================================

create table if not exists public.rule_watch_findings (
  id                 bigserial primary key,
  source             text not null check (source in ('daejeon_story', 'ontong_notice', 'expiry')),
  item_key           text not null,                 -- 글 번호 / 공지 번호 / 만료일
  version            text not null default '',      -- 공지 수정 시각 등(바뀌면 새 기록)
  title              text not null,
  url                text,
  posted_at          date,
  hints              text[] not null default '{}',  -- 요율·한도가 들어간 짧은 문장(전문은 저장하지 않음)
  image_urls         text[] not null default '{}',
  is_relevant        boolean not null default false, -- 캐시백·충전한도 관련 글인지
  status             text not null default 'new'
                     check (status in ('baseline', 'new', 'extracted', 'reviewed', 'ignored')),
  candidate_rule_ids text[] not null default '{}',  -- 이 글에서 만든 cashback_rules 후보 id
  extract_error      text,
  found_at           timestamptz not null default now(),
  reviewed_at        timestamptz,
  review_note        text,
  unique (source, item_key, version)
);
create index if not exists rule_watch_findings_status_idx on public.rule_watch_findings (status, found_at desc);

-- 서버(service_role)와 관리자만 본다: 정책 없음 → 앱(anon/authenticated)에서는 접근 불가
alter table public.rule_watch_findings enable row level security;

comment on table public.rule_watch_findings is
  '캐시백 규칙 주간 감시 기록. baseline=처음 돌릴 때 이미 있던 글, new=확인 필요, extracted=후보 규칙 생성됨, reviewed=사람이 확인함, ignored=규칙과 무관.';

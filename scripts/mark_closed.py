"""폐업 판정된 가맹점을 DB(merchants)에서 is_active=false 로 바꾼다. 지우지 않으므로 되돌릴 수 있다.

실행:  python -I scripts/mark_closed.py             # 폐업 + 폐업(오래됨) 을 영업 안 함으로
       python -I scripts/mark_closed.py --dry-run   # 몇 곳인지만 보고 DB 는 안 바꿈
선행:  python -I scripts/check_closed.py <인허가 csv 폴더>  -> supabase/seed/closed_check.csv
       (선택) supabase/seed/closed_extra.csv : 인허가 외 근거로 고른 폐업 목록(source_key 열)
       (선택) supabase/seed/closure_suspect.csv : 폐업 의심 목록 -> 숨기지 않고 closure_suspect=true 만 표시
키:    .env.local 의 SUPABASE_SECRET_KEY (화면에 출력하지 않음)
되돌리기: SQL Editor 에서  update public.merchants set is_active = true where not is_active;
주의: upload_merchants.py 는 is_active 를 보내지 않아 다시 올려도 이 표시는 유지된다.
      단, --prune 등으로 줄이 지워졌다가 새로 들어가면 기본값(true)이 되므로 이 스크립트를 다시 실행할 것.
"""
import argparse, csv, json, os, sys
import importlib.util

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('up', os.path.join(ROOT, 'scripts', 'upload_merchants.py'))
up = importlib.util.module_from_spec(spec); spec.loader.exec_module(up)   # read_env, request 재사용


def count(endpoint, key, flt):
    _, h, _ = up.request(f'{endpoint}?select=id&{flt}', key, 'GET', extra={'Prefer': 'count=exact', 'Range': '0-0'})
    return int(h.get('Content-Range', '*/0').split('/')[-1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()

    seed = os.path.join(ROOT, 'supabase', 'seed')
    rows = list(csv.DictReader(open(os.path.join(seed, 'closed_check.csv'), encoding='utf-8-sig')))
    closed = {r['source_key'] for r in rows if r['verdict'].startswith('폐업')}
    print(f'인허가 폐업 {len(closed):,}곳')
    extra = os.path.join(seed, 'closed_extra.csv')   # 인허가 외 근거(교육청·상가정보·카카오)로 고른 폐업 목록
    if os.path.exists(extra):
        ex = {r['source_key'] for r in csv.DictReader(open(extra, encoding='utf-8-sig'))}
        print(f'추가 폐업(closed_extra.csv) {len(ex):,}곳')
        closed |= ex
    closed = sorted(closed)
    print(f'합계 {len(closed):,}곳')
    if args.dry_run:
        return

    env = up.read_env()
    url = env['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/')
    key = env.get('SUPABASE_SERVICE_ROLE_KEY') or env.get('SUPABASE_SECRET_KEY') or ''
    if not key:
        raise SystemExit('.env.local 에 SUPABASE_SECRET_KEY 줄이 없습니다. (키 값은 화면에 나오지 않습니다)')
    endpoint = f'{url}/rest/v1/merchants'

    before = count(endpoint, key, 'is_active=eq.false')
    body = json.dumps({'is_active': False}).encode()
    for i in range(0, len(closed), 200):
        ks = ','.join(closed[i:i + 200])
        up.request(f'{endpoint}?source=eq.public_data&source_key=in.({ks})', key, 'PATCH', body, {'Prefer': 'return=minimal'})
    after = count(endpoint, key, 'is_active=eq.false')
    print(f'영업 안 함: {before:,} -> {after:,}곳 / 영업 중 {count(endpoint, key, "is_active=eq.true"):,}곳')

    # 폐업 의심: 숨기지 않고 closure_suspect=true 만 표시 (추천에서 맨 뒤로). 마이그레이션 20261214000000 이 먼저 필요.
    sus_file = os.path.join(seed, 'closure_suspect.csv')
    if not os.path.exists(sus_file):
        return
    sus = sorted({r['source_key'] for r in csv.DictReader(open(sus_file, encoding='utf-8-sig'))} - set(closed))
    try:
        count(endpoint, key, 'closure_suspect=eq.true')
    except Exception:
        raise SystemExit('closure_suspect 열이 아직 없습니다. SQL Editor 에서 supabase/migrations/20261214000000_closure_suspect.sql 을 먼저 실행하세요.')
    body = json.dumps({'closure_suspect': True}).encode()
    for i in range(0, len(sus), 200):
        ks = ','.join(sus[i:i + 200])
        up.request(f'{endpoint}?source=eq.public_data&source_key=in.({ks})', key, 'PATCH', body, {'Prefer': 'return=minimal'})
    print(f'폐업 의심 표시: {count(endpoint, key, "closure_suspect=eq.true"):,}곳 (목록 {len(sus):,}곳)')


if __name__ == '__main__':
    main()

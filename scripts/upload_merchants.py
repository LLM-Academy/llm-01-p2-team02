"""가맹점 시드를 Supabase 의 merchants 테이블에 올린다 (글자 깨짐 없이, 이미 있는 줄은 덮어쓰기).

대시보드의 'Import data from CSV' 는 한글 글자 중간에서 파일을 잘라 글자가 깨질 수 있어서 쓰지 않는다.
이 스크립트는 파일을 UTF-8 그대로 읽어 JSON 으로 1,000줄씩 보낸다.

사용:  python -I scripts/upload_merchants.py --check      # 열쇠·연결 확인만 (아무것도 쓰지 않음)
       python -I scripts/upload_merchants.py              # 실제로 올리기 (좌표 있는 파일 사용)
       python -I scripts/upload_merchants.py --public     # 좌표 없는 공개용 시드 사용
       python -I scripts/upload_merchants.py --prune      # 올린 뒤, 새 시드에 없는 옛 줄(중복·제외된 가맹점)을 DB 에서 지움

필요: 프로젝트 루트 .env.local 에
  NEXT_PUBLIC_SUPABASE_URL=...            (이미 있음)
  SUPABASE_SECRET_KEY=...  (또는 SUPABASE_SERVICE_ROLE_KEY)  (관리자 열쇠: 올린 뒤에는 이 줄을 지우고 키를 재설정할 것)
열쇠 값은 화면에 출력하지 않는다.
"""
import argparse, csv, json, os, sys, time, urllib.error, urllib.request

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(ROOT, 'supabase', 'seed')
BATCH = 1000


def read_env():
    env = {}
    for line in open(os.path.join(ROOT, '.env.local'), encoding='utf-8'):
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def b(v):
    return str(v).strip().lower() == 'true'


def n(v):
    v = (v or '').strip()
    return v or None


def to_row(r):
    return {
        'source': r['source'], 'source_key': r['source_key'], 'name': r['name'],
        'industry_raw': n(r['industry_raw']), 'category_key': r['category_key'],
        'address': n(r['address']), 'gu': r['gu'], 'dong': n(r['dong']), 'sub_type': n(r['sub_type']), 'rec_group': n(r['rec_group']),
        'is_franchise': b(r['is_franchise']), 'is_good_price': b(r['is_good_price']),
        'is_location_approx': b(r['is_location_approx']), 'location': n(r['location']),
    }


def request(url, key, method='GET', body=None, extra=None):
    # 새 방식 키(sb_secret_...)는 JWT가 아니라서 apikey 헤더에만 넣는다. 예전 service_role 키(eyJ...)는 둘 다 넣는다.
    headers = {'apikey': key}
    if not key.startswith('sb_'):
        headers['Authorization'] = f'Bearer {key}'
    if body is not None:
        headers['Content-Type'] = 'application/json; charset=utf-8'
    headers.update(extra or {})
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.status, dict(resp.headers), resp.read()


def explain(e):
    try:
        msg = e.read().decode('utf-8', 'replace')[:600]
    except Exception:
        msg = ''
    return f'HTTP {e.code}: {msg}'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='연결·열쇠 확인만 하고 아무것도 쓰지 않음')
    ap.add_argument('--public', action='store_true', help='좌표 없는 공개용 시드 사용')
    ap.add_argument('--prune', action='store_true', help='새 시드에 없는 옛 줄을 DB 에서 지움 (중복 정리·제외 분류 반영)')
    args = ap.parse_args()

    env = read_env()
    url = ((env.get('NEXT_PUBLIC_SUPABASE_URL') or env.get('EXPO_PUBLIC_SUPABASE_URL')) or '').rstrip('/')
    key = env.get('SUPABASE_SERVICE_ROLE_KEY') or env.get('SUPABASE_SECRET_KEY') or ''
    if not url:
        raise SystemExit('.env.local 에 NEXT_PUBLIC_SUPABASE_URL 이 없습니다.')
    if not key:
        raise SystemExit('.env.local 에 SUPABASE_SECRET_KEY(또는 SUPABASE_SERVICE_ROLE_KEY) 줄이 없습니다. (키 값은 화면에 나오지 않습니다)')
    endpoint = f'{url}/rest/v1/merchants'

    try:
        _, h, _ = request(endpoint + '?select=id&limit=1', key, 'GET', extra={'Prefer': 'count=exact', 'Range': '0-0'})
        print('연결 성공. 지금 merchants 에 들어 있는 줄 수:', h.get('Content-Range', '?').split('/')[-1])
    except urllib.error.HTTPError as e:
        raise SystemExit('연결 실패 - ' + explain(e) + '\n(열쇠가 맞는지, 앞뒤에 공백·따옴표가 없는지 확인하세요)')
    if args.check:
        print('확인 완료(아무것도 쓰지 않았습니다).')
        return

    name = 'merchants_seed.csv' if args.public else 'merchants_seed.local.csv'
    rows = [to_row(r) for r in csv.DictReader(open(os.path.join(SEED_DIR, name), encoding='utf-8', newline=''))]
    print(f'{name}: {len(rows):,}줄을 {BATCH:,}줄씩 올립니다 (이미 있는 줄은 덮어쓰기).')

    sent = 0
    for i in range(0, len(rows), BATCH):
        chunk = rows[i:i + BATCH]
        body = json.dumps(chunk, ensure_ascii=False).encode('utf-8')
        for attempt in range(4):
            try:
                request(endpoint + '?on_conflict=source,source_key', key, 'POST', body,
                        {'Prefer': 'resolution=merge-duplicates,return=minimal'})
                break
            except urllib.error.HTTPError as e:
                if attempt == 3 or e.code in (400, 401, 403, 404, 409, 422):
                    raise SystemExit(f'{i + 1:,}번째 줄 근처에서 실패 - ' + explain(e))
                time.sleep(2 * (attempt + 1))
            except Exception as e:  # 네트워크 일시 오류
                if attempt == 3:
                    raise SystemExit(f'{i + 1:,}번째 줄 근처에서 실패 - {type(e).__name__}')
                time.sleep(2 * (attempt + 1))
        sent += len(chunk)
        print(f'  {sent:,} / {len(rows):,}', flush=True)

    if args.prune:
        prune(endpoint, key, {r['source_key'] for r in rows})

    _, h, _ = request(endpoint + '?select=id&limit=1', key, 'GET', extra={'Prefer': 'count=exact', 'Range': '0-0'})
    print('완료. 지금 merchants 에 들어 있는 줄 수:', h.get('Content-Range', '?').split('/')[-1])


def prune(endpoint, key, keep):
    """DB 의 public_data 줄 중 새 시드에 없는 것을 지운다. 다른 표(결제·즐겨찾기 등)가 가리키는 줄은 DB 가 거절하므로 멈춘다."""
    have, start = [], 0
    while True:
        _, _, body = request(endpoint + '?select=source_key&source=eq.public_data&order=id', key, 'GET',
                             extra={'Range-Unit': 'items', 'Range': f'{start}-{start + 999}'})
        page = json.loads(body)
        have += [x['source_key'] for x in page]
        if len(page) < 1000:
            break
        start += 1000
    stale = [k for k in have if k not in keep]
    print(f'DB 에 있던 공공데이터 {len(have):,}줄 중 새 시드에 없는 옛 줄 {len(stale):,}개를 지웁니다.')
    for i in range(0, len(stale), 100):
        ks = ','.join(stale[i:i + 100])        # source_key 는 영문·숫자·'-' 만 있어 따옴표가 필요 없다
        try:
            request(endpoint + f'?source=eq.public_data&source_key=in.({ks})', key, 'DELETE', extra={'Prefer': 'return=minimal'})
        except urllib.error.HTTPError as e:
            raise SystemExit(f'지우다 멈춤 - ' + explain(e))
    print('옛 줄 삭제 완료.')


if __name__ == '__main__':
    main()

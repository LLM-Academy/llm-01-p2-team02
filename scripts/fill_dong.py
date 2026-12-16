"""동(법정동)이 비어 있는 가맹점의 동을 채운다 (build_merchants.py 가 결과를 읽어 간다).

순서 (앞 방법으로 못 구한 것만 다음 방법으로):
  1) 주소 글자에서 찾기     '대전 서구 관저동주공원앙마을…' -> 관저동,  '둔산3동' -> 둔산동 (행정동 표기의 숫자 제거)
  2) 같은 건물(도로명+번호)의 다른 가맹점이 가진 동
  3) 카카오 '좌표 -> 행정구역' (coord2regioncode)로 좌표가 놓인 법정동 확인   (키: .env.local 의 KAKAO_REST_API_KEY)

실행:  python -I scripts/fill_dong.py            # 1·2번만 (키 필요 없음)
       python -I scripts/fill_dong.py --kakao    # 3번까지 (남은 곳만 카카오에 물어봄, 수십 건)
결과:  supabase/seed/dong_fill.csv  (address, gu, dong, method)
"""
import argparse, csv, json, os, re, sys, collections, urllib.error, urllib.parse, urllib.request

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(ROOT, 'supabase', 'seed')
OUT = os.path.join(SEED_DIR, 'dong_fill.csv')

# build_merchants.py 와 같은 규칙을 쓰기 위해 함수·표를 소스에서 그대로 가져온다 (build_merchants 는 import 하면 전체가 실행되기 때문)
_src = open(os.path.join(ROOT, 'scripts', 'build_merchants.py'), encoding='utf-8').read()
_ns = {'re': re, 'csv': csv, 'os': os, 'collections': collections}
for a, b in (('def ns(s)', '# -----'), ('ROAD = re.compile', 'def nname'), ('LEGAL_DONG = {', 'def dong_of')):
    i = _src.index(a)
    exec(_src[i:_src.index(b, i)], _ns)
LEGAL_DONG, DONG_TYPO, road_key = _ns['LEGAL_DONG'], _ns['DONG_TYPO'], _ns['road_key']


def clean_address(a):
    return re.sub(r'\s+', ' ', re.split(r'[,(]', a)[0]).strip()


def dong_from_text(addr, gu):
    """구 바로 뒤에 붙은 동 이름(공식 법정동만). 행정동 표기 '둔산3동'은 숫자를 떼 '둔산동'으로."""
    m = re.search(r'구\s*(.+)', addr)
    if not m:
        return ''
    t = m.group(1).strip()
    m2 = re.match(r'([가-힣]{1,5})\d동', t)               # 둔산3동, 월평2동, 법2동 ...
    if m2 and m2.group(1) + '동' in LEGAL_DONG[gu]:
        return m2.group(1) + '동'
    for d in sorted(LEGAL_DONG[gu], key=len, reverse=True):
        if t.startswith(d) and not re.match(r'[로길]', t[len(d):len(d) + 1]):   # '대동로' 같은 도로명은 동이 아님
            return d
    return ''


# 자동으로 못 구한 주소를 카카오 주소·키워드 검색 결과와 주소 글자로 확인해 손으로 정한 값
MANUAL = {
    '대전 동구 동서대로1722 213.호': ('동구', '가양동'),
    '대전 서구 갈마로갈마동379-4번지 펜타A동 401호': ('서구', '갈마동'),
    '대전 유성구 대덕대로48, 엑스포과학공원 내 한빛광장': ('유성구', '도룡동'),
    '대전 유성구 북유성대로10,지상,1층': ('유성구', '죽동'),          # 가맹점 이름이 '고봉민김밥인(죽동점)'
    '대전 유성구 대학로홍인타워 1617호': ('유성구', '봉명동'),      # 카카오 키워드 검색: 홍인타워 = 봉명동 536-9 (추정)
}


def load_key():
    for line in open(os.path.join(ROOT, '.env.local'), encoding='utf-8'):
        if line.startswith('KAKAO_REST_API_KEY='):
            return line.split('=', 1)[1].strip().strip('"').strip("'")
    raise SystemExit('.env.local 에 KAKAO_REST_API_KEY 가 없습니다.')


def reverse(key, lng, lat):
    url = 'https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?' + urllib.parse.urlencode({'x': lng, 'y': lat})
    req = urllib.request.Request(url, headers={'Authorization': f'KakaoAK {key}'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            docs = json.load(r).get('documents') or []
    except urllib.error.HTTPError as e:
        raise SystemExit(f'카카오 호출 실패 HTTP {e.code}')
    for d in docs:
        if d.get('region_type') == 'B':      # B = 법정동, H = 행정동
            return d.get('region_1depth_name', ''), d.get('region_2depth_name', ''), d.get('region_3depth_name', '')
    return '', '', ''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kakao', action='store_true')
    args = ap.parse_args()

    rows = list(csv.DictReader(open(os.path.join(SEED_DIR, 'merchants_seed.csv'), encoding='utf-8')))
    nb = collections.defaultdict(set)
    for r in rows:
        if r['dong']:
            k = road_key(r['address'])
            if k:
                nb[k].add(r['dong'])

    coords = {}
    for fn in ('geocode_cache.csv', 'keyword_matches.csv'):
        p = os.path.join(SEED_DIR, fn)
        if os.path.exists(p):
            for c in csv.DictReader(open(p, encoding='utf-8')):
                if c.get('lng') and c.get('lat'):
                    coords.setdefault(c['address'], (c['lng'], c['lat']))

    # 이전에 구한 결과는 보존한다 (시드에는 이미 그 동이 들어 있어서, 다시 돌려도 지워지지 않게)
    result, todo = {}, []
    if os.path.exists(OUT):
        for c in csv.DictReader(open(OUT, encoding='utf-8')):
            result[c['address']] = (c['gu'], c['dong'], c['method'])
    for r in rows:
        if r['dong'] or r['address'] in result:
            continue
        a, gu = r['address'], r['gu']
        d = dong_from_text(a, gu)
        if d:
            result[a] = (gu, d, '주소글자')
            continue
        k = road_key(a)
        s = nb.get(k, set()) if k else set()
        if len(s) == 1:
            result[a] = (gu, next(iter(s)), '같은건물')
            continue
        todo.append(r)
    for r in todo:
        if r['address'] in MANUAL:
            result[r['address']] = (*MANUAL[r['address']], '수기확인')
    todo = [r for r in todo if r['address'] not in MANUAL]
    todo_addr = sorted({r['address'] for r in todo})
    print(f'동이 빈 가맹점 {sum(1 for r in rows if not r["dong"])}건, 새로 구할 주소 {len(todo_addr)}개 (이미 구해 둔 {len(result)}개 포함)')

    miss = []
    if args.kakao and todo_addr:
        key = load_key()
        gu_of = {r['address']: r['gu'] for r in todo}
        for a in todo_addr:
            c = coords.get(clean_address(a))
            if not c:
                miss.append((a, '좌표 없음'))
                continue
            _, g2, d = reverse(key, *c)
            d = DONG_TYPO.get(re.sub(r'\d', '', d), re.sub(r'\d', '', d))
            if d in LEGAL_DONG[gu_of[a]] and g2 == gu_of[a]:
                result[a] = (gu_of[a], d, '카카오좌표')
            else:
                miss.append((a, f'카카오 결과 {g2} {d}'))
        print(f'카카오로 {sum(1 for v in result.values() if v[2] == "카카오좌표")}개 해결, 못 구한 주소 {len(miss)}개')
        for a, why in miss:
            print('  못 구함:', a, '|', why)
    elif todo_addr:
        print('  (카카오 단계는 --kakao 를 붙여야 실행됩니다)')

    with open(OUT, 'w', encoding='utf-8', newline='') as fh:
        w = csv.writer(fh)
        w.writerow(['address', 'gu', 'dong', 'method'])
        for a, (gu, d, m) in sorted(result.items()):
            w.writerow([a, gu, d, m])
    print('저장:', OUT, '/', collections.Counter(v[2] for v in result.values()))


if __name__ == '__main__':
    main()

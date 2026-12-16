"""가맹점 ↔ 소상공인시장진흥공단 상가(상권)정보(영업 중인 상가 목록, 분기별) 대조. (읽기만, DB 안 건드림)
사용: python -I scripts/check_closed_sanga.py <상가정보_대전 csv> [--kakao]
  csv: data.go.kr 15083033 zip 안의 '..._대전_YYYYMM.csv' (utf-8)
  --kakao: 상가정보에 없는 가게를 카카오 키워드 검색(가게 좌표 300m 안)으로 한 번 더 찾는다 (결과는 캐시에 저장)
판정 열 in_sanga:
  있음   같은 주소(도로명+번호 또는 동+지번)에 이름이 비슷한 상가가 있음
  이전   주소는 다르지만 같은 구에 같은 이름(정규화 후 완전히 같음)이 있음
  없음   상가정보에 없음
선행: scripts/check_closed.py 결과 supabase/seed/closed_check.csv (인허가 판정을 같이 붙여 보정에 씀)
결과: supabase/seed/closed_check_sanga.csv
"""
import csv, importlib.util, json, os, re, sys, time, urllib.parse, urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
KAKAO = '--kakao' in sys.argv
SEED = os.path.join(ROOT, 'supabase', 'seed')
CACHE = os.path.join(SEED, 'kakao_alive_cache.csv')   # 좌표 기반 검색 결과 -> git 제외

spec = importlib.util.spec_from_file_location('geo', os.path.join(ROOT, 'scripts', 'geocode_merchants.py'))
geo = importlib.util.module_from_spec(spec); spec.loader.exec_module(geo)

ROAD = re.compile(r'([가-힣A-Za-z0-9.]+?(?:로|길))\s*(\d+(?:-\d+)?)')
JIBUN = re.compile(r'([가-힣0-9.]+?(?:동|가|리))\s*(?:산\s*)?(\d+(?:-\d+)?)')


def gu_of(addr):
    m = re.search(r'(동구|중구|서구|유성구|대덕구)', addr or '')
    return m.group(1) if m else ''


def keys(addr, jibun=False):
    out = set()
    if not addr:
        return out
    g = gu_of(addr)
    body = (addr.split(g, 1)[1] if g else addr).split('(')[0].split(',')[0]
    if not jibun:
        m = ROAD.search(body)
        if m:
            out.add(('R', g, m.group(1), m.group(2)))
    m = JIBUN.search(body)
    if m and (jibun or not out):
        out.add(('J', g, m.group(1), m.group(2)))
    return out


# 1) 상가정보 읽기
by_key, by_name = defaultdict(list), defaultdict(list)
n = 0
for r in csv.DictReader(open(SRC, encoding='utf-8-sig')):
    name = (r['상호명'] + ' ' + r['지점명']).strip()
    rec = (name, r['상호명'])
    for k in keys(r['도로명주소']) | keys(r['지번주소'], jibun=True):
        by_key[k].append(rec)
    by_name[(r['시군구명'], geo._norm_name(r['상호명']))].append(r['도로명주소'])
    n += 1


def in_sanga(m):
    for k in keys(m['address']):
        for full, base in by_key.get(k, ()):
            if geo._similar(m['name'], full) or geo._similar(m['name'], base):
                return '있음', full
    hit = by_name.get((m['gu'], geo._norm_name(m['name'])))
    return ('이전', hit[0]) if hit else ('없음', '')


# 2) 모든 가맹점 대조 (인허가 판정은 보정용으로 붙임)
lic = {r['source_key']: r['verdict'] for r in csv.DictReader(open(os.path.join(SEED, 'closed_check.csv'), encoding='utf-8-sig'))}
rows = list(csv.DictReader(open(os.path.join(SEED, 'merchants_seed.csv'), encoding='utf-8-sig')))
out = []
for m in rows:
    v, nm = in_sanga(m)
    out.append({'source_key': m['source_key'], 'name': m['name'], 'address': m['address'], 'gu': m['gu'],
                'industry_raw': m['industry_raw'], 'category_key': m['category_key'],
                'license_verdict': lic.get(m['source_key'], ''), 'in_sanga': v, 'sanga_name': nm, 'kakao': ''})

# 3) (선택) 상가정보에 없고 인허가로도 판정 안 된 가게만 카카오로 한 번 더
if KAKAO:
    key = geo.load_key()
    coord = {}
    for r in csv.DictReader(open(os.path.join(SEED, 'merchants_seed.local.csv'), encoding='utf-8-sig')):
        mm = re.search(r'POINT\(([\d.]+) ([\d.]+)\)', r['location'] or '')
        if mm and r['is_location_approx'] not in ('true', 'True'):
            coord[r['source_key']] = (mm.group(1), mm.group(2))
    cache = {}
    if os.path.exists(CACHE):
        cache = {r['source_key']: r['kakao'] for r in csv.DictReader(open(CACHE, encoding='utf-8-sig'))}

    def look(o):
        if o['source_key'] in cache:
            return o['source_key'], cache[o['source_key']]
        x, y = coord[o['source_key']]
        q = re.sub(r'\(.*?\)|주식회사|㈜', ' ', o['name']).strip() or o['name']
        url = 'https://dapi.kakao.com/v2/local/search/keyword.json?' + urllib.parse.urlencode(
            {'query': q, 'x': x, 'y': y, 'radius': 300, 'sort': 'distance'})
        for a in range(5):
            try:
                req = urllib.request.Request(url, headers={'Authorization': f'KakaoAK {key}'})
                docs = json.load(urllib.request.urlopen(req, timeout=15))['documents']
                return o['source_key'], ('있음' if any(geo._similar(o['name'], d['place_name']) for d in docs) else '없음')
            except urllib.error.HTTPError as e:
                if e.code in (401, 403):
                    raise SystemExit(f'카카오 키 인증 실패(HTTP {e.code})')
                time.sleep(2 * (a + 1))
            except Exception:
                time.sleep(2 * (a + 1))
        return o['source_key'], ''   # 실패는 빈칸 (캐시에 안 남김)

    todo = [o for o in out if o['in_sanga'] == '없음' and o['license_verdict'] in ('못 맞춤', '판단 어려움', '')
            and o['source_key'] in coord]
    print(f'카카오 확인 대상 {len(todo):,}곳 (캐시 {sum(1 for o in todo if o["source_key"] in cache):,})')
    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(look, todo))
    cache.update({k: v for k, v in res.items() if v})
    with open(CACHE, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['source_key', 'kakao']); w.writerows(sorted(cache.items()))
    for o in out:
        o['kakao'] = res.get(o['source_key'], '')

with open(os.path.join(SEED, 'closed_check_sanga.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)

# 4) 요약
print(f'상가정보 {n:,}곳, 가맹점 {len(out):,}곳')
print('\n[보정] 인허가 판정별 상가정보에 있는 비율')
for lv in ('영업', '폐업', '폐업(오래됨)'):
    g = [o for o in out if o['license_verdict'] == lv]
    c = Counter(o['in_sanga'] for o in g)
    print(f'  {lv:10s} {len(g):6,}곳 | 있음 {c["있음"]/len(g):.0%} 이전 {c["이전"]/len(g):.0%} 없음 {c["없음"]/len(g):.0%}')
t = [o for o in out if o['license_verdict'] in ('못 맞춤', '판단 어려움')]
c = Counter(o['in_sanga'] for o in t)
print(f'\n[대상] 인허가로 판정 못 한 {len(t):,}곳: 있음 {c["있음"]:,} / 이전 {c["이전"]:,} / 없음 {c["없음"]:,}')
if KAKAO:
    k = Counter(o['kakao'] for o in t if o['in_sanga'] == '없음')
    print(f'  상가정보에 없는 곳 중 카카오맵: 있음 {k["있음"]:,} / 없음 {k["없음"]:,} / 좌표없음·실패 {k[""]:,}')

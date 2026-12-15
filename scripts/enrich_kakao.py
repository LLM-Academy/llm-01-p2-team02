"""카카오 로컬 API '키워드 검색'으로 시드의 빈틈을 메운다 (build_merchants.py 가 결과 파일을 읽어 간다).

실행:  python -I scripts/enrich_kakao.py coords      # 대략 위치(좌표 못 찾은) 가맹점의 좌표 찾기
       python -I scripts/enrich_kakao.py category    # 업종이 '기타'인 가맹점의 카테고리를 카카오 분류로 보충
       python -I scripts/enrich_kakao.py names       # 이름이 한 글자인 가맹점의 상호 보충
       python -I scripts/enrich_kakao.py all
        (--limit N 으로 앞의 N건만 시험)
선행:  python -I scripts/build_merchants.py 를 먼저 한 번 실행해 merchants_seed.local.csv 가 있어야 한다.
키:    .env.local 의 KAKAO_REST_API_KEY (화면에 출력하지 않음)
결과:  supabase/seed/kakao_extra_coords.csv (좌표 포함 -> git 제외), kakao_category.csv, kakao_names.csv

원칙: 이름·주소가 둘 다 맞을 때만 받아들인다(엉뚱한 가게로 바뀌는 것보다 그대로 두는 게 낫다).
"""
import argparse, csv, importlib.util, json, os, re, sys, threading, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_DIR = os.path.join(ROOT, 'supabase', 'seed')
LOCAL = os.path.join(SEED_DIR, 'merchants_seed.local.csv')

_spec = importlib.util.spec_from_file_location('geo', os.path.join(ROOT, 'scripts', 'geocode_merchants.py'))
geo = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(geo)          # load_key, clean_address, _similar, _norm_name 재사용

KEYWORD_URL = 'https://dapi.kakao.com/v2/local/search/keyword.json'
ADDRESS_URL = 'https://dapi.kakao.com/v2/local/search/address.json'
LOCK = threading.Lock()


def api(key, url, **params):
    req = urllib.request.Request(url + '?' + urllib.parse.urlencode(params), headers={'Authorization': f'KakaoAK {key}'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return (json.load(r).get('documents')) or []
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(1.5 * (attempt + 1)); continue
            if e.code in (401, 403):
                raise SystemExit(f'키 인증 실패(HTTP {e.code}).')
            return []
        except Exception:
            time.sleep(1 + attempt)
    return []


def road_part(addr):
    """'대전 서구 도산로266 (가장동)' -> '도산로 266' (도로명 + 번호)"""
    m = re.search(r'([가-힣]+(?:\d+번)?(?:로|길))\s?(\d+(?:-\d+)?)', addr)
    return f'{m.group(1)} {m.group(2)}' if m else ''


def load_rows():
    return list(csv.DictReader(open(LOCAL, encoding='utf-8')))


def run(items, fn, workers, label):
    n = [0]

    def wrap(it):
        r = fn(it)
        with LOCK:
            n[0] += 1
            if n[0] % 200 == 0:
                print(f'  {label} {n[0]:,}/{len(items):,}', flush=True)
        return r

    with ThreadPoolExecutor(workers) as ex:
        return [r for r in ex.map(wrap, items) if r]


# ------------------------------------------------------------------ 1) 대략 위치 -> 좌표
def jibun_query(addr, gu):
    """'대전 동구 판암2동678-27' -> '대전 동구 판암동 678-27' (지번 주소)"""
    m = re.search(r'구\s*([가-힣]+?)\d?동\s?(\d+(?:-\d+)?)', addr)
    return f'대전 {gu} {m.group(1)}동 {m.group(2)}' if m else ''


def find_coord(key, r):
    gu, dong, name, addr = r['gu'], r['dong'], r['name'], r['address']
    road = road_part(addr)
    base = re.sub(r'\(주\)|주식회사|\(유\)', '', name)
    tries = []
    jb = jibun_query(addr, gu)
    if jb:
        tries.append(('address', jb))
    if road:
        tries.append(('address', f'대전 {gu} {road}'))
        tries.append(('keyword', f'{road} {base}'))
    tries.append(('keyword', f'대전 {gu} {dong} {base}'))
    for kind, q in tries:
        docs = api(key, ADDRESS_URL if kind == 'address' else KEYWORD_URL, query=q, size=5)
        for d in docs:
            an = d.get('address_name') or (d.get('address') or {}).get('address_name', '')
            if f'대전 {gu}' not in an and f'대전광역시 {gu}' not in an:
                continue
            if kind == 'address':
                return {'address': geo.clean_address(addr), 'lng': d['x'], 'lat': d['y'], 'method': 'address_retry'}
            rn = d.get('road_address_name', '')
            if (road and road.replace(' ', '') in rn.replace(' ', '')) or geo._similar(name, d.get('place_name', '')):
                return {'address': geo.clean_address(addr), 'lng': d['x'], 'lat': d['y'], 'method': 'keyword_retry'}
    return None


def do_coords(key, workers, limit):
    rows = [r for r in load_rows() if r['is_location_approx'] == 'true' or not r['location']]
    seen, targets = set(), []
    for r in rows:
        a = geo.clean_address(r['address'])
        if a not in seen:
            seen.add(a); targets.append(r)
    targets = targets[:limit] if limit else targets
    print(f'좌표 찾기 대상: 주소 {len(targets):,}개')
    res = run(targets, lambda r: find_coord(key, r), workers, '좌표')
    with open(os.path.join(SEED_DIR, 'kakao_extra_coords.csv'), 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['address', 'lng', 'lat', 'method'])
        w.writeheader(); w.writerows(res)
    print(f'좌표 찾음 {len(res):,}개 / 못 찾음 {len(targets) - len(res):,}개')


# ------------------------------------------------------------------ 2) 기타 -> 카테고리
GROUP2CAT = {'CE7': 'cafe', 'HP8': 'hospital', 'PM9': 'hospital', 'CS2': 'mart', 'MT1': 'mart', 'SC4': 'academy', 'AC5': 'academy',
             'AD5': 'stay', 'OL7': 'gas', 'CT1': 'culture', 'AG2': 'realty'}
NAME2CAT = [  # 카카오 category_name 안의 글자 -> 카테고리 (앞에서부터)
    ('cafe', r'카페|제과|베이커리'), ('snack', r'분식'), ('restaurant', r'음식점'),
    ('hospital', r'병원|의원|약국|한의원'), ('academy', r'학원|교육|교습'),
    ('beauty', r'미용|뷰티|헤어|네일|피부|세탁|화장품'), ('sports', r'헬스|스포츠|체육|요가|필라테스'),
    ('car', r'자동차|정비|카센터|타이어'), ('home', r'인테리어|가구|가전|건축|철물|설비'),
    ('fashion', r'의류|패션|안경|신발|가방|귀금속'), ('baby', r'산후|육아|아동복|유아'),
    ('culture', r'서점|문화|공연|사진|악기|예술'), ('leisure', r'여행|레저|오락|노래|당구|게임|낚시'),
    ('mart', r'슈퍼|마트|식료품|농산물|정육|수산'), ('appliance', r'통신|휴대폰|컴퓨터'),
    ('realty', r'부동산'), ('stay', r'숙박|호텔|모텔|펜션'), ('gas', r'주유소'),
]


def cat_of(doc):
    g = doc.get('category_group_code', '')
    if g in GROUP2CAT:
        return GROUP2CAT[g]
    cn = doc.get('category_name', '')
    for cat, p in NAME2CAT:
        if re.search(p, cn):
            return cat
    return ''


def find_category(key, r):
    gu, dong, name, addr = r['gu'], r['dong'], r['name'], r['address']
    road = road_part(addr)
    for q in (f'대전 {gu} {dong} {name}', f'{road} {name}' if road else ''):
        if not q:
            continue
        for d in api(key, KEYWORD_URL, query=q, size=5):
            an = d.get('address_name', '')
            if f'대전 {gu}' not in an or not geo._similar(name, d.get('place_name', '')):
                continue
            rn = d.get('road_address_name', '').replace(' ', '')
            if road and road.replace(' ', '') not in rn and dong not in an:      # 주소도 같은 동·같은 도로여야 한다
                continue
            c = cat_of(d)
            if c and c != 'etc':
                return {'source_key': r['source_key'], 'name': name, 'place_name': d['place_name'],
                        'group': d.get('category_group_code', ''), 'category_name': d.get('category_name', ''), 'new_category': c}
    return None


def do_category(key, workers, limit):
    rows = [r for r in load_rows() if r['category_key'] == 'etc']
    rows = rows[:limit] if limit else rows
    print(f"카테고리 보충 대상: '기타' {len(rows):,}건")
    res = run(rows, lambda r: find_category(key, r), workers, '카테고리')
    with open(os.path.join(SEED_DIR, 'kakao_category.csv'), 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['source_key', 'name', 'place_name', 'group', 'category_name', 'new_category'])
        w.writeheader(); w.writerows(res)
    import collections
    print(f'분류 찾음 {len(res):,}건 / 그대로 기타 {len(rows) - len(res):,}건', dict(collections.Counter(x["new_category"] for x in res).most_common()))


# ------------------------------------------------------------------ 2-2) 세부 분류가 비어 있는 음식점 -> 카카오 음식점 분류
FOOD_GROUP = [  # 카카오 category_name 안의 글자 -> rec_group (앞에서부터). 분식·카페는 카테고리가 달라 건드리지 않는다.
    ('pub', r'술집|이자카야|호프|요리주점|포장마차|오뎅'), ('chicken', r'치킨'), ('chinese', r'중식'), ('japanese', r'일식|초밥|돈까스|우동|샤브'),
    ('western', r'양식|피자|스테이크|이탈리안|햄버거'), ('fastfood', r'패스트푸드'), ('buffet', r'뷔페'),
    ('gukbap', r'국밥|곰탕|설렁탕|감자탕|해장국|추어탕'), ('noodle', r'국수|냉면|칼국수|면요리'), ('bbq', r'육류,고기|곱창|막창|닭요리|족발|보쌈'),
    ('raw_fish', r'해물,생선|횟집|회$|조개|장어|아구'), ('korean', r'한식|도시락|백반|찌개|전골|죽'),
]


def find_food(key, r):
    gu, dong, name, addr = r['gu'], r['dong'], r['name'], r['address']
    road = road_part(addr)
    for q in (f'대전 {gu} {dong} {name}', f'{road} {name}' if road else ''):
        if not q:
            continue
        for d in api(key, KEYWORD_URL, query=q, size=5):
            an = d.get('address_name', '')
            if f'대전 {gu}' not in an or not geo._similar(name, d.get('place_name', '')):
                continue
            rn = d.get('road_address_name', '').replace(' ', '')
            if road and road.replace(' ', '') not in rn and dong not in an:
                continue
            cn = d.get('category_name', '')
            if not cn.startswith('음식점'):
                continue
            for g, p in FOOD_GROUP:
                if re.search(p, cn):
                    return {'source_key': r['source_key'], 'name': name, 'place_name': d['place_name'], 'category_name': cn, 'new_group': g}
    return None


def do_food(key, workers, limit):
    rows = [r for r in load_rows() if r.get('rec_group') == 'restaurant_other']
    rows = rows[:limit] if limit else rows
    print(f'음식점 세부 분류 보충 대상: {len(rows):,}건')
    res = run(rows, lambda r: find_food(key, r), workers, '음식점')
    import collections
    path = os.path.join(SEED_DIR, 'kakao_food.csv')
    if limit and os.path.exists(path):
        path = os.path.join(SEED_DIR, 'kakao_food.sample.csv')      # 시험 실행은 본 파일을 덮어쓰지 않는다
    with open(path, 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['source_key', 'name', 'place_name', 'category_name', 'new_group'])
        w.writeheader(); w.writerows(res)
    print(f'분류 찾음 {len(res):,}건 / 그대로 {len(rows) - len(res):,}건', dict(collections.Counter(x['new_group'] for x in res).most_common()))


# ------------------------------------------------------------------ 3) 한 글자 이름 -> 상호
def find_name(key, r):
    name, addr, gu = r['name'].strip(), r['address'], r['gu']
    road = road_part(addr)
    if not road:
        return None
    cands = set()
    for d in api(key, KEYWORD_URL, query=f'대전 {gu} {road}', size=15):
        rn = d.get('road_address_name', '').replace(' ', '')
        pn = d.get('place_name', '').strip()
        # 같은 건물이고, 상호가 그 한 글자로 시작하거나 끝나며(수선집 속 '수' 같은 우연 제외), 카카오 분류가 우리 카테고리와 같을 때만
        if (road.replace(' ', '') in rn and len(pn) > len(name) and (pn.startswith(name) or pn.endswith(name))
                and cat_of(d) == r['category_key']):
            cands.add(pn)
    if len(cands) == 1:
        return {'source_key': r['source_key'], 'old_name': name, 'new_name': next(iter(cands)), 'address': addr}
    return None


def do_names(key, workers, limit):
    rows = [r for r in load_rows() if len(re.sub(r'[^0-9a-z가-힣]', '', r['name'].lower())) <= 1]
    rows = rows[:limit] if limit else rows
    print(f'한 글자 이름 대상: {len(rows):,}건')
    res = run(rows, lambda r: find_name(key, r), workers, '이름')
    with open(os.path.join(SEED_DIR, 'kakao_names.csv'), 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['source_key', 'old_name', 'new_name', 'address'])
        w.writeheader(); w.writerows(res)
    print(f'상호 찾음 {len(res):,}건 / 그대로 {len(rows) - len(res):,}건')
    for x in res[:15]:
        print(f"  {x['old_name']} -> {x['new_name']}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['coords', 'category', 'names', 'food', 'all'])
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--workers', type=int, default=8)
    a = ap.parse_args()
    key = geo.load_key()
    if a.mode in ('coords', 'all'):
        do_coords(key, a.workers, a.limit)
    if a.mode in ('category', 'all'):
        do_category(key, a.workers, a.limit)
    if a.mode in ('food', 'all'):
        do_food(key, a.workers, a.limit)
    if a.mode in ('names', 'all'):
        do_names(key, a.workers, a.limit)


if __name__ == '__main__':
    main()

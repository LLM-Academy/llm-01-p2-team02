"""가맹점 주소 -> 좌표(카카오 로컬 API '주소로 좌표 변환').

실행:  python -I scripts/geocode_merchants.py --limit 50     # 시험(50개 주소만)
       python -I scripts/geocode_merchants.py                # 전체 (중간에 멈춰도 이어서 실행됨)
키:    프로젝트 루트 .env.local 의 KAKAO_REST_API_KEY (화면에 출력하지 않음)
결과:  supabase/seed/geocode_cache.csv  (주소, lng, lat, 상태)  -> build_merchants.py 가 읽어서 시드에 합친다
"""
import argparse, csv, json, os, re, sys, threading, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = os.path.join(ROOT, 'supabase', 'seed', 'merchants_seed.csv')
CACHE = os.path.join(ROOT, 'supabase', 'seed', 'geocode_cache.csv')
URL = 'https://dapi.kakao.com/v2/local/search/address.json'
DAILY_CAP = 95_000          # 카카오 무료 한도(하루 10만 건)보다 조금 아래에서 멈춘다


def load_key():
    for line in open(os.path.join(ROOT, '.env.local'), encoding='utf-8'):
        if line.startswith('KAKAO_REST_API_KEY='):
            k = line.split('=', 1)[1].strip().strip('"').strip("'")
            if k:
                return k
    raise SystemExit('.env.local 에 KAKAO_REST_API_KEY 가 없습니다.')


def clean_address(a):           # 동·호수 꼬리 제거: '대전 서구 갈마로147번길45-18, 1층 102호 (갈마동)' -> '대전 서구 갈마로147번길45-18'
    return re.sub(r'\s+', ' ', re.split(r'[,(]', a)[0]).strip()


def spaced(a):                  # '갈마로147번길45-18' -> '갈마로 147번길 45-18'
    return re.sub(r'(번길)(\d)', r'\1 \2', re.sub(r'(로|길)(\d)', r'\1 \2', a))


def call(key, query):
    req = urllib.request.Request(URL + '?' + urllib.parse.urlencode({'query': query, 'size': 1}),
                                 headers={'Authorization': f'KakaoAK {key}'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(1.5 * (attempt + 1)); continue
            if e.code in (401, 403):
                raise SystemExit(f'키 인증 실패(HTTP {e.code}). 카카오맵 사용 설정(ON)과 REST API 키를 확인하세요.')
            return None
        except Exception:
            time.sleep(1 + attempt)
    return None


def geocode(key, addr):
    """-> (lng, lat, status)"""
    for q, tag in ((addr, 'ok'), (spaced(addr), 'ok_spaced')):
        d = call(key, q)
        if d is None:
            return '', '', 'error'
        docs = d.get('documents') or []
        if docs:
            return docs[0]['x'], docs[0]['y'], tag
        if spaced(addr) == addr:
            break
    return '', '', 'not_found'


def variants(addr, gu, dong):
    """실패한 주소를 고쳐 쓴 후보들 (앞에서부터 시도)."""
    out = []
    s = spaced(addr)
    # 1) 첫 번지 숫자까지만 남기고 건물명·호수·'번지' 제거
    m = re.match(r'^(.*?(?:로|길)\s*\d+(?:번길)?\s*\d*(?:-\d+)?)', s)
    if m:
        out.append(re.sub(r'번지', '', m.group(1)).strip())
    # 2) 도로명 주소 뒤에 동을 붙이기 (도로가 여러 동에 걸칠 때)
    if dong:
        out.append(f'{s} {dong}')
    # 3) 지번 주소: '관평동914-915번지 …' -> '대전 유성구 관평동 914-915'
    j = re.search(r'([가-힣0-9]+동)\s*(\d+(?:-\d+)?)', addr)
    if j and gu:
        out.append(f'대전 {gu} {j.group(1)} {j.group(2)}')
    seen, uniq = {addr, s}, []
    for q in out:
        if q and q not in seen:
            seen.add(q); uniq.append(q)
    return uniq


def retry_failed(key, workers):
    """캐시에서 not_found 인 주소만 고쳐서 다시 시도하고, 결과를 캐시에 덮어쓴다."""
    rows = list(csv.DictReader(open(CACHE, encoding='utf-8')))
    meta = {}
    for r in csv.DictReader(open(SEED, encoding='utf-8')):
        meta.setdefault(clean_address(r['address']), (r['gu'], r['dong']))
    bad = [r for r in rows if r['status'] == 'not_found']
    print(f'다시 시도할 주소 {len(bad):,}개', flush=True)
    stats = {'ok_retry': 0, 'not_found': 0}

    def work(r):
        gu, dong = meta.get(r['address'], ('', ''))
        for q in variants(r['address'], gu, dong):
            d = call(key, q)
            docs = (d or {}).get('documents') or []
            if docs:
                r['lng'], r['lat'], r['status'] = docs[0]['x'], docs[0]['y'], 'ok_retry'
                stats['ok_retry'] += 1
                return
        stats['not_found'] += 1

    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(work, bad))
    with open(CACHE, 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['address', 'lng', 'lat', 'status'])
        w.writeheader(); w.writerows(rows)
    print(f'재시도 결과: {stats}')


KEYWORD_URL = 'https://dapi.kakao.com/v2/local/search/keyword.json'


def _norm_name(s):
    return re.sub(r'[^0-9a-z가-힣]', '', re.sub(r'\(.*?\)', '', s or '').lower())


def _similar(a, b):
    """엄격한 이름 비교: 같거나, 한쪽이 다른 쪽에 포함되되 짧은 쪽이 3글자 이상이고 길이 비율 0.6 이상, 또는 유사도 0.75 이상."""
    import difflib
    a, b = _norm_name(a), _norm_name(b)
    if not a or not b:
        return False
    if a == b:
        return True
    short, long_ = (a, b) if len(a) <= len(b) else (b, a)
    if short in long_ and len(short) >= 3 and len(short) / len(long_) >= 0.6:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.75


def retry_keyword(key, workers):
    """주소로 못 찾은 곳을 '가게 이름 + 구 + 동' 키워드 검색으로 찾는다.
    같은 구 안에 있고 가게 이름이 비슷한 결과만 인정한다(엉뚱한 지점 방지)."""
    rows = list(csv.DictReader(open(CACHE, encoding='utf-8')))
    bad = {r['address'] for r in rows if r['status'] in ('not_found', 'ok_keyword')}  # 키워드 결과는 매번 다시 판정
    by_addr = {}
    for r in csv.DictReader(open(SEED, encoding='utf-8')):
        a = clean_address(r['address'])
        if a in bad:
            by_addr.setdefault(a, []).append((r['name'], r['gu'], r['dong']))
    print(f'키워드 검색 대상: 주소 {len(by_addr):,}개 / 가맹점 {sum(len(v) for v in by_addr.values()):,}건', flush=True)
    found, calls = {}, [0]
    lock = threading.Lock()

    def work(item):
        addr, shops = item
        for name, gu, dong in shops:
            q = f'대전 {gu} {dong} {name}'.strip()
            req = urllib.request.Request(KEYWORD_URL + '?' + urllib.parse.urlencode({'query': q, 'size': 5}),
                                         headers={'Authorization': f'KakaoAK {key}'})
            d = None
            for attempt in range(4):
                try:
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        d = json.load(resp)
                    break
                except urllib.error.HTTPError as e:
                    if e.code == 429:
                        time.sleep(1.5 * (attempt + 1)); continue
                    if e.code in (401, 403):
                        raise SystemExit(f'키 인증 실패(HTTP {e.code}).')
                    break
                except Exception:
                    time.sleep(1 + attempt)
            with lock:
                calls[0] += 1
            for doc in (d or {}).get('documents') or []:
                if f'대전 {gu}' in doc.get('address_name', '') and _similar(name, doc.get('place_name', '')):
                    with lock:
                        found[addr] = (doc['x'], doc['y'], name, doc['place_name'])
                    return

    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(work, by_addr.items()))
    for r in rows:
        if r['status'] == 'ok_keyword':
            r['lng'], r['lat'], r['status'] = '', '', 'not_found'
        if r['address'] in found:
            r['lng'], r['lat'], r['status'] = found[r['address']][0], found[r['address']][1], 'ok_keyword'
    with open(CACHE, 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=['address', 'lng', 'lat', 'status'])
        w.writeheader(); w.writerows(rows)
    print(f'키워드 검색 호출 {calls[0]:,}회 / 살아난 주소 {len(found):,}개 / 남은 주소 {len(by_addr) - len(found):,}개')
    with open(os.path.join(os.path.dirname(CACHE), 'keyword_matches.csv'), 'w', encoding='utf-8', newline='') as fh:
        w = csv.writer(fh); w.writerow(['address', '가맹점명', '카카오 장소명', 'lng', 'lat'])
        for a, (x, y, n, pn) in found.items():
            w.writerow([a, n, pn, x, y])
    exact = sum(1 for v in found.values() if _norm_name(v[2]) == _norm_name(v[3]))
    print(f'  이름이 완전히 같은 매칭 {exact}개 / 비슷한 이름 매칭 {len(found) - exact}개 (확인용 목록: keyword_matches.csv)')
    for a, (x, y, n, pn) in [kv for kv in found.items() if _norm_name(kv[1][2]) != _norm_name(kv[1][3])][:10]:
        print(f'  비슷한 이름 예) {n}  ->  {pn}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--retry-keyword', action='store_true', help='주소로 못 찾은 곳을 가게 이름 키워드 검색으로 다시 시도')
    ap.add_argument('--retry-failed', action='store_true', help='실패한 주소를 고쳐서 다시 시도')
    ap.add_argument('--limit', type=int, default=0, help='시험용: 이 개수의 주소만 처리')
    ap.add_argument('--workers', type=int, default=6)
    args = ap.parse_args()
    key = load_key()
    if args.retry_failed:
        return retry_failed(key, args.workers)
    if args.retry_keyword:
        return retry_keyword(key, args.workers)

    rows = list(csv.DictReader(open(SEED, encoding='utf-8')))
    addrs = list(dict.fromkeys(clean_address(r['address']) for r in rows))
    done = {}
    if os.path.exists(CACHE):
        for r in csv.DictReader(open(CACHE, encoding='utf-8')):
            if r['status'] != 'error':
                done[r['address']] = r
    todo = [a for a in addrs if a not in done]
    if args.limit:
        import random
        random.seed(7)
        todo = random.sample(todo, min(args.limit, len(todo)))
    print(f'가맹점 {len(rows):,}건 / 서로 다른 주소 {len(addrs):,}개 / 이미 변환됨 {len(done):,}개 / 이번에 처리 {len(todo):,}개', flush=True)

    todo = todo[:DAILY_CAP]
    new_file = not os.path.exists(CACHE)
    out = open(CACHE, 'a', encoding='utf-8', newline='')
    w = csv.writer(out)
    if new_file:
        w.writerow(['address', 'lng', 'lat', 'status'])
    lock = threading.Lock()
    stats = {'ok': 0, 'ok_spaced': 0, 'not_found': 0, 'error': 0}
    n = [0]

    def work(a):
        lng, lat, st = geocode(key, a)
        with lock:
            w.writerow([a, lng, lat, st]); stats[st] += 1; n[0] += 1
            if n[0] % 500 == 0:
                out.flush(); print(f'  {n[0]:,}/{len(todo):,} 처리 {stats}', flush=True)

    with ThreadPoolExecutor(args.workers) as ex:
        list(ex.map(work, todo))
    out.close()
    tot = sum(stats.values()) or 1
    print(f'완료: {stats} / 성공률 {(stats["ok"] + stats["ok_spaced"]) / tot * 100:.1f}%')


if __name__ == '__main__':
    main()

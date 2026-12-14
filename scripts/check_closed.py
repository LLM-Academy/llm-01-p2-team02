"""온통대전 가맹점 ↔ 지방행정 인허가 데이터(대전) 대조: 폐업 가게 골라내기. (읽기만, DB 안 건드림)
사용: python -I scripts/check_closed.py <인허가 csv 폴더>
  인허가 csv: file.localdata.go.kr 에서 업종별로 '대전광역시' 지역별 파일을 받은 것 (파일명 *_대전광역시.csv, cp949)
  받은 업종: 일반음식점·휴게음식점·제과점영업·미용업·이용업·세탁업·약국·의원·안경업·노래연습장업·체력단련장업·담배소매업
결과: supabase/seed/closed_check.csv (가맹점마다 영업/폐업/폐업(오래됨)/판단 어려움/휴업/못 맞춤)
다음: python -I scripts/mark_closed.py 로 폐업 가게를 DB 에서 is_active=false 로 바꾼다.
매칭: 같은 구 + (도로명+건물번호 또는 법정동+지번) 같고, 이름이 비슷해야 짝으로 인정.
판정: 짝 중 하나라도 '영업/정상'이면 영업, 짝이 모두 폐업·취소면 폐업(가장 늦은 폐업일자), 휴업만이면 휴업.
"""
import csv, glob, importlib.util, os, re, sys
from collections import Counter, defaultdict

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]
OUT = os.path.join(ROOT, 'supabase', 'seed')
spec = importlib.util.spec_from_file_location('geo', os.path.join(ROOT, 'scripts', 'geocode_merchants.py'))
geo = importlib.util.module_from_spec(spec); spec.loader.exec_module(geo)

GU = ('동구', '중구', '서구', '유성구', '대덕구')
ROAD = re.compile(r'([가-힣A-Za-z0-9.]+?(?:로|길))\s*(\d+(?:-\d+)?)')
JIBUN = re.compile(r'([가-힣0-9.]+?(?:동|가|리))\s*(?:산\s*)?(\d+(?:-\d+)?)')


def gu_of(addr):
    m = re.search(r'(동구|중구|서구|유성구|대덕구)', addr or '')
    return m.group(1) if m else ''


def keys(addr, jibun=False):
    """주소 -> 비교용 키 집합: ('R', 구, 도로명, 번호) / ('J', 구, 동, 지번)"""
    out = set()
    if not addr:
        return out
    g = gu_of(addr)
    body = addr.split(g, 1)[1] if g else addr
    body = body.split('(')[0].split(',')[0]
    if not jibun:
        m = ROAD.search(body)
        if m:
            out.add(('R', g, m.group(1), m.group(2)))
    m = JIBUN.search(body)
    if m and (jibun or not out):
        out.add(('J', g, m.group(1), m.group(2)))
    return out


FOOD = {'식품_일반음식점', '식품_휴게음식점', '식품_제과점영업'}
COMPAT = {  # 가맹점 카테고리 -> '이 인허가가 닫히면 가게가 닫힌 것'으로 볼 수 있는 인허가 종류
    'restaurant': FOOD, 'snack': FOOD, 'cafe': FOOD,
    'beauty': {'생활_미용업', '생활_이용업', '생활_세탁업'},
    'hospital': {'건강_의원', '건강_약국'},
    'leisure': {'문화_노래연습장업', '생활_체력단련장업'},
    'sports': {'생활_체력단련장업'},
    'fashion': {'건강_안경업'},
}


def compatible(m, kind):
    if m['category_key'] == 'mart' and m['industry_raw'] == '편의점':
        return kind == '기타_담배소매업'
    return kind in COMPAT.get(m['category_key'], set())


# 1) 인허가 데이터 읽기
index = defaultdict(list)
n_lic = 0
for f in sorted(glob.glob(os.path.join(SRC, '*_대전광역시.csv'))):
    kind = os.path.basename(f).replace('_대전광역시.csv', '')
    for r in csv.DictReader(open(f, encoding='cp949', errors='replace')):
        rec = {'kind': kind, 'name': r['사업장명'].strip(), 'status': r['영업상태명'],
               'closed': r.get('폐업일자', '').strip(), 'addr': r.get('도로명주소') or r.get('지번주소')}
        for k in keys(r.get('도로명주소')) | keys(r.get('지번주소'), jibun=True):
            index[k].append(rec)
        n_lic += 1

# 2) 가맹점마다 짝 찾기
rows = list(csv.DictReader(open(os.path.join(ROOT, 'supabase/seed/merchants_seed.csv'), encoding='utf-8-sig')))
result = []
for m in rows:
    cands = {id(c): c for k in keys(m['address']) for c in index.get(k, [])}.values()
    hits = [c for c in cands if geo._similar(m['name'], c['name'])]
    if not hits:
        verdict, info = '못 맞춤', None
    elif any(h['status'] == '영업/정상' for h in hits):
        verdict, info = '영업', next(h for h in hits if h['status'] == '영업/정상')
    elif all(h['status'] == '휴업' for h in hits):
        verdict, info = '휴업', hits[0]
    else:
        comp = [h for h in hits if compatible(m, h['kind']) and h['status'] != '휴업']
        if comp:
            info = max(comp, key=lambda h: h['closed'])
            verdict = '폐업' if info['closed'] >= '2023' else '폐업(오래됨)'
        else:
            verdict, info = '판단 어려움', max(hits, key=lambda h: h['closed'])
    # 같은 주소에 '다른 이름'으로 영업 중인 같은 종류 가게가 있으면 참고로 남김(가게가 바뀐 흔적)
    other = ''
    if verdict.startswith('폐업'):
        kinds = {h['kind'] for h in hits}
        o = [c for c in cands if c['status'] == '영업/정상' and c['kind'] in kinds and not geo._similar(m['name'], c['name'])]
        other = ' / '.join(sorted({c['name'] for c in o}))[:80]
    result.append({'source_key': m['source_key'], 'name': m['name'], 'address': m['address'],
                   'industry_raw': m['industry_raw'], 'category_key': m['category_key'], 'verdict': verdict,
                   'license_kind': info['kind'] if info else '', 'license_name': info['name'] if info else '',
                   'license_status': info['status'] if info else '', 'closed_date': info['closed'] if info and verdict.startswith('폐업') else '',
                   'now_at_address': other})

os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'closed_check.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(result[0])); w.writeheader(); w.writerows(result)

# 3) 요약
print(f'인허가 기록 {n_lic:,}건, 가맹점 {len(rows):,}곳')
c = Counter(r['verdict'] for r in result)
print(dict(c))
LIC_INDUSTRY = Counter(r['industry_raw'] for r in result if r['verdict'] != '못 맞춤')
print('\n업종(가맹점 원본)별: 맞춘 수 → 폐업')
by = defaultdict(Counter)
for r in result:
    by[r['industry_raw']][r['verdict']] += 1
for ind, _ in LIC_INDUSTRY.most_common(25):
    b = by[ind]; tot = sum(b.values())
    print(f'  {ind:20s} 전체 {tot:6,} | 맞춤 {tot-b["못 맞춤"]:6,} ({(tot-b["못 맞춤"])/tot:.0%}) | 폐업 {b["폐업"]:5,} 오래됨 {b["폐업(오래됨)"]:4,} | 휴업 {b["휴업"]}')
cl = [r for r in result if r['verdict'].startswith('폐업')]
yrs = Counter(r['closed_date'][:4] or '날짜없음' for r in cl)
print('\n폐업 연도:', dict(sorted(yrs.items())))
print('폐업인데 같은 주소에 다른 이름 같은 업종이 영업 중:', sum(1 for r in cl if r['now_at_address']))

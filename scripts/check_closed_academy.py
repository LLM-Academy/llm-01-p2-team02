"""학원 가맹점 ↔ 대전교육청 '학원 및 교습소 현황'(현재 등록된 곳 목록) 대조. (읽기만, DB 안 건드림)
사용: python -I scripts/check_closed_academy.py <xlsx 폴더>
  xlsx: 대전광역시교육청 통합자료실 '20XX년 X월 학원, 교습소 현황' 첨부(동부·서부교육지원청 2개)
판정 (academy 카테고리 가맹점만):
  영업        같은 주소(도로명+번호)에 이름이 비슷한 학원·교습소가 등록돼 있음
  영업(이전)  주소는 다르지만 같은 구에 같은 이름(정규화 후 완전히 같음)이 등록돼 있음
  미등록      등록 목록에 없음 -> 폐원 의심 (단, 교육청 등록 대상이 아닌 체육도장 등은 여기 해당될 수 있음)
결과: supabase/seed/closed_check_academy.csv
"""
import csv, glob, importlib.util, os, re, sys
from collections import Counter, defaultdict

sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, 'scripts', name + '.py'))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod


geo, xl = load('geocode_merchants'), load('xlsx_lite')
ROAD = re.compile(r'([가-힣A-Za-z0-9.]+?(?:로|길))\s*(\d+(?:-\d+)?)')


def gu_of(addr):
    m = re.search(r'(동구|중구|서구|유성구|대덕구)', addr or '')
    return m.group(1) if m else ''


def road_key(addr):
    g = gu_of(addr)
    body = (addr.split(g, 1)[1] if g else addr or '').split('(')[0].split(',')[0]
    m = ROAD.search(body)
    return (g, m.group(1), m.group(2)) if m else None


by_addr, by_name = defaultdict(set), defaultdict(set)
n = 0
for f in glob.glob(os.path.join(SRC, '*교습소*현황*.xlsx')):
    for sheet, rows in xl.read_sheets(f).items():
        head = [h.strip() for h in rows[0]]
        ni = next(i for i, h in enumerate(head) if h.endswith('명') and ('학원' in h or '교습소' in h))
        ai = next(i for i, h in enumerate(head) if '주소' in h)
        seen = set()
        for r in rows[1:]:
            name, addr = (r[ni] if ni < len(r) else '').strip(), (r[ai] if ai < len(r) else '').strip()
            if not name or (name, addr) in seen:
                continue
            seen.add((name, addr)); n += 1
            k = road_key(addr)
            if k:
                by_addr[k].add(name)
            by_name[(gu_of(addr), geo._norm_name(name))].add(addr)

rows = [r for r in csv.DictReader(open(os.path.join(ROOT, 'supabase/seed/merchants_seed.csv'), encoding='utf-8-sig'))
        if r['category_key'] == 'academy']
out = []
for m in rows:
    k = road_key(m['address'])
    hit = next((x for x in by_addr.get(k, ()) if geo._similar(m['name'], x)), None) if k else None
    if hit:
        v, info = '영업', hit
    elif by_name.get((m['gu'], geo._norm_name(m['name']))):
        v, info = '영업(이전)', next(iter(by_name[(m['gu'], geo._norm_name(m['name']))]))
    else:
        v, info = '미등록', ''
    out.append({'source_key': m['source_key'], 'name': m['name'], 'address': m['address'],
                'industry_raw': m['industry_raw'], 'verdict': v, 'registry': info})

with open(os.path.join(ROOT, 'supabase', 'seed', 'closed_check_academy.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)

print(f'교육청 등록 학원·교습소 {n:,}곳, 학원 가맹점 {len(out):,}곳')
print(dict(Counter(r['verdict'] for r in out)))
by = defaultdict(Counter)
for r in out:
    by[r['industry_raw']][r['verdict']] += 1
for ind, c in sorted(by.items(), key=lambda x: -sum(x[1].values())):
    t = sum(c.values())
    print(f'  {ind:22s} {t:5,} | 영업 {c["영업"]+c["영업(이전)"]:5,} | 미등록 {c["미등록"]:5,} ({c["미등록"]/t:.0%})')

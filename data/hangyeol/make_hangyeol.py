"""챙겼슈? 더미 결제 데이터: 한결의 6개월 (2026-07 ~ 2026-12).

무엇이 실제이고 무엇이 만든 값인가
- 실제: 가게. merchants.csv 의 56곳은 모두 팀 Supabase `public.merchants` 표(온통대전 가맹점 공공데이터)에
  있는 가게이고 merchant_id 는 그 표의 id. 이름·주소·좌표·착한가격업소·프랜차이즈 여부는 표 값 그대로.
- 실제: 위치 기준점. 회사 = 대전 서구 대덕대로182 오라클빌딩, 집 = 도마큰시장 (둘 다 표의 좌표).
- 캐시백 규칙: 이 파일에는 규칙이 없음. 챗봇 AI가 쓰는 Supabase 표 cashback_rules 를 복사한 cashback_rules.json 을 읽어
  챗봇 DB 함수 cashback_month 와 같은 순서로 계산함 (앱·챗봇·더미 데이터 숫자가 같게).
- 실제: 비가맹점 4곳 (nonmerchants.csv). Supabase 가맹점 표에 없는 실제 매장(스타벅스 대전둔산점, 이마트 둔산점,
  롯데시네마 대전센트럴, 롯데백화점 대전점). 주소는 검색으로 확인, 좌표는 같은 건물에 있는 가맹점 좌표를 씀.
- 실제: 배달 가게 9곳 (merchants.csv 의 group=배달). 도마동 집 근처 실제 가맹점(치킨·피자·족발·중식·분식·버거).
  그 가게가 배달의민족·땡겨요에 실제로 입점했는지는 확인 필요.
- 만든 값: 결제 날짜·시간·금액. 한결은 가상 인물이라 실제 결제 내역은 있을 수 없음.

한결 (27세, 도마동 자취, 둔산동 오라클빌딩 학원 근무, 여자친구 있음)
- 결제 수단 2개를 앱에 연동: 일반 신용카드 + 온통대전(대전사랑카드).
- 매달 동네 생활비 70만 원 + 여자친구와 데이트 외식(둔산 타임월드 주변 중식·일식·양식, 늘 일반 카드).
- 7~9월: 일반 카드만 사용.
- 10월: 온통대전 발급. 10월 말에 5만 원만 써 봄.
- 11월: 25만 원 충전해서 쓰고 재충전을 안 함 (한도 70만 원 중 45만 원을 일반 카드로 씀).
- 매달 비가맹점(스타벅스·이마트·영화관)은 일반 카드. 캐시백 대상이 아니라 놓친 캐시백도 없음.
- 12월: 챙겼슈? 사용. 가맹점 결제는 모두 온통대전(동네 생활비 + 데이트 저녁 2번 = 한도 70만 원),
  일반 카드는 비가맹점에서만 씀.
- 배달: 7~11월은 배달의민족으로 주 2번(한 번 2~3만 원), 일반 카드. 배민은 온통대전 결제가 안 됨.
  12월은 땡겨요(공공배달앱, 온통대전 결제 가능)로 바꿔 온통대전으로 결제, 10만 원 이내, 한도 70만 원 안.
  배달 앱 주문은 cashback_rules 의 rate_delivery_app(15%, 땡겨요에서 온통대전 결제. 2026-12-22 앱 표기로 팀 확인)을 씀.
- cashback_received: 온통대전으로 낸 가맹점 결제의 캐시백 (온통대전 결제끼리 그달 한도를 시간순으로 채움).
- cashback_missed: 일반 카드로 낸 가맹점 결제를 온통대전으로 냈다면 받았을 캐시백
  (모든 가맹점 결제가 시간순으로 그달 한도를 채운다고 보고 계산. 챗봇 cashback_month 와 같음).

실행: python3 make_hangyeol.py
"""
import csv, json, random
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

random.seed(1211)
OUT = Path(__file__).parent
LIFE = 700_000                       # 한 달 동네 생활비
ONTONG = {10: 50_000, 11: 250_000, 12: 700_000}   # 달마다 온통대전으로 쓴 돈
DEC_GOOD = 350_000                   # 12월 착한가격업소 사용액 (나머지 35만 원은 일반 가맹점·배달)
DEC_DELIVERY_MAX = 100_000           # 12월 땡겨요 배달 상한

# 캐시백 규칙 = 챗봇 AI 규칙표 (Supabase cashback_rules 복사본). 여기서 요율을 직접 적지 않음.
RULES = json.loads((OUT / "cashback_rules.json").read_text(encoding="utf-8"))["rules"]
def rule_at(t):
    """챗봇 cashback_rule_at 과 같음: 결제한 날(KST)이 기간 안에 드는 규칙, 겹치면 늦게 시작한 규칙."""
    d = t.date().isoformat()
    hit = [r for r in RULES if r["valid_from"] <= d <= r["valid_to"]]
    return max(hit, key=lambda r: r["valid_from"]) if hit else None
def rate_percent(t, good, delivery):
    """챗봇 cashback_rate_percent 와 같음 (일반 시민 기준)."""
    r = rule_at(t)
    if r is None: return 0
    if delivery: return r["rate_delivery_app"]
    return max(r["rate_citizen"], r["rate_good_price"] if good else 0)

M = {r["merchant_id"]: r for r in csv.DictReader(open(OUT / "merchants.csv", encoding="utf-8-sig"))}
for r in M.values():
    r["is_good_price"] = int(r["is_good_price"]); r["is_franchise"] = int(r["is_franchise"]); r["onton"] = 1
# 비가맹점 (실제 매장, 온통대전 가맹점 표에 없음). 일반 카드로만 결제
for r in csv.DictReader(open(OUT / "nonmerchants.csv", encoding="utf-8-sig")):
    M[r["store_ref"]] = dict(r, merchant_name=r["store_name"], is_good_price=0, is_franchise=1, onton=0)

def pick(area, group, good=None, franchise=None):
    c = [k for k, r in M.items() if r["onton"] and r["group"] != "배달" and r["area"] == area and r["group"] == group
         and (good is None or r["is_good_price"] == good) and (franchise is None or r["is_franchise"] == franchise)]
    assert c, (area, group, good, franchise)
    return c

# 업종별 1회 결제 금액 범위 (가정값, 원). 데이트 외식은 2인 기준
PRICE = {"식사": (7000, 11000), "카페": (2000, 5500), "장보기": (8000, 25000), "세탁": (6000, 12000),
         "미용": (12000, 18000), "데이트 외식": (45000, 95000)}
def amount(mid):
    r = M[mid]; lo, hi = PRICE[r["group"]]
    if r["group"] == "카페" and r["is_franchise"]: lo, hi = 4500, 6000
    if r["group"] == "식사" and r["is_good_price"]: lo, hi = 6000, 9000
    return random.randrange(lo, hi + 1, 500)

def at(d, h1, h2):
    return datetime(d.year, d.month, d.day, random.randint(h1, h2 - 1), random.randrange(0, 60, 5))

def month_days(y, m):
    d0 = date(y, m, 1)
    return [d0 + timedelta(i) for i in range(31) if (d0 + timedelta(i)).month == m]

def life_plan(y, m, LIFE=LIFE):
    """동네 생활비 70만 원 (12월은 데이트 저녁 온통대전 결제분을 뺀 금액). 12월만 착한가격업소로 옮겨 감."""
    dec = m == 12
    days = month_days(y, m); tx = []
    for d in days:
        if d.weekday() < 5:
            if random.random() < .8:
                tx.append((at(d, 8, 9), random.choice(pick("회사 근처", "카페", good=1) if dec and random.random() < .7 else pick("회사 근처", "카페", good=0))))
            if random.random() < .85:
                tx.append((at(d, 12, 13), random.choice(pick("회사 근처", "식사", good=1) if dec and random.random() < .6 else pick("회사 근처", "식사", good=0))))
            if d.weekday() < 4 and random.random() < .45:
                tx.append((at(d, 19, 21), random.choice(pick("집 근처", "식사"))))
        else:
            if random.random() < .6: tx.append((at(d, 11, 13), random.choice(pick("집 근처", "장보기"))))
            if random.random() < .4: tx.append((at(d, 14, 17), random.choice(pick("집 근처", "카페"))))
            if random.random() < .35: tx.append((at(d, 10, 12), random.choice(pick("집 근처", "세탁"))))
    tx.append((at(days[13], 10, 12), random.choice(pick("집 근처", "미용"))))
    tx = sorted((t, mid, amount(mid)) for t, mid in tx)
    while sum(a for *_, a in tx) > LIFE: tx.pop()
    gap = LIFE - sum(a for *_, a in tx)
    # 모자라면 퇴근길 시장 장보기 (하루 한 번까지)
    def has_shop(d): return any(t.date() == d and M[x]["group"] == "장보기" for t, x, _ in tx)
    # 12월은 장보기 대신 착한가격 저녁 식사로 채움 (저녁도 하루 한 번까지)
    def has_dinner(d): return any(t.date() == d and t.hour >= 18 and M[x]["group"] == "식사" for t, x, _ in tx)
    while gap > 0:
        free = [d for d in days if not has_dinner(d)]
        if dec and free:
            mid = random.choice(pick("집 근처", "식사", good=1)); d = random.choice(free); t = at(d, 19, 21)
        else:
            mid = random.choice(pick("집 근처", "장보기")); d = random.choice([d for d in days if d.weekday() < 5 and not has_shop(d)]); t = at(d, 18, 19)
        a = amount(mid)
        if gap - a < 6000: a = gap
        tx.append((t, mid, a)); gap -= a
    tx = sorted(tx)
    if dec: tx = balance_dec(tx, LIFE)
    return tx

def balance_dec(tx, LIFE):
    """12월: 착한가격업소 35만 원 / 일반 가맹점 35만 원이 되도록 같은 업종·지역 가게를 바꿈."""
    tx = [list(x) for x in tx]
    good = lambda: sum(a for _, m, a in tx if M[m]["is_good_price"])
    def alt(i, want_good):
        r = M[tx[i][1]]
        return [k for k, x in M.items() if x["onton"] and x["area"] == r["area"] and x["group"] == r["group"] and x["is_good_price"] == want_good]
    for _ in range(500):
        diff = DEC_GOOD - good()
        if abs(diff) < 3000: break
        want = 1 if diff > 0 else 0
        idx = [i for i, (_, m, a) in enumerate(tx) if M[m]["is_good_price"] != want and alt(i, want) and abs(abs(diff) - a) < abs(diff)]
        if not idx: break
        i = min(idx, key=lambda i: abs(abs(diff) - tx[i][2])); tx[i][1] = random.choice(alt(i, want))
    d = DEC_GOOD - good()   # 남은 차이(몇천 원)는 장보기 금액을 옮겨 맞춤 (총액 70만 원 유지)
    gi = max((i for i, (_, m, _) in enumerate(tx) if M[m]["is_good_price"]), key=lambda i: tx[i][2])
    ni = max((i for i, (_, m, _) in enumerate(tx) if not M[m]["is_good_price"]), key=lambda i: tx[i][2])
    assert abs(d) < 5000, d
    tx[gi][2] += d; tx[ni][2] -= d
    assert good() == DEC_GOOD and sum(a for *_, a in tx) == LIFE
    return [tuple(x) for x in sorted(tx)]

def date_plan(y, m):
    """여자친구와 데이트 외식: 주 1~2번 금·토 저녁, 중식·일식·양식 번갈아, 한 달 35만 원 안팎. 항상 일반 카드."""
    tx = []; kinds = ["중식", "일식", "양식"]; k = random.randrange(3)
    for d in month_days(y, m):
        if sum(a for *_, a in tx) >= 350_000: break   # 데이트 외식은 한 달 35만 원 안팎
        if (d.weekday() == 5 and random.random() < .85) or (d.weekday() == 4 and random.random() < .3):
            sub = kinds[k % 3]; k += 1
            mid = random.choice([x for x in pick("둔산 타임월드 주변", "데이트 외식") if M[x]["sub_type"] == sub])
            tx.append((at(d, 18, 20), mid, amount(mid)))
    # 30만 원이 안 되면 데이트가 없던 금·일 저녁에 더함 (한 달 총지출 100만 원 이상)
    rest = [d for d in month_days(y, m) if d.weekday() in (4, 6) and all(t.date() != d for t, *_ in tx)]
    random.shuffle(rest)
    while sum(a for *_, a in tx) < 300_000 and rest:
        sub = kinds[k % 3]; k += 1
        mid = random.choice([x for x in pick("둔산 타임월드 주변", "데이트 외식") if M[x]["sub_type"] == sub])
        tx.append((at(rest.pop(), 18, 20), mid, amount(mid)))
    return tx

R2 = random.Random(2026)   # 비가맹점 결제 전용 (기존 가맹점 결제 숫자가 바뀌지 않게 따로 뽑음)
def at2(d, h1, h2):
    return datetime(d.year, d.month, d.day, R2.randint(h1, h2 - 1), R2.randrange(0, 60, 5))
def nonmerchant_plan(y, m):
    """비가맹점 일반 카드 결제: 회사 앞 스타벅스, 주말 이마트 장보기, 데이트 영화. 12월은 백화점 크리스마스 선물."""
    days = month_days(y, m); wk = [d for d in days if d.weekday() < 5]; sat = [d for d in days if d.weekday() == 5]
    tx = []
    sb = R2.sample(wk, 8 if m < 12 else 2) if m < 12 else [d for d in wk if d.day < 8][:2]
    for d in sb: tx.append((at2(d, 13, 14), "N01", R2.randrange(5000, 6501, 500)))
    for d in R2.sample([d for d in days if d.weekday() == 6], 2):
        t, amt = at2(d, 15, 18), R2.randrange(25000, 60001, 500)   # 난수는 그대로 뽑아 다른 결제 숫자를 유지
        if m == 12 and d.day >= 8: continue   # 12/8 챗봇 안내 뒤로는 이마트 대신 도마큰시장에서 장을 봄
        tx.append((t, "N02", amt))
    for d in R2.sample(sat, 1 if m < 12 else 2): tx.append((at2(d, 20, 22), "N03", R2.choice([28000, 30000, 32000])))
    if m == 12: tx.append((at2(date(y, 12, 19), 14, 17), "N04", 89000))
    return tx

def dec_date_onton(y):
    """12월 데이트 저녁: 가맹점이라 온통대전으로 2번 (한도 70만 원 안)."""
    tx = []
    for d, sub in ((date(y, 12, 5), "양식"), (date(y, 12, 12), "일식")):
        mid = R2.choice([x for x in pick("둔산 타임월드 주변", "데이트 외식") if M[x]["sub_type"] == sub])
        tx.append((at2(d, 18, 20), mid, R2.randrange(55000, 70001, 500)))
    return tx

def dec_market(y):
    """12/8 챗봇 안내 뒤 주말 장보기: 이마트 대신 도마큰시장 반찬가게(가맹점 13%)에서 온통대전으로 (한도 70만 원 안)."""
    return [(datetime(y, 12, 13, 11, 30), "59605", 24000), (datetime(y, 12, 20, 11, 20), "59605", 22000)]

R3 = random.Random(1225)   # 배달 결제 전용 (다른 결제 숫자가 바뀌지 않게 따로 뽑음)
DELIV = [k for k, r in M.items() if r["group"] == "배달"]
DPRICE = {"치킨": (20000, 28000), "피자": (23000, 32000), "족발·보쌈": (30000, 38000), "중식": (18000, 26000),
          "분식": (15000, 22000), "버거": (15000, 22000)}
def at3(d, h1, h2):
    return datetime(d.year, d.month, d.day, R3.randint(h1, h2 - 1), R3.randrange(0, 60, 5))
def delivery_plan(y, m, busy=()):
    """배달 저녁: 7~11월 배민 주 2번, 12월 땡겨요 4번(10만 원 이내). 밖에서 저녁을 먹은 날(busy)은 피함."""
    days = month_days(y, m); tx = []
    if m < 12:
        weeks = defaultdict(list)
        for d in days:
            if d not in busy: weeks[d.isocalendar()[1]].append(d)
        for ds in weeks.values():
            for d in R3.sample(ds, min(2, len(ds))):
                mid = R3.choice(DELIV); lo, hi = DPRICE[M[mid]["sub_type"]]
                tx.append((at3(d, 19, 22), mid, R3.randrange(lo, hi + 1, 500)))
    else:
        cheap = [k for k in DELIV if M[k]["sub_type"] in ("치킨", "중식", "분식", "버거")]
        for d in (date(y, 12, 3), date(y, 12, 10), date(y, 12, 17), date(y, 12, 23)):
            mid = R3.choice(cheap); lo, hi = DPRICE[M[mid]["sub_type"]]
            tx.append((at3(d, 19, 22), mid, R3.randrange(lo, hi + 1, 500)))
        while sum(a for *_, a in tx) > DEC_DELIVERY_MAX: tx[-1] = (tx[-1][0], tx[-1][1], tx[-1][2] - 1000)
    return tx

STAGE = {7: "1_일반카드만", 8: "1_일반카드만", 9: "1_일반카드만", 10: "2_온통대전_발급", 11: "3_잘_못_씀", 12: "4_챙겼슈_사용"}
out = []; n = 0
for m in range(7, 13):
    dd = dec_date_onton(2026) if m == 12 else []
    dv = delivery_plan(2026, m) if m == 12 else []
    mk = dec_market(2026) if m == 12 else []
    life = life_plan(2026, m, LIFE - sum(a for *_, a in dd) - sum(a for *_, a in dv) - sum(a for *_, a in mk)) if m == 12 else life_plan(2026, m)
    if m == 12: ONTONG[12] = sum(a for *_, a in life)
    # 온통대전 결제 표시: 10월은 20일 이후부터, 11월은 1일부터 충전액이 바닥날 때까지
    on = set(); left = ONTONG.get(m, 0)
    start = date(2026, 10, 20) if m == 10 else date(2026, m, 1)
    life = [list(x) for x in life]
    for i, (t, mid, a) in enumerate(life):
        if t.date() < start or a > left: continue
        on.add(i); left -= a
    if left:   # 충전 잔액 몇천 원은 마지막 온통대전 결제에 더하고, 같은 금액을 카드 결제에서 뺌 (총액 유지)
        last = max(on); card = max((i for i in range(len(life)) if i not in on), key=lambda i: life[i][2])
        life[last][2] += left; life[card][2] -= left
    rows = [(t, mid, a, "온통대전" if i in on else "신용카드") for i, (t, mid, a) in enumerate(life)]
    if m < 12: rows += [(t, mid, a, "신용카드") for t, mid, a in date_plan(2026, m)]
    rows += [(t, mid, a, "온통대전") for t, mid, a in dd + mk]
    busy = {t.date() for t, mid, a, _ in rows if t.hour >= 18 and M[mid]["group"] in ("식사", "데이트 외식")}
    if m < 12: dv = delivery_plan(2026, m, busy)
    else:   # 12월: 정한 금액은 그대로, 날짜만 그 주에 밖에서 저녁을 안 먹은 날로 옮김
        dv2 = []
        for t, mid, a in dv:
            d = t.date()
            if d in busy:
                d = min((x for x in month_days(2026, 12) if x not in busy and x not in {u.date() for u, *_ in dv2}), key=lambda x: abs((x - d).days))
            dv2.append((t.replace(day=d.day), mid, a))
        dv = dv2
    rows += [(t, mid, a, "온통대전" if m == 12 else "신용카드") for t, mid, a in dv]
    rows += [(t, mid, a, "신용카드") for t, mid, a in nonmerchant_plan(2026, m)]
    for t, mid, a, pay in sorted(rows, key=lambda x: x[0]):
        r = M[mid]; n += 1
        out.append(dict(tx_id=f"H{n:04d}", approved_at=t.strftime("%Y-%m-%d %H:%M"), stage=STAGE[m],
            merchant_id=mid if r["onton"] else "", store_ref="" if r["onton"] else mid, is_onton_merchant=r["onton"],
            order_app=("땡겨요" if m == 12 else "배달의민족") if r["group"] == "배달" else "",
            merchant_name=r["merchant_name"], group=r["group"], sub_type=r["sub_type"], area=r["area"],
            amount=a, pay_method=pay, is_good_price=r["is_good_price"], cashback_rate=0,
            cashback_received=0, cashback_missed=0, _t=t))

# 캐시백: 챗봇 cashback_month 와 같은 순서 (달마다 가맹점 결제를 시간순, 같은 시각이면 금액 작은 순)
for ym in sorted({r["approved_at"][:7] for r in out}):
    used_all = used_on = 0; possible = earned = 0
    for r in sorted((r for r in out if r["approved_at"][:7] == ym and r["is_onton_merchant"]), key=lambda r: (r["_t"], r["amount"])):
        rl = rule_at(r["_t"]); lim = rl["monthly_limit_krw"] if rl else 0
        rate = rate_percent(r["_t"], r["is_good_price"], bool(r["order_app"]))
        r["cashback_rate"] = rate / 100 if rate else 0
        room_all = max(0, min(r["amount"], lim - used_all)); used_all += room_all
        if r["pay_method"] == "온통대전":
            room_on = max(0, min(r["amount"], lim - used_on)); used_on += room_on
            r["cashback_received"] = room_on * rate // 100
        else:
            r["cashback_missed"] = room_all * rate // 100
        possible += room_all * rate // 100; earned += r["cashback_received"]
    # 챗봇: 놓친 캐시백 = (전부 온통대전이었다면 받았을 금액) - (실제로 받은 금액).
    # 온통대전 결제가 한도를 더 많이 쓴 달은 그만큼 가장 늦은 카드 결제부터 놓친 금액에서 뺌.
    extra = sum(r["cashback_missed"] for r in out if r["approved_at"][:7] == ym) - max(0, possible - earned)
    for r in sorted((r for r in out if r["approved_at"][:7] == ym and r["cashback_missed"]), key=lambda r: r["_t"], reverse=True):
        if extra <= 0: break
        cut = min(extra, r["cashback_missed"]); r["cashback_missed"] -= cut; extra -= cut
for r in out: del r["_t"]

out.sort(key=lambda r: r["approved_at"])
for i, r in enumerate(out, 1): r["tx_id"] = f"H{i:04d}"

with open(OUT / "transactions.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(out[0])); w.writeheader(); w.writerows(out)

def month(ym):
    rs = [r for r in out if r["approved_at"].startswith(ym)]
    g = defaultdict(int)
    for r in rs: g[r["group"]] += r["amount"]
    s = lambda f: sum(r["amount"] for r in rs if f(r))
    return dict(tx_count=len(rs), total_spent=s(lambda r: 1),
                card_spent=s(lambda r: r["pay_method"] == "신용카드"), ontong_spent=s(lambda r: r["pay_method"] == "온통대전"),
                ontong_good_price=s(lambda r: r["pay_method"] == "온통대전" and r["is_good_price"]),
                ontong_general=s(lambda r: r["pay_method"] == "온통대전" and not r["is_good_price"]),
                date_dining=s(lambda r: r["group"] == "데이트 외식"),
                delivery=s(lambda r: r["group"] == "배달"), delivery_count=sum(r["group"] == "배달" for r in rs),
                delivery_missed=sum(r["cashback_missed"] for r in rs if r["group"] == "배달"),
                delivery_received=sum(r["cashback_received"] for r in rs if r["group"] == "배달"),
                nonmerchant_spent=s(lambda r: not r["is_onton_merchant"]),
                card_at_merchant=s(lambda r: r["is_onton_merchant"] and r["pay_method"] == "신용카드"),
                cashback_received=sum(r["cashback_received"] for r in rs),
                cashback_missed=sum(r["cashback_missed"] for r in rs),
                by_group=dict(sorted(g.items(), key=lambda x: -x[1])))
summary = dict(
    person="한결 (가상 인물, 27세, 도마동 자취, 둔산동 오라클빌딩 근무, 여자친구 있음)",
    real_data="가맹점 56곳은 Supabase public.merchants 실제 행 (merchant_id = 표 id). 비가맹점 4곳은 실제 매장 (nonmerchants.csv, store_ref)",
    dec_rule="12월: 가맹점 결제는 모두 온통대전(땡겨요 배달 포함), 일반 카드는 비가맹점에서만",
    delivery="7~11월 배달의민족(일반 카드), 12월 땡겨요(온통대전, 10만 원 이내). 땡겨요 캐시백은 cashback_rules 의 배달 요율 15% (땡겨요에서 온통대전 결제, 2026-12-22 앱 표기로 팀 확인)",
    synthetic="결제 날짜·시간·금액은 만든 값",
    rules="챗봇 AI 규칙표(Supabase cashback_rules)를 복사한 cashback_rules.json 으로 계산. 계산 순서도 챗봇 cashback_month 와 같음",
    months={f"2026-{m:02d}": month(f"2026-{m:02d}") for m in range(7, 13)})
(OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
for k, v in summary["months"].items(): print(k, {x: v[x] for x in v if x != "by_group"})

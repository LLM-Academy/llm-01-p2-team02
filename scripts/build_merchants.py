"""온통대전 가맹점 CSV -> 챙겼슈 분류 결과(카테고리 19개 + 구 + 착한가격업소) 생성.

실행: python -I scripts/build_merchants.py
입력: 프로젝트 루트의 '대전광역시_온통대전 가맹점 정보_*.csv', '행정안전부_착한가격업소 현황_*.csv'
출력: supabase/seed/merchants_seed.csv, supabase/seed/build_report.txt
"""
import csv, glob, hashlib, os, re, sys, collections, difflib

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'supabase', 'seed')
os.makedirs(OUT_DIR, exist_ok=True)


def ns(s):  # 공백 전부 제거 (업종명 비교용)
    return re.sub(r'\s+', '', s or '')


# ---------------------------------------------------------------- 카테고리 (전체는 UI 필터라 저장하지 않음)
CATS = {
    'hospital':   '병원/약국',
    'mart':       '슈퍼/마트',
    'sports':     '스포츠/헬스',
    'beauty':     '미용/뷰티/위생',
    'leisure':    '레저',
    'academy':    '학원/교육',
    'home':       '주방/가전/인테리어',
    'stay':       '숙박/캠핑',
    'culture':    '도서/문화/공연',
    'restaurant': '일반음식점',
    'snack':      '분식',
    'cafe':       '카페/베이커리',
    'baby':       '산모/육아',
    'fashion':    '의류/잡화/안경',
    'car':        '자동차/자전거',
    'gas':        '주유소',
    'appliance':  '가전/통신',
    'etc':        '기타',
    'realty':     '부동산',
}

BY_INDUSTRY = {
    'hospital': ['약국', '치과', '한의원', '기타 약품.의료기기', '내과', '기타 의료업', '피부과', '정형외과', '동물병원',
                 '신경정신과', '이비인후과', '산부인과', '일반병원', '외과', '의약품판매', '요양병원', '소아과', '성형외과',
                 '한약방', '안과', '한방병원', '종합병원'],
    'mart': ['편의점', '농산물,청과물', '축산물,정육점', '슈퍼마켓.마트', '수산물,건어물', '농수축협직판장', '농협식품전문점',
             '연쇄점', '대형 할인점', '기타 종합소매점', '식음료(기타)', '기타 상설할인.아울렛', '건강보조식품', '인삼 전문점',
             '한국인삼공사', '비료.사료.종자', '애완동물,용품'],
    'sports': ['헬스클럽', '골프연습장', '전문 스포츠용품점', '종합 스포츠용품점', '기타 레저,스포츠용품', '무술도장 등(학원)'],
    'beauty': ['미용실(두발전문)', '피부.체형미 관리', '화장품', '세탁업', '이발소', '미용재료', '사우나.목욕탕.찜질방', '가발', '안마시술소'],
    'leisure': ['기타 취미.레저.스포츠', '노래방', '당구장', '성인오락실', '기타 오락.휴식시설', '테마파크(놀이시설)', '여행사',
                '기타 장비임대', '유흥.사치용품'],
    'academy': ['기타 교육.교습.학원', '입시학원,보습학원', '예체능 계열 학원', '외국어학원', '기술.직업훈련학원', '유치원', '교육 및 교구',
                '자동차운전학원', '초중고등학교', '대학교. 대학원', '유학.이민 대행사', '문구,사무용품', '교복'],
    'home': ['기타 건축자재', '기타 가정.주방용품', '가구판매점', '실내장식 (인테리어)', '침구 및 수예품', '커튼.카펫.수건', '조명기구. 전기',
             '보일러,펌프,샷시', '가전제품', '철재,사무용 가구', '정수기.비데', '기타 전자제품'],
    'stay': ['기타 숙박업소', '호텔 (특급외)', '호텔 (특급)', '레저용 숙박업소'],
    'culture': ['서적', '영화.공연장', '악기 판매점', '화방.표구점', '민예품,공예품', '예술품.골동품', '수집품,기념품', '비디오.음반',
                '사진관. 현상소', '완구', '웨딩토탈서비스', '예식장', '기타가례서비스', '점술업', '카메라. 캠코더'],
    'restaurant': ['일반음식점', '치킨전문점', '중식전문점', '일식전문점', '서양식전문점', '패스트푸드점', '기타 음식점', '뷔페.출장연회',
                   '일반주점', '단란주점', '유흥주점', '기타 주점', '주류 전문점'],
    'cafe': ['커피전문점', '제과.제빵', '아이스크림전문점'],
    'baby': ['산후조리원', '아동.유아복', '요양.보육.복지시설'],
    'fashion': ['일반의류', '기타 잡화', '안경.광학제품', '내의류', '구두.신발', '시계. 귀금속', '양복점.한복점', '가방.핸드백',
                '의류관련(기타)', '모피.무스탕', '화원.화초', '선물용품점'],
    'car': ['자동차정비', '차량부품.용품', '세차장', '타이어 판매점', '오토바이', '자전거', '주차장.폐차장', '차량임대 (렌터카)', '차량견인서비스',
            '자동차 (중고차)', '기타 운송기구', '기타 승객운송업'],
    'gas': ['주유소', '주유소 (LPG)', '기타 연료판매', '수소충전소', '전기차충전소'],
    'appliance': ['통신기기', '컴퓨터 및 소프트웨어', '통신.방문판매'],
    'realty': ['기타 부동산관련업', '부동산 중개'],
    'etc': ['기타 수리.수선전문', '기타 상품 판매점', '중고품 판매점', '인터넷상거래', '기타 대인서비스', '택배 서비스'],
}
# 소비자 추천과 무관한 업종 -> 통째로 제외
EXCLUDE_INDUSTRY = ['기타', '기계.장비(기타)', '기타 화물운송업', '광고기획.대행업', '판촉물.인쇄.복사', '기타 사무용 기기', '기타 전문서비스',
                    '법무 전문서비스', '세무 전문서비스', '창고보관업', '경비업', '각종 단체 회비', '기부금', '공공시설요금', '기타요금',
                    '고속도로 통행카드', '택시', '시내버스', '지하철', '일반 상품권', '소비조합(구내매점)', '총포류']

IND = {}
for k, names in BY_INDUSTRY.items():
    for n in names:
        IND[ns(n)] = k
EXC = {ns(n) for n in EXCLUDE_INDUSTRY}

# '기타 서비스' / '기타 식음료품'은 업종만으로 분류 불가 -> 가맹점명 키워드
SERVICE_KW = [  # 앞에 있는 규칙이 우선
    ('baby',    r'산모|육아|맘스|베이비|아기|아동|키즈|산후|출산'),
    ('beauty',  r'클리닝|청소|케어|세탁|뷰티|네일|마사지|왁싱|에스테틱|방역|살균|위생|크린|클린'),
    ('home',    r'인테리어|도배|설비|수리|에어컨|가전|이사|용달'),
    ('culture', r'공방|미술|스튜디오|도예|사진|공연|음악|문화|아뜰리에'),
    ('leisure', r'투어|여행|체험|캠핑|낚시|스포츠클럽|게임|방탈출|보드'),
    ('academy', r'교육|학원|상담|센터|연구원|아카데미|코칭'),
]
FOOD_KW = [
    # 반찬가게는 집에서 먹을 반찬을 사 가는 곳이라 장보기(슈퍼/마트). 이름에 반찬이 들어가면 다른 단어와 상관없이 마트, '찬장'(반찬가게 브랜드)도 마트 (사용자 확정 2026-12-11)
    ('mart',       r'반찬|^찬장'),
    ('cafe',       r'베이커리|케이크|떡|방앗간|빵|디저트|아이스크림|커피|카페|cafe|과자|마카롱|쿠키|뻥튀기|간식|도넛|와플'),
    ('restaurant', r'돈카츠|국밥|반찬|도시락|죽|국수|치킨|피자|족발|보쌈|고기|횟집|식당|분식|김밥|찌개|국|탕|찬|볶|밥|면|쌈|구이|갈비|오리'),
    ('mart',       r'유통|마트|식품|젓갈|정육|청과|야채|수산|건어물|농산|푸드|스토어|무인|할인|슈퍼|상회|농장|우유|두부|약초'),
]
SNACK = re.compile(r'분식|김밥|떡볶이|순대|튀김|오뎅|어묵|라볶이|핫도그|토스트|샌드위치')
SNACK_FROM = {'restaurant'}  # 음식점 계열 중 이름이 분식이면 분식으로

# 법인·단체 패턴: 업종이 모호한 곳에만 적용 (음식점·카페 등 명확한 업종에는 적용하지 않음)
CORP = re.compile(r'협동조합|사회적|\(주\)|주식회사|\(유\)|\(합\)|\(사\)|\(재\)|유한회사|에이전시|사업단|공동체|재단|법인|연구원|연구소|상조회|조합')
CORP_FOOD_EXTRA = re.compile(r'상사|통상')       # 기타 식음료품만 추가 제외
AMBIGUOUS = {ns(x) for x in ['기타 서비스', '기타 식음료품', '기타 상품 판매점', '기타 대인서비스', '기타 수리.수선전문',
                             '기타 종합소매점', '중고품 판매점', '인터넷상거래']}


# 방문판매 영업소(소비자가 가는 가게가 아님): 한 주소에 수십 건씩 등록돼 있다 (사용자 확정 2026-12-11)
VISIT_SALES = re.compile(r'아모레\s*카운셀러|아모레퍼시픽')

# 일반음식점으로 들어간 카페·베이커리 되살리기 (사용자 확정 2026-12-11)
#  - 이름에 카페·커피·제과 등이 있으면 카페/베이커리로 옮긴다.
#  - 단, 업종이 주점이거나 이름에 음식 단어(치킨·죽·김밥·식당·밥·샐러드…)가 같이 있으면 원래 분류를 유지한다.
#  - 만화·보드게임·키즈카페는 커피 가게가 아니므로 레저로 보낸다. 북·갤러리·공방카페는 카페.
CAFE_NAME = re.compile(r'카페|까페|cafe|커피|coffee|제과|베이커리|빵집|디저트|케이크|마카롱|도넛|와플|찻집|티룸|로스터', re.I)
CAFE_FOOD_WORD = re.compile(r'식당|죽|치킨|비비큐|BBQ|국밥|고기|횟|삼겹|샐러드|밥|면|분식|김밥|떡볶이|피자|버거|맥주|호프|술|포차|'
                            r'이자카야|막걸리|곱창|족발|라면|한식|양식|중식|일식|파스타|스테이크|뷔페|돈까스|돈카츠|쌈|탕|찌개|방앗간|비어|바$', re.I)
PUB_INDUSTRY = {ns(x) for x in ['일반주점', '단란주점', '유흥주점', '기타 주점', '주류 전문점']}
PLAY_CAFE = re.compile(r'만화|보드게임|키즈|사주|타로')


def fix_cafe(name, industry, cat):
    if cat != 'restaurant' or not CAFE_NAME.search(name):
        return cat
    if ns(industry) in PUB_INDUSTRY or CAFE_FOOD_WORD.search(name):
        return cat
    return 'leisure' if PLAY_CAFE.search(name) else 'cafe'


CLINIC_NAME = re.compile(r'(의원|내과|치과|한의원|약국|소아과|외과|안과|피부과|이비인후과|정형외과|산부인과|한약방|동물병원)(\(.*\))?$')
GAS_NAME = re.compile(r'주유소$')


def classify(name, industry):
    """-> (category_key | None, reason). None이면 제외."""
    u = ns(industry)
    if VISIT_SALES.search(name):
        return None, '제외:방문판매(아모레)'
    if u in EXC:
        return None, '제외:업종'
    if u in AMBIGUOUS and CORP.search(name):
        return None, '제외:법인·단체'
    if u == ns('기타 식음료품'):
        if CORP_FOOD_EXTRA.search(name):
            return None, '제외:법인·단체'
        for k, p in FOOD_KW:
            if re.search(p, name, re.I):
                cat = k
                break
        else:
            cat = 'mart'                       # 판단불가 -> 슈퍼/마트 (확정)
        if cat == 'restaurant' and SNACK.search(name):
            cat = 'snack'
        return cat, '기타식음료품'
    if u == ns('기타 서비스'):
        for k, p in SERVICE_KW:
            if re.search(p, name):
                return k, '기타서비스'
        return 'etc', '기타서비스(미분류)'
    cat = IND.get(u)
    if cat is None:
        raise SystemExit(f'매핑되지 않은 업종: {industry!r}')
    if cat in SNACK_FROM and SNACK.search(name):
        cat = 'snack'
    if cat in ('mart', 'beauty', 'etc', 'car') and CLINIC_NAME.search(name.strip()):   # 업종이 건강보조식품·화장품 등으로 잘못 들어온 병원·약국
        return 'hospital', '업종→이름으로 병원 재분류'
    if cat in ('car', 'etc') and GAS_NAME.search(name.strip()):                       # 업종이 세차장·차량부품으로 들어온 주유소
        return 'gas', '업종→이름으로 주유소 재분류'
    new = fix_cafe(name, industry, cat)
    if cat == 'cafe' and re.search(r'사주|타로', name):       # 업종이 커피전문점이어도 사주·타로카페는 레저 (사용자 확정)
        new = 'leisure'
    if new != cat:
        return new, '업종→이름으로 카페 재분류' if new == 'cafe' else '업종→이름으로 레저 재분류'
    return cat, '업종'


# ---------------------------------------------------------------- 주소·이름 정규화 (착한가격업소 매칭용)
ROAD = re.compile(r'([가-힣]+(?:\d+(?:번)?)?(?:로|길))(\d+(?:-\d+)?)(?!번|\d)')


def gu_of(addr):
    m = re.match(r'\s*대전\S*\s+(\S+구)', addr)
    return m.group(1) if m else None


def road_key(addr):
    g = gu_of(addr)
    if not g:
        return None
    s = ns(addr).split('(')[0]
    s = re.sub(r'^대전(광역시)?', '', s)
    s = s.replace(g, '', 1)          # '대전광역시 서구' / '대전 서구' 표기 차이 제거
    m = ROAD.match(s)
    return (g, m.group(1), m.group(2)) if m else None


def nname(s):
    s = re.sub(r'\(.*?\)', '', s or '')
    return re.sub(r'[^0-9a-z가-힣]', '', s.lower())


def same_name(a, b):
    a, b = nname(a), nname(b)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.6


# ---------------------------------------------------------------- 동 / 세부 종류 / 프랜차이즈
DONG_PAREN = re.compile(r'\(\s*([가-힣0-9]+(?:동|가))')            # '(둔산동, 크로바아파트)' -> 둔산동
DONG_PLAIN = re.compile(r'구\s*([가-힣0-9]+동)\s*\d')              # '유성구 노은동138-9' -> 노은동


def valid_dong(d):
    # '월평2동'(행정동 표기)은 '월평동'과 같은 동이므로 숫자를 떼고 판단한다. '○○상가', '○○로○○동' 같은 건물·도로명은 동이 아니다.
    base = re.sub(r'\d', '', d)
    return (bool(re.fullmatch(r'[가-힣]{1,6}동', base)) and not base.startswith('상가')
            and not base.endswith('상가동') and '로' not in base and '층' not in d
            and base.count('동') == 1                                   # '상서동평촌동'처럼 동이 두 번 붙은 글자 제외
            and base not in {'가동', '나동', '다동', '라동', '마동', '번동'})  # 건물 '가동·나동'(A동·B동) 제외


# 공식 법정동 목록: 대전광역시청 '행정구역' 페이지(2024-12말, 5개 구 법정동 177개)
# https://www.daejeon.go.kr/drh/DrhContentsHtmlView.do?menuSeq=1716
LEGAL_DONG = {
    '동구': '원동 정동 중동 소제동 신안동 인동 신흥동 효동 천동 가오동 판암동 삼정동 용운동 대동 자양동 가양동 용전동 성남동 홍도동 삼성동 추동 비룡동 주산동 용계동 마산동 효평동 직동 세천동 신상동 신하동 신촌동 사성동 내탑동 오동 주촌동 낭월동 대별동 이사동 대성동 장척동 소호동 구도동 삼괴동 상소동 하소동',
    '중구': '은행동 선화동 목동 중촌동 대흥동 문창동 석교동 옥계동 호동 대사동 부사동 용두동 오류동 태평동 유천동 문화동 산성동 사정동 안영동 구완동 무수동 침산동 목달동 정생동 어남동 금동',
    '서구': '복수동 도마동 정림동 괴곡동 변동 용문동 탄방동 둔산동 괴정동 가장동 내동 갈마동 월평동 만년동 가수원동 도안동 관저동 흑석동 매노동 산직동 장안동 평촌동 오동 우명동 원정동 용촌동 봉곡동',
    '유성구': '성북동 세동 송정동 방동 원내동 교촌동 대정동 용계동 학하동 계산동 덕명동 복용동 원신흥동 봉명동 상대동 구암동 장대동 죽동 궁동 어은동 구성동 갑동 노은동 하기동 지족동 수남동 안산동 외삼동 반석동 신성동 가정동 도룡동 장동 방현동 화암동 덕진동 추목동 자운동 신봉동 전민동 문지동 원촌동 봉산동 송강동 금고동 대동 금탄동 신동 둔곡동 구룡동 관평동 용산동 탑립동',
    '대덕구': '오정동 대화동 읍내동 연축동 신대동 와동 장동 비래동 송촌동 중리동 법동 신탄진동 삼정동 용호동 이현동 갈전동 부수동 황호동 미호동 석봉동 덕암동 상서동 평촌동 목상동 문평동 신일동',
}
LEGAL_DONG = {g: set(v.split()) for g, v in LEGAL_DONG.items()}
DONG_TYPO = {'대평동': '태평동'}   # 주소 오타 (예: '대전 중구 태평로15 ... (대평동, 버드내마을아파트)')


def dong_of(addr, gu=None):
    """주소에서 동을 뽑되, 공식 법정동 목록에 있는 것만 인정한다(건물명·오타·행정동 표기 제외).
    주소에 후보가 여러 개면(예: '(종합관리사동22-1)(사정동)') 공식 법정동에 해당하는 첫 후보를 고른다."""
    cands = [m.group(1) for m in DONG_PAREN.finditer(addr)]
    cands += [m.group(1) for m in DONG_PLAIN.finditer(addr)]
    official = LEGAL_DONG.get(gu) if gu else set().union(*LEGAL_DONG.values())
    for c in cands:
        d = re.sub(r'\d', '', c)               # 월평2동 -> 월평동
        d = DONG_TYPO.get(d, d)
        if d in official:
            return d
    return ''


# 세부 종류(sub_type): 같은 '메뉴/종류'로 추천할 수 있을 때만 값을 둔다. 못 가르면 빈 값 -> 카테고리까지만 추천.
SUB_BY_INDUSTRY = {
    '커피전문점': '커피', '제과.제빵': '베이커리', '아이스크림전문점': '아이스크림',
    '치킨전문점': '치킨', '중식전문점': '중식', '일식전문점': '일식', '서양식전문점': '양식', '패스트푸드점': '패스트푸드',
    '일반주점': '주점', '단란주점': '주점', '유흥주점': '주점', '기타 주점': '주점', '주류 전문점': '주점',
}
SUB_FOOD_KW = [  # 일반음식점·기타 음식점·기타 식음료품 안에서 이름으로 가를 때. 앞 규칙 우선.
    ('치킨', r'치킨|통닭|닭강정'),
    ('중식', r'반점|짜장|짬뽕|중국|마라|탕수육'),
    ('일식', r'초밥|스시|돈카츠|돈까스|우동|라멘|이자카야|일식|사시미'),
    ('양식', r'파스타|스테이크|피자|버거|브런치|샐러드'),
    ('국밥·탕', r'국밥|순대국|해장국|설렁탕|곰탕|감자탕|삼계탕|갈비탕|추어탕'),
    ('고기·구이', r'고기|갈비|삼겹|곱창|막창|대창|족발|보쌈|구이|오리|바베큐|바비큐|정육식당'),
    ('횟집·해산물', r'횟집|회센터|수산|해물|조개|물회|낙지|아구|꽃게|장어'),
    ('면요리', r'냉면|칼국수|국수|막국수|수제비|쌀국수|면옥'),
    ('한식(백반·찌개)', r'백반|찌개|한정식|밥상|정식|식당|비빔밥|쌈밥|두부|청국장|곤드레'),
]
SUB_FOOD_INDUSTRIES = {ns(x) for x in ['일반음식점', '기타 음식점', '기타 식음료품']}


def sub_of(cat, name, industry):
    u = ns(industry)
    if cat == 'snack':
        return '분식'
    if cat == 'cafe' and IND.get(u) == 'restaurant':       # 음식점 업종에서 이름으로 카페로 옮겨진 곳
        if re.search(r'제과|베이커리|빵|케이크|마카롱|도넛|와플', name):
            return '베이커리'
        return '커피'
    if u in {ns(k) for k in SUB_BY_INDUSTRY}:
        return next(v for k, v in SUB_BY_INDUSTRY.items() if ns(k) == u)
    if cat in ('restaurant', 'cafe') and u in SUB_FOOD_INDUSTRIES:
        for label, p in SUB_FOOD_KW:
            if re.search(p, name):
                return label
        if cat == 'cafe':
            return '떡·방앗간' if re.search(r'떡|방앗간', name) else ''
        return ''
    # 그 외: 업종이 구체적이면 업종명을 세부 종류로 쓰고, '기타 ○○' 같은 뭉뚱그린 업종은 비운다
    if industry.startswith('기타') or u in {ns('식음료(기타)'), ns('기계.장비(기타)')} or u in AMBIGUOUS:
        return ''
    return industry.strip()


# ---------------------------------------------------------------- 추천용 세부 그룹(rec_group)
# 화면 카테고리(19개)는 그대로 두고, 백엔드에서는 '대체가 되는 가게끼리' 묶는 세부 그룹 ~120개를 따로 둔다.
#   - 대체 추천은 같은 rec_group 을 먼저, 그다음 같은 family(비슷한 그룹)까지만 넓힌다. 카테고리 전체로는 넓히지 않는다.
#   - 예) 영화관 -> 같은 family 'show'(영화관·공연장). 웨딩·점술·사진관은 도서/문화/공연 안에 있어도 영화관 대체가 되지 않는다.
# (key, 한글 이름, category_key, family)  family 가 비면 key 와 같다. 어느 정도 비슷한 결이면 추천하도록 넉넉하게 묶는다(주점 <-> 포차·술집·바, 한식 <-> 국밥·고기·횟집 …).
GROUPS = [
    ('pharmacy', '약국', 'hospital', ''),
    ('dental', '치과', 'hospital', ''),
    ('oriental', '한의원·한방', 'hospital', ''),
    ('internal', '내과·일반병원', 'hospital', 'clinic'),
    ('pediatric', '소아과', 'hospital', 'clinic'),
    ('ent', '이비인후과', 'hospital', 'clinic'),
    ('ortho', '정형외과', 'hospital', 'clinic'),
    ('derma', '피부과·성형외과', 'hospital', ''),
    ('obgyn', '산부인과', 'hospital', ''),
    ('eye', '안과', 'hospital', ''),
    ('psych', '신경정신과', 'hospital', ''),
    ('surgery', '외과', 'hospital', 'clinic'),
    ('vet', '동물병원', 'hospital', ''),
    ('nursing', '요양병원', 'hospital', ''),
    ('hospital_other', '기타 의료', 'hospital', 'clinic'),
    ('convenience', '편의점', 'mart', 'grocery'),
    ('produce', '청과·농산물', 'mart', 'fresh'),
    ('meat', '정육', 'mart', 'fresh'),
    ('seafood', '수산·건어물', 'mart', 'fresh'),
    ('supermarket', '슈퍼·마트', 'mart', 'grocery'),
    ('sidedish', '반찬가게', 'mart', 'grocery'),
    ('health_food', '건강식품·인삼', 'mart', ''),
    ('pet', '반려동물용품', 'mart', ''),
    ('agri', '농자재·사료', 'mart', ''),
    ('gym', '헬스·피트니스', 'sports', 'fitness'),
    ('pilates_yoga', '필라테스·요가', 'sports', 'fitness'),
    ('martial', '무술도장', 'sports', 'fitness'),
    ('golf', '골프·스크린골프', 'sports', 'ball_golf'),
    ('ball_sports', '볼링·탁구·구기', 'sports', 'ball_golf'),
    ('swim', '수영', 'sports', 'fitness'),
    ('sports_goods', '스포츠용품', 'sports', ''),
    ('sports_other', '기타 스포츠', 'sports', 'ball_golf'),
    ('hair', '미용실·이발소', 'beauty', ''),
    ('skin', '피부·체형관리', 'beauty', 'body_care'),
    ('nail', '네일·왁싱', 'beauty', 'body_care'),
    ('cosmetics', '화장품', 'beauty', ''),
    ('laundry', '세탁', 'beauty', ''),
    ('bath', '목욕·찜질방', 'beauty', 'body_care'),
    ('massage', '마사지·안마', 'beauty', 'body_care'),
    ('beauty_supply', '미용재료·가발', 'beauty', ''),
    ('beauty_other', '기타 미용·위생', 'beauty', 'body_care'),
    ('karaoke', '노래방', 'leisure', 'play'),
    ('billiards', '당구장', 'leisure', 'play'),
    ('arcade', '오락실·게임', 'leisure', 'play'),
    ('travel', '여행사', 'leisure', ''),
    ('themepark', '놀이시설', 'leisure', ''),
    ('escape_board', '방탈출·보드게임·만화카페', 'leisure', 'play'),
    ('leisure_other', '기타 레저', 'leisure', ''),
    ('tutoring', '입시·보습학원', 'academy', 'study'),
    ('arts_academy', '예체능학원', 'academy', ''),
    ('language', '외국어학원', 'academy', 'study'),
    ('vocational', '직업훈련학원', 'academy', 'study'),
    ('kindergarten', '유치원', 'academy', ''),
    ('school', '학교', 'academy', ''),
    ('driving', '운전학원', 'academy', ''),
    ('study_abroad', '유학·이민', 'academy', ''),
    ('edu_goods', '교구·교재', 'academy', 'stationery'),
    ('stationery', '문구·사무용품', 'academy', 'stationery'),
    ('uniform', '교복', 'academy', ''),
    ('academy_other', '기타 교육', 'academy', 'study'),
    ('furniture', '가구', 'home', 'living'),
    ('interior', '인테리어·도배', 'home', 'living'),
    ('bedding', '침구·커튼', 'home', 'living'),
    ('building_equip', '건축자재·보일러·샷시', 'home', 'living'),
    ('kitchenware', '주방·생활용품', 'home', 'living'),
    ('lighting', '조명·전기', 'home', 'living'),
    ('home_appliance', '가전·정수기', 'home', 'living'),
    ('home_other', '기타 주방·인테리어', 'home', 'living'),
    ('hotel', '호텔·숙박', 'stay', ''),
    ('stay_other', '기타 숙박', 'stay', 'hotel'),
    ('bookstore', '서점', 'culture', ''),
    ('cinema', '영화관', 'culture', 'show'),
    ('performance', '공연장', 'culture', 'show'),
    ('music_inst', '악기', 'culture', ''),
    ('art_supply', '화방·미술용품', 'culture', ''),
    ('art_craft', '공예·예술품·기념품', 'culture', ''),
    ('photo', '사진관', 'culture', ''),
    ('camera', '카메라', 'culture', ''),
    ('toy', '완구', 'culture', ''),
    ('music_media', '음반·비디오', 'culture', ''),
    ('wedding', '웨딩·예식', 'culture', ''),
    ('fortune', '점술', 'culture', ''),
    ('workshop', '공방·체험', 'culture', ''),
    ('culture_other', '기타 문화', 'culture', ''),
    ('chicken', '치킨', 'restaurant', 'quick_meal'),
    ('chinese', '중식', 'restaurant', 'chinese'),
    ('japanese', '일식', 'restaurant', 'japanese'),
    ('western', '양식', 'restaurant', 'western'),
    ('fastfood', '패스트푸드', 'restaurant', 'quick_meal'),
    ('gukbap', '국밥·탕', 'restaurant', 'korean_meal'),
    ('bbq', '고기·구이', 'restaurant', 'korean_meal'),
    ('raw_fish', '횟집·해산물', 'restaurant', 'korean_meal'),
    ('noodle', '면요리', 'restaurant', 'korean_meal'),
    ('pho', '쌀국수·아시안', 'restaurant', 'pho'),
    ('korean', '한식(백반·찌개)', 'restaurant', 'korean_meal'),
    ('pub', '주점', 'restaurant', 'drink'),
    ('buffet', '뷔페', 'restaurant', ''),
    ('restaurant_other', '기타 음식점', 'restaurant', 'korean_meal'),
    ('snack', '분식', 'snack', 'quick_meal'),
    ('coffee', '커피·카페', 'cafe', 'dessert'),
    ('bakery', '제과·베이커리', 'cafe', 'dessert'),
    ('icecream', '아이스크림', 'cafe', 'dessert'),
    ('ricecake', '떡·방앗간', 'cafe', 'dessert'),
    ('dessert_other', '기타 디저트', 'cafe', 'dessert'),
    ('postpartum', '산후조리원', 'baby', ''),
    ('kids_clothing', '아동복', 'baby', ''),
    ('care_facility', '보육·복지시설', 'baby', ''),
    ('baby_other', '기타 산모·육아', 'baby', ''),
    ('clothes', '의류', 'fashion', 'apparel'),
    ('underwear', '내의', 'fashion', 'apparel'),
    ('shoes', '신발', 'fashion', 'apparel'),
    ('bag', '가방', 'fashion', 'apparel'),
    ('department', '백화점', 'fashion', 'apparel'),
    ('glasses', '안경', 'fashion', 'accessory'),
    ('jewelry', '시계·귀금속', 'fashion', 'accessory'),
    ('flower', '꽃집', 'fashion', ''),
    ('gift', '선물용품', 'fashion', 'accessory'),
    ('hanbok', '한복·양복', 'fashion', 'apparel'),
    ('fashion_other', '기타 잡화', 'fashion', 'apparel'),
    ('car_repair', '자동차정비', 'car', 'car_service'),
    ('car_parts', '차량용품', 'car', 'car_service'),
    ('carwash', '세차', 'car', 'car_service'),
    ('tire', '타이어', 'car', 'car_service'),
    ('two_wheel', '자전거·오토바이', 'car', ''),
    ('parking', '주차장', 'car', ''),
    ('car_rental', '렌터카', 'car', ''),
    ('used_car', '중고차', 'car', ''),
    ('car_other', '기타 자동차', 'car', 'car_service'),
    ('gas_station', '주유소', 'gas', ''),
    ('ev_charge', '충전소', 'gas', ''),
    ('phone', '휴대폰·통신기기', 'appliance', ''),
    ('computer', '컴퓨터', 'appliance', ''),
    ('telecom_sales', '통신 판매', 'appliance', 'phone'),
    ('appliance_other', '기타 가전', 'appliance', ''),
    ('realty', '부동산', 'realty', ''),
    ('parcel', '택배', 'etc', ''),
    ('repair_misc', '수리·수선', 'etc', ''),
    ('used_goods', '중고품', 'etc', ''),
    ('etc_other', '기타', 'etc', ''),
    ('nightlife', '유흥·단란주점', 'restaurant', 'nightlife'),   # 룸살롱 등. 포차·술집의 대체로 나오지 않게 주점과 분리 (사용자 확정 2026-12-15)
]
GROUP_CAT = {g[0]: g[2] for g in GROUPS}

# 업종(원문) -> rec_group. 이름으로 더 가를 수 있는 업종은 아래 rec_group_of 에서 따로 처리한다.
GROUP_BY_INDUSTRY = {
    '약국': 'pharmacy', '의약품판매': 'pharmacy', '기타 약품.의료기기': 'pharmacy', '치과': 'dental', '한의원': 'oriental', '한약방': 'oriental',
    '한방병원': 'oriental', '내과': 'internal', '일반병원': 'internal', '종합병원': 'internal', '소아과': 'pediatric', '이비인후과': 'ent',
    '정형외과': 'ortho', '피부과': 'derma', '성형외과': 'derma', '산부인과': 'obgyn', '안과': 'eye', '신경정신과': 'psych', '외과': 'surgery',
    '동물병원': 'vet', '요양병원': 'nursing', '기타 의료업': 'hospital_other',
    '편의점': 'convenience', '농산물,청과물': 'produce', '축산물,정육점': 'meat', '수산물,건어물': 'seafood', '슈퍼마켓.마트': 'supermarket',
    '연쇄점': 'supermarket', '대형 할인점': 'supermarket', '농수축협직판장': 'supermarket', '농협식품전문점': 'supermarket',
    '기타 종합소매점': 'supermarket', '기타 상설할인.아울렛': 'supermarket', '식음료(기타)': 'supermarket',
    '건강보조식품': 'health_food', '인삼 전문점': 'health_food', '한국인삼공사': 'health_food', '애완동물,용품': 'pet', '비료.사료.종자': 'agri',
    '헬스클럽': 'gym', '무술도장 등(학원)': 'martial', '골프연습장': 'golf', '전문 스포츠용품점': 'sports_goods', '종합 스포츠용품점': 'sports_goods',
    '기타 레저,스포츠용품': 'sports_goods',
    '미용실(두발전문)': 'hair', '이발소': 'hair', '피부.체형미 관리': 'skin', '화장품': 'cosmetics', '세탁업': 'laundry', '사우나.목욕탕.찜질방': 'bath',
    '안마시술소': 'massage', '미용재료': 'beauty_supply', '가발': 'beauty_supply',
    '노래방': 'karaoke', '당구장': 'billiards', '성인오락실': 'arcade', '여행사': 'travel', '테마파크(놀이시설)': 'themepark',
    '입시학원,보습학원': 'tutoring', '예체능 계열 학원': 'arts_academy', '외국어학원': 'language', '기술.직업훈련학원': 'vocational', '유치원': 'kindergarten',
    '초중고등학교': 'school', '대학교. 대학원': 'school', '자동차운전학원': 'driving', '유학.이민 대행사': 'study_abroad', '교육 및 교구': 'edu_goods',
    '문구,사무용품': 'stationery', '교복': 'uniform',
    '가구판매점': 'furniture', '철재,사무용 가구': 'furniture', '실내장식 (인테리어)': 'interior', '침구 및 수예품': 'bedding', '커튼.카펫.수건': 'bedding',
    '기타 건축자재': 'building_equip', '보일러,펌프,샷시': 'building_equip', '기타 가정.주방용품': 'kitchenware', '조명기구. 전기': 'lighting',
    '가전제품': 'home_appliance', '정수기.비데': 'home_appliance', '기타 전자제품': 'home_appliance',
    '기타 숙박업소': 'stay_other', '호텔 (특급외)': 'hotel', '호텔 (특급)': 'hotel', '레저용 숙박업소': 'stay_other',
    '서적': 'bookstore', '악기 판매점': 'music_inst', '화방.표구점': 'art_supply', '민예품,공예품': 'art_craft', '예술품.골동품': 'art_craft',
    '수집품,기념품': 'art_craft', '비디오.음반': 'music_media', '사진관. 현상소': 'photo', '완구': 'toy', '웨딩토탈서비스': 'wedding', '예식장': 'wedding',
    '기타가례서비스': 'wedding', '점술업': 'fortune', '카메라. 캠코더': 'camera',
    '뷔페.출장연회': 'buffet',
    '산후조리원': 'postpartum', '아동.유아복': 'kids_clothing', '요양.보육.복지시설': 'care_facility',
    '일반의류': 'clothes', '의류관련(기타)': 'clothes', '모피.무스탕': 'clothes', '내의류': 'underwear', '구두.신발': 'shoes', '가방.핸드백': 'bag',
    '안경.광학제품': 'glasses', '시계. 귀금속': 'jewelry', '화원.화초': 'flower', '선물용품점': 'gift', '양복점.한복점': 'hanbok', '기타 잡화': 'fashion_other',
    '자동차정비': 'car_repair', '차량부품.용품': 'car_parts', '세차장': 'carwash', '타이어 판매점': 'tire', '오토바이': 'two_wheel', '자전거': 'two_wheel',
    '기타 운송기구': 'two_wheel', '주차장.폐차장': 'parking', '차량임대 (렌터카)': 'car_rental', '자동차 (중고차)': 'used_car',
    '차량견인서비스': 'car_other', '기타 승객운송업': 'car_other',
    '주유소': 'gas_station', '주유소 (LPG)': 'gas_station', '기타 연료판매': 'gas_station', '수소충전소': 'ev_charge', '전기차충전소': 'ev_charge',
    '통신기기': 'phone', '컴퓨터 및 소프트웨어': 'computer', '통신.방문판매': 'telecom_sales',
    '기타 부동산관련업': 'realty', '부동산 중개': 'realty',
    '택배 서비스': 'parcel', '기타 수리.수선전문': 'repair_misc', '중고품 판매점': 'used_goods',
}
GROUP_BY_INDUSTRY = {ns(k): v for k, v in GROUP_BY_INDUSTRY.items()}
# 음식·카페·분식은 이미 있는 sub_type 라벨을 그룹으로 옮긴다
GROUP_BY_SUB = {
    '치킨': 'chicken', '중식': 'chinese', '일식': 'japanese', '양식': 'western', '패스트푸드': 'fastfood', '국밥·탕': 'gukbap', '고기·구이': 'bbq',
    '횟집·해산물': 'raw_fish', '면요리': 'noodle', '한식(백반·찌개)': 'korean', '주점': 'pub', '커피': 'coffee', '베이커리': 'bakery',
    '아이스크림': 'icecream', '떡·방앗간': 'ricecake', '분식': 'snack',
}
# 이름 키워드로 가르는 규칙 (카테고리별, 앞 규칙 우선). 업종이 '기타 …'거나 비어 있는 가게에 쓴다.
GROUP_NAME_KW = {
    'mart': [('sidedish', r'반찬|^찬장'), ('meat', r'정육|한우|축산|고기|돼지|닭'), ('produce', r'청과|야채|과일|농산|채소|쌀|곡물'),
             ('seafood', r'수산|건어물|젓갈|생선|해물|횟감'), ('health_food', r'인삼|홍삼|건강|약초|영양'), ('pet', r'펫|애견|애묘|반려|동물'),
             ('convenience', r'편의점|무인')],
    'sports': [('pilates_yoga', r'필라테스|요가|발레|무용'), ('golf', r'골프|스크린'), ('ball_sports', r'볼링|탁구|배드민턴|테니스|농구|축구|야구|스쿼시|당구'),
               ('swim', r'수영|아쿠아'), ('martial', r'태권|검도|합기|주짓수|복싱|킥복|유도|무술|격투'), ('gym', r'헬스|피트니스|크로스핏|짐|GYM|PT')],
    'leisure': [('escape_board', r'방탈출|보드게임|만화|오락|게임|PC방|피씨방'), ('karaoke', r'노래|코인'), ('billiards', r'당구|포켓'),
                ('travel', r'여행|투어'), ('themepark', r'테마|놀이|키즈|체험')] + [('sports_other', r'$^')],
    'beauty': [('nail', r'네일|왁싱|속눈썹|반영구|아이래쉬'), ('hair', r'헤어|미용|이발|바버|머리|살롱'), ('skin', r'피부|에스테틱|스킨|관리|뷰티'),
               ('laundry', r'세탁|크리닝|클리닝|빨래|런드리'), ('massage', r'마사지|지압|스파|안마'), ('bath', r'목욕|사우나|찜질')],
    'academy': [('tutoring', r'학원|보습|입시|수학|영어|국어|과학'), ('arts_academy', r'피아노|미술|음악|발레|무용|댄스|서예|예체능|태권'),
                ('language', r'외국어|어학|영어|중국어|일본어'), ('vocational', r'직업|기술|컴퓨터|요리|제과|바리스타'), ('kindergarten', r'유치원|어린이집')],
    'home': [('interior', r'인테리어|도배|장판|바닥|설비|시공'), ('furniture', r'가구|침대|소파|책상'), ('bedding', r'침구|커튼|카페트|블라인드'),
             ('lighting', r'조명|전기|전등'), ('home_appliance', r'가전|전자|에어컨')],
    'culture': [('workshop', r'공방|도예|체험|원데이|클래스|공예'), ('art_supply', r'미술|화방|표구'), ('performance', r'공연|극장|콘서트|뮤지컬|연극|아트홀'),
                ('music_inst', r'악기|음악|피아노'), ('photo', r'사진|스튜디오|포토'), ('bookstore', r'서점|책방|북스|문고'), ('wedding', r'웨딩|예식|결혼'),
                ('fortune', r'사주|타로|점집|철학원')],
    'baby': [('postpartum', r'산후|조리원'), ('kids_clothing', r'아동|유아|키즈|베이비'), ('care_facility', r'어린이집|보육|복지')],
    'car': [('carwash', r'세차'), ('tire', r'타이어'), ('car_repair', r'정비|카센터|자동차|오토|모터스|카케어'), ('car_parts', r'용품|부품|튜닝|블랙박스|썬팅'),
            ('two_wheel', r'자전거|바이크|오토바이'), ('car_rental', r'렌트|렌터카|리스'), ('used_car', r'중고차|카마켓|딜러')],
    'appliance': [('phone', r'폰|휴대|통신|텔레콤|모바일'), ('computer', r'컴퓨터|PC|노트북|소프트')],
    'etc': [('parcel', r'택배|퀵|배송'), ('repair_misc', r'수리|수선|열쇠|세탁|금은방')],
    'hospital': [('pharmacy', r'약국'), ('dental', r'치과'), ('oriental', r'한의|한방'), ('vet', r'동물|펫'), ('internal', r'내과|의원|병원')],
}
# 일반음식점인데 sub_type 이 비어 있던 가게를 이름으로 한 번 더 가른다 (앞 규칙 우선)
RESTAURANT_NAME_KW = [
    ('pub', r'포차|맥주|호프|주막|술집|와인|바$|꼬치|닭발|이자카야|막걸리|전집|빈대떡|파전|오뎅탕|먹태'),
    ('bbq', r'오겹|푸줏간|정육식당|뼈칼집|돼지|한우|대패|흑염소|염소|육회|막창|양꼬치|숯불|삼겹|갈매기|항정|소고기|오리|닭갈비|닭구이|곱창|양념갈비'),
    ('raw_fish', r'굴세상|굴보쌈|오징어|매운탕|메기|참치|조개|꽃게|대게|아구|쭈꾸미|주꾸미|낙지|생선|해물|송어|민물|장어'),
    ('noodle', r'칼국|국시|우동|냉면|짬뽕|면가|라면'),
    ('gukbap', r'추어|탕$|해장|곰탕|국밥|수육|순대'),
    ('korean', r'샤[브부]|복집|복어|명태|두찜|뽈|도시락|집밥|밥집|밥상|한식|백반|볶음밥|비빔|덮밥|찜닭|닭도리|불백|불고기|두루치기|제육|쌈|한정식|가든|정식'),
]
# 사용자가 직접 알려준 상호별 분류 (2026-12-15). 지점명이 붙은 것('게다 둔산점')도 같은 가게로 본다.
MANUAL_GROUP = {'게다': 'pub', '교반': 'korean', '미소야': 'japanese', '별미일번지': 'bbq', '푸줏간': 'bbq'}


def manual_group(name):
    n = re.sub(r'\(.*?\)', '', name).strip()
    for k, g in MANUAL_GROUP.items():
        if n.startswith(k) and re.fullmatch(r'\s*(대전)?\S*점?', n[len(k):]):
            return g
    return None


CINEMA_NAME = re.compile(r'시네마|CGV|메가박스|영화|롯데시네|시네큐브|극장|씨네', re.I)


def rec_group_of(cat, name, industry, sub_type):
    """카테고리 안에서 '서로 대체가 되는 가게끼리' 묶는 세부 그룹 키. 못 가르면 카테고리별 '기타' 그룹."""
    u = ns(industry)
    if cat == 'restaurant' and manual_group(name):
        return manual_group(name)
    if cat == 'restaurant' and '쌀국수' in name and not manual_group(name):
        return 'pho'
    if cat == 'restaurant' and (u in {ns('유흥주점'), ns('단란주점')} or re.search(r'룸의정석|룸살롱|가라오케|봉마담|노래주점|나이트클럽|단란', name)):
        return 'nightlife'
    if cat in ('restaurant', 'cafe', 'snack'):
        g = GROUP_BY_SUB.get(sub_type)
        if g and (GROUP_CAT[g] == cat or (cat, GROUP_CAT[g]) == ('snack', 'snack')):
            return g
        if cat == 'restaurant' and u != ns('뷔페.출장연회'):
            for key, pat in RESTAURANT_NAME_KW:
                if re.search(pat, name):
                    return key
        if cat == 'restaurant':
            return 'buffet' if u == ns('뷔페.출장연회') else 'restaurant_other'
        return 'snack' if cat == 'snack' else 'dessert_other'
    if u == ns('영화.공연장'):
        return 'cinema' if CINEMA_NAME.search(name) else 'performance'
    g = GROUP_BY_INDUSTRY.get(u)
    if g and GROUP_CAT[g] == cat:
        return g
    for key, pat in GROUP_NAME_KW.get(cat, []):
        if re.search(pat, name, re.I):
            return key
    return {'hospital': 'hospital_other', 'mart': 'supermarket', 'sports': 'sports_other', 'beauty': 'beauty_other', 'leisure': 'leisure_other',
            'academy': 'academy_other', 'home': 'home_other', 'stay': 'stay_other', 'culture': 'culture_other', 'baby': 'baby_other',
            'fashion': 'fashion_other', 'car': 'car_other', 'gas': 'gas_station', 'appliance': 'appliance_other', 'realty': 'realty',
            'etc': 'etc_other'}[cat]


FRANCHISE = re.compile('|'.join([
    # 커피·디저트·베이커리
    r'메가\s*(MGC|엠지씨)?\s*커피|메가커피|컴포즈|스타벅스|이디야|빽다방|투썸|할리스|탐앤탐스|엔제리너스|공차|매머드|더벤티|폴바셋|커피빈|파스쿠찌|요거프레소|카페베네|드롭탑|카페\s*드롭탑|설빙|쥬씨|요아정|던킨|배스킨|파리바게|뚜레쥬르|크리스피\s*크림|노티드|라라브레드',
    # 패스트푸드·분식·한식 프랜차이즈
    r'맥도날드|롯데리아|버거킹|KFC|맘스터치|서브웨이|노브랜드\s*버거|파파이스|한솥|본죽|본도시락|김밥천국|고봉민|명륜진사갈비|새마을식당|백종원|홍콩반점|역전할머니|오봉도시락|죠스떡볶이|청년다방|신전떡볶이|응급실국물떡볶이|바르다김선생|이삭토스트|스쿨푸드|마라탕\s*공방',
    # 치킨·피자
    r'교촌치킨|BHC|비에이치씨|비에치시|BBQ|비비큐|굽네|네네치킨|푸라닭|처갓집|페리카나|노랑통닭|60계|호식이|멕시카나|지코바|자담치킨|도미노|피자헛|미스터피자|파파존스|피자마루|오구피자|피자알볼로|반올림피자|빕스|애슐리|아웃백|매드포갈릭|채선당|맥주창고|59쌀피자|동대문엽기떡볶이|청춘껍데기|가마치통닭',
    # 편의점·마트·유통
    r'(^|[^A-Za-z])CU([^A-Za-z]|$)|씨유|GS\s*25|지에스25|세븐일레븐|이마트|홈플러스|롯데마트|롯데슈퍼|노브랜드|GS더프레시|하나로\s*마트|올리브영|다이소|아리따움|이니스프리|미샤|토니모리|더페이스샵|네이처리퍼블릭',
    # 생활·서비스·건강·의류·자동차·주유소
    r'크린토피아|월드크리닝|세탁특공대|애니타임|스포애니|짐박스|스피드메이트|오토오아시스|타이어뱅크|다비치|안경매니저|유니클로|무신사|SK에너지|SK주유|GS칼텍스|S-?OIL|에쓰오일|현대오일뱅크|알뜰주유소|NH-?OIL|직영주유소|교보문고|영풍문고|반디앤루니스|알라딘|YES24|리바이스|탑텐|스파오|에잇세컨즈',
]), re.I)


def franchise_of(name):
    return bool(FRANCHISE.search(name))


# 지점명이 붙은 체인 찾기: '감성커피 대전관평점', '더리터(유성온천점)' 처럼 '브랜드 + 지점명점' 꼴이 서로 다른 주소에서 3곳 이상 나오면 그 브랜드는 프랜차이즈.
# 브랜드 목록(FRANCHISE)에 없어도 잡힌다. 지점명 없이 브랜드명만 쓴 곳('감성커피')과 띄어쓰기 없는 '감성커피대전괴정점'도 같은 브랜드로 본다.
BRANCH = re.compile(r'^(.+?)[\s(]+(?:대전)?[가-힣0-9]{1,8}(?:지점|점)\)?$')
BRAND_MIN_SITES = 3        # 브랜드명이 짧을 때(3글자~): 서로 다른 주소 3곳 이상
BRAND_MIN_LEN = 3
BRAND_MIN_SITES_LONG = 2   # 브랜드명이 4글자 이상이면 2곳만 나와도 체인으로 본다(우연히 겹칠 확률이 낮다)
BRAND_LONG_LEN = 4
NOT_BRANDS = {'복권판매점'}   # 업종 이름이라 브랜드가 아닌 것


def brand_key(s):
    return re.sub(r'[^0-9a-z가-힣]', '', re.sub(r'\(주\)|주식회사|\(유\)', '', s).lower())


def find_chain_brands(items):
    """items: (name, address) 목록 -> 체인으로 볼 브랜드 키 집합"""
    sites = collections.defaultdict(set)
    for name, addr in items:
        m = BRANCH.match(name.strip())
        if m:
            b = brand_key(m.group(1))
            if len(b) >= BRAND_MIN_LEN and b not in NOT_BRANDS:
                sites[b].add(ns(addr))
    return {b for b, a in sites.items()
            if len(a) >= BRAND_MIN_SITES or (len(b) >= BRAND_LONG_LEN and len(a) >= BRAND_MIN_SITES_LONG)}


def is_chain(name, brands):
    k = brand_key(name)
    if k in brands:                                     # 지점명 없이 브랜드명만
        return True
    m = BRANCH.match(name.strip())
    if m and brand_key(m.group(1)) in brands:
        return True
    # 띄어쓰기 없는 '감성커피대전괴정점': 브랜드로 시작하고 나머지가 짧은 지점명
    for b in brands:
        if k.startswith(b) and k.endswith('점') and 2 <= len(k) - len(b) <= 10:
            return True
    return False


# ---------------------------------------------------------------- 로드
def find(pattern):
    c = [p for p in glob.glob(os.path.join(ROOT, pattern)) if not os.path.basename(p).startswith('~')]
    if not c:
        raise SystemExit(f'파일 없음: {pattern}')
    return sorted(c)[-1]


merch_file = find('*가맹점 정보*.csv')
good_file = find('*착한가격업소*.csv')
rows = list(csv.DictReader(open(merch_file, encoding='utf-8-sig')))

# 착한가격업소 CSV: 헤더 없음, cp949. 컬럼 = 시도,시군,업종,업소명,주소,메뉴1,가격1,...
good = []
with open(good_file, encoding='cp949', newline='') as fh:
    for r in csv.reader(fh):
        if len(r) >= 5 and r[0].strip().startswith('대전'):
            good.append({'gu': r[1].strip(), 'ind': r[2].strip(), 'name': r[3].strip(), 'addr': r[4].strip()})
good_idx = collections.defaultdict(list)
for i, g in enumerate(good):
    k = road_key(g['addr'])
    g['key'] = k
    if k:
        good_idx[k].append(i)

# ---------------------------------------------------------------- 좌표 (geocode_merchants.py 가 만든 캐시가 있으면 합친다)
def clean_address(a):
    return re.sub(r'\s+', ' ', re.split(r'[,(]', a)[0]).strip()


COORD = {}
_cache = os.path.join(OUT_DIR, 'geocode_cache.csv')
if os.path.exists(_cache):
    for _r in csv.DictReader(open(_cache, encoding='utf-8')):
        if _r['lng'] and _r['lat']:
            COORD[_r['address']] = (_r['lng'], _r['lat'])


# 동 보충: fill_dong.py 가 만든 dong_fill.csv (주소 글자·같은 건물·카카오 좌표로 구한 동)
DONG_FILL = {}
_df = os.path.join(OUT_DIR, 'dong_fill.csv')
if os.path.exists(_df):
    for _r in csv.DictReader(open(_df, encoding='utf-8')):
        DONG_FILL[_r['address']] = _r['dong']


# 카카오가 엉뚱한 곳(같은 동 중심에서 7km 넘게)으로 찍은 주소: 좌표를 버리고 같은 동 평균 위치로 대신한다
BAD_COORD = {'대전 중구 산성동5비21호', '대전 유성구 상대동대전도안택지개발사업지구내근생8-3'}


# enrich_kakao.py 가 만든 보충 결과 (있으면 합친다)
_extra = os.path.join(OUT_DIR, 'kakao_extra_coords.csv')
if os.path.exists(_extra):
    for _r in csv.DictReader(open(_extra, encoding='utf-8')):
        COORD.setdefault(_r['address'], (_r['lng'], _r['lat']))
# 가게별 수동 보정: source_key 앞 6자리 -> 카테고리·세부 그룹. 이름만 같은 다른 가게가 있어서 상호명 규칙으로는 고치지 않는다.
MANUAL = {}
_mp = os.path.join(OUT_DIR, 'manual_override.csv')
if os.path.exists(_mp):
    for _r in csv.DictReader(open(_mp, encoding='utf-8')):
        MANUAL[_r['source_key_prefix']] = _r
# 이름에 들어 있으면 분식으로 보는 브랜드 (카카오 확인 2026-12-15)
SNACK_BRAND = re.compile(r'배떡|떡반집|캠토|이삭토스트|본만쥬|^이삭(?!한의원|문구|아동|아시아)')   # '이삭 ○○점' 은 이삭토스트의 줄임 표기 (사용자 확정 2026-12-15)
KFOOD = {}
if os.path.exists(os.path.join(OUT_DIR, 'kakao_food.csv')):
    for _r in csv.DictReader(open(os.path.join(OUT_DIR, 'kakao_food.csv'), encoding='utf-8')):
        KFOOD[_r['source_key']] = _r['new_group']
KCAT, KNAME = {}, {}
for _fn, _dst, _k, _v in (('kakao_category.csv', KCAT, 'source_key', 'new_category'), ('kakao_names.csv', KNAME, 'source_key', 'new_name')):
    _p = os.path.join(OUT_DIR, _fn)
    if os.path.exists(_p):
        for _r in csv.DictReader(open(_p, encoding='utf-8')):
            _dst[_r[_k]] = _r[_v]


def location_of(addr):  # Postgres geography(point)가 읽는 EWKT. 좌표 없으면 빈 값(NULL)
    if clean_address(addr) in BAD_COORD:
        return ''
    c = COORD.get(clean_address(addr))
    return f'SRID=4326;POINT({c[0]} {c[1]})' if c else ''


# ---------------------------------------------------------------- 분류
stat = collections.Counter()
cat_cnt = collections.Counter()
gu_cnt = collections.Counter()
out = []
good_hit = set()
seen = collections.Counter()
for x in rows:
    name = x['가맹점명'].strip()
    addr = re.sub(r'\s+', ' ', x['주소']).strip()
    industry = x['업종명'].strip()
    gu = gu_of(addr)
    if not addr.startswith('대전') or gu not in ('동구', '중구', '서구', '유성구', '대덕구'):
        stat['제외:대전 외'] += 1
        continue
    if name == '열개의손가락' and addr.startswith('대전 유성구 북유성대로18'):   # 동을 알 수 없어 사용자가 삭제 지시 (2026-12-11)
        stat['제외:수기 삭제'] += 1
        continue
    cat, why = classify(name, industry)
    if cat is None:
        stat[why] += 1
        continue
    is_good = False
    k = road_key(addr)
    if k:
        for gi in good_idx.get(k, []):
            if same_name(name, good[gi]['name']):
                is_good = True
                good_hit.add(gi)
    base = hashlib.md5(f'{nname(name)}|{ns(addr)}'.encode()).hexdigest()[:16]
    seen[base] += 1
    if seen[base] > 1:                       # 이름+주소가 같으면 같은 가게(단말기 여러 대 등록): 첫 줄만 남긴다
        stat['제외:이름+주소 중복'] += 1
        continue
    key = base
    if cat == 'etc' and key in KCAT:                 # 업종이 '기타'인데 카카오 분류로 알 수 있는 곳
        cat = KCAT[key]
        why = '기타→카카오 분류'
    if key in KNAME:                                 # 한 글자 상호를 카카오 상호로 보충 (키는 원래 이름 기준이라 그대로)
        name = KNAME[key]
    out.append({'source': 'public_data', 'source_key': key, 'name': name, 'industry_raw': industry,
                'category_key': cat, 'address': addr, 'gu': gu, 'dong': dong_of(addr, gu) or DONG_FILL.get(addr, ''),
                'sub_type': sub_of(cat, name, industry), 'rec_group': '', 'is_franchise': 'true' if franchise_of(name) else 'false',
                'is_good_price': 'true' if is_good else 'false', 'location': location_of(addr)})
    stat[why] += 1
    cat_cnt[cat] += 1
    gu_cnt[gu] += 1

_manual_hit = set()
for o in out:
    o['rec_group'] = rec_group_of(o['category_key'], o['name'], o['industry_raw'], o['sub_type'])
    if o['category_key'] == 'restaurant':
        # 사용자 확정 2026-12-15: 샤브샤브는 한식, 만두 가게는 분식(만두전골·칼국수·국밥 등 식사류는 그대로), 쌀국수는 별도 그룹
        if re.search('샤[브부]', o['name']) and o['rec_group'] in ('japanese', 'noodle', 'restaurant_other'):
            o['rec_group'] = 'korean'
    if o['rec_group'] == 'restaurant_other' and o['source_key'] in KFOOD:     # 카카오 분류로 알 수 있는 음식점
        o['rec_group'] = KFOOD[o['source_key']]
    if o['category_key'] == 'restaurant' and '만두' in o['name'] and not re.search(r'전골|칼국|국밥|샤브|탕|국수|냉면|족발|고기|갈비|삼겹|막창|곱창', o['name']) and o['rec_group'] not in ('pub', 'chinese'):
        o['category_key'], o['sub_type'], o['rec_group'] = 'snack', '분식', 'snack'
    if o['category_key'] == 'restaurant' and re.search('샤[브부]', o['name']):
        o['rec_group'] = 'korean'
    if o['category_key'] in ('restaurant', 'cafe', 'snack') and SNACK_BRAND.search(o['name']):
        o['category_key'], o['sub_type'], o['rec_group'] = 'snack', '분식', 'snack'
    _m = MANUAL.get(o['source_key'][:6])
    if _m:
        o['category_key'], o['rec_group'], o['sub_type'] = _m['category_key'], _m['rec_group'], _m['sub_type']
        if _m.get('new_name'):
            o['name'] = _m['new_name']
        _manual_hit.add(_m['source_key_prefix'])

if set(MANUAL) - _manual_hit:
    raise SystemExit(f'수동 보정 대상을 못 찾음: {sorted(set(MANUAL) - _manual_hit)}')

# 같은 건물(구+도로명+번호)에 이름이 같은 가게는 층·호수 표기만 다른 같은 가게로 보고 1건만 남긴다 (사용자 확정 2026-12-11)
_groups = collections.defaultdict(list)
for i, o in enumerate(out):
    k = road_key(o['address'])
    if k:
        _groups[(k, nname(o['name']))].append(i)
_drop = set()
for idxs in _groups.values():
    if len(idxs) > 1:
        keep = next((i for i in idxs if out[i]['is_good_price'] == 'true'), idxs[0])
        _drop.update(i for i in idxs if i != keep)
if _drop:
    out = [o for i, o in enumerate(out) if i not in _drop]
cat_cnt = collections.Counter(o['category_key'] for o in out)
gu_cnt = collections.Counter(o['gu'] for o in out)
stat['제외:같은 건물·같은 이름(호수만 다름)'] = len(_drop)

# 같은 주소(층 포함)·같은 업종에서 이름이 거의 같은 가게(샤인헤어 / 샤인프로헤어 / 샤인헤어조이)도 한 가게로 본다 (사용자 확인 2026-12-11).
# 한쪽이 다른 쪽에 포함되거나 글자 유사도 0.7 이상이고, 이름 속 숫자가 같을 때만 (중도매인304번 / 중도매인176번 같은 서로 다른 점포는 합치지 않는다).
_ALIAS = (('gs25', '지에스25'), ('cj', '씨제이'), ('cu', '씨유'), ('bhc', '비에이치씨'), ('kfc', '케이에프씨'))


def _shop_key(n):
    n = nname(n)
    for a, b in _ALIAS:
        n = n.replace(a, b)
    return n


SAME_SHOP_MANUAL = [{'샤인헤어', '샤인프로헤어', '샤인헤어조이'}]   # 사용자가 같은 업체라고 확인한 이름 묶음 (같은 주소·업종일 때만 적용됨)


def _same_shop(a, b):
    if any(nname(a) in g and nname(b) in g for g in SAME_SHOP_MANUAL):
        return True
    a, b = _shop_key(a), _shop_key(b)
    if ('남성' in a) != ('남성' in b) or ('여성' in a) != ('여성' in b):      # 같은 이름의 남성·여성 매장은 다른 가게
        return False
    if not a or not b or re.findall(r'\d+', a) != re.findall(r'\d+', b):
        return False
    if a == b:
        return True
    short, long_ = (a, b) if len(a) <= len(b) else (b, a)
    if len(short) >= 2 and short in long_ and len(short) / len(long_) >= 0.6:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.85


_bld = collections.defaultdict(list)
for i, o in enumerate(out):
    _bld[(re.sub(r'\s+', '', re.sub(r'\(.*?\)', '', o['address'])), o['industry_raw'])].append(i)
_drop2 = set()
_merge_log = []   # (남긴 이름, 합친 이름, 주소) -> merge_report.csv 로 저장해 사람이 확인할 수 있게 한다
for idxs in _bld.values():
    if len(idxs) < 2:
        continue
    for pos, i in enumerate(idxs):
        if i in _drop2:
            continue
        for j in idxs[pos + 1:]:
            if j not in _drop2 and _same_shop(out[i]['name'], out[j]['name']):
                if out[j]['is_good_price'] == 'true':
                    out[i]['is_good_price'] = 'true'
                _drop2.add(j)
                _merge_log.append((out[i]['name'], out[j]['name'], out[i]['address']))
with open(os.path.join(OUT_DIR, 'merge_report.csv'), 'w', encoding='utf-8', newline='') as _fh:
    _w = csv.writer(_fh); _w.writerow(['남긴 이름', '합친 이름', '주소']); _w.writerows(_merge_log)
if _drop2:
    out = [o for i, o in enumerate(out) if i not in _drop2]
cat_cnt = collections.Counter(o['category_key'] for o in out)
gu_cnt = collections.Counter(o['gu'] for o in out)
stat['제외:같은 주소·같은 업종·이름 거의 같음'] = len(_drop2)

# 지점명이 붙은 체인(프랜차이즈) 보충
_brands = find_chain_brands([(o['name'], o['address']) for o in out])
_by_first = collections.defaultdict(list)
for _b in _brands:
    _by_first[_b[:2]].append(_b)
chain_added = 0
for o in out:
    if o['is_franchise'] == 'false':
        k = brand_key(o['name'])
        cand = set(_by_first.get(k[:2], []))
        if is_chain(o['name'], cand):
            o['is_franchise'] = 'true'
            chain_added += 1

# 방법 3: 좌표를 못 찾은 가맹점은 '같은 구·동 가맹점들의 좌표 평균'으로 대신하고, 대략 위치(is_location_approx)로 표시한다.
_pt = re.compile(r'POINT\(([\d.]+) ([\d.]+)\)')
_acc = collections.defaultdict(lambda: [0.0, 0.0, 0])
for o in out:
    m = _pt.search(o['location'])
    if m and o['dong']:
        a = _acc[(o['gu'], o['dong'])]
        a[0] += float(m.group(1)); a[1] += float(m.group(2)); a[2] += 1
approx = 0
for o in out:
    o['is_location_approx'] = 'false'
    if not o['location'] and o['dong'] and _acc.get((o['gu'], o['dong']), [0, 0, 0])[2] >= 3:
        a = _acc[(o['gu'], o['dong'])]
        o['location'] = f'SRID=4326;POINT({a[0] / a[2]:.9f} {a[1] / a[2]:.9f})'
        o['is_location_approx'] = 'true'
        approx += 1

# 저장소에 올리는 시드(merchants_seed.csv)에는 카카오에서 받은 좌표를 넣지 않는다(약관 확인 전까지).
# 좌표가 들어간 시드는 내 PC 전용 파일(merchants_seed.local.csv, git 제외)로만 만든다.
def write_seed(path, rows_, with_coords):
    with open(path, 'w', encoding='utf-8', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys()))
        w.writeheader()
        for o in rows_:
            if not with_coords:
                o = {**o, 'location': '', 'is_location_approx': 'false'}
            w.writerow(o)


write_seed(os.path.join(OUT_DIR, 'merchants_seed.csv'), out, with_coords=False)
write_seed(os.path.join(OUT_DIR, 'merchants_seed.local.csv'), out, with_coords=True)

# ---------------------------------------------------------------- 리포트
unmatched = [g for i, g in enumerate(good) if i not in good_hit]
L = []
L.append(f'입력 가맹점 {len(rows):,}건 -> 적재 {len(out):,}건')
L.append('\n[처리 내역]')
L += [f'  {v:6,d}  {k}' for k, v in stat.most_common()]
L.append('\n[카테고리별] (전체 = 아래 합계)')
L += [f'  {cat_cnt[k]:6,d}  {v} ({k})' for k, v in CATS.items()]
L.append('\n[구별]')
L += [f'  {v:6,d}  {k}' for k, v in gu_cnt.most_common()]
gp = sum(1 for o in out if o['is_good_price'] == 'true')
no_dong = sum(1 for o in out if not o['dong'])
fr = collections.Counter(o['category_key'] for o in out if o['is_franchise'] == 'true')
sub_filled = collections.Counter(o['category_key'] for o in out if o['sub_type'])
with_loc = sum(1 for o in out if o['location'])
L.append(f'\n[좌표] 정확한 좌표 {with_loc - approx:,}건 / 대략 위치(같은 동 평균) {approx:,}건 / 좌표 없음 {len(out) - with_loc:,}건 (캐시 주소 {len(COORD):,}개)')
L.append(f'\n[동] 추출 성공 {len(out) - no_dong:,}건 / 실패 {no_dong:,}건, 동 종류 {len({(o["gu"], o["dong"]) for o in out if o["dong"]})}개')
L.append(f'\n[프랜차이즈] 총 {sum(fr.values()):,}건 (이 중 지점명 체인 규칙으로 보충 {chain_added:,}건, 체인 브랜드 {len(_brands):,}개)')
L += [f'  {v:5,d}  {CATS[k]}' for k, v in fr.most_common()]
L.append('\n[세부 종류] 카테고리별 세부 종류가 채워진 건수 / 전체')
L += [f'  {sub_filled[k]:6,d} / {cat_cnt[k]:6,d}  {v}' for k, v in CATS.items()]
L.append('\n[세부 종류 분포 - 음식·카페]')
for k in ('restaurant', 'cafe', 'snack'):
    c2 = collections.Counter(o['sub_type'] or '(미분류)' for o in out if o['category_key'] == k)
    L.append(f'  {CATS[k]}: ' + ', '.join(f'{a} {b:,}' for a, b in c2.most_common()))
L.append('\n[추천 세부 그룹 rec_group] 그룹별 건수 (카테고리별)')
_rg = collections.Counter((o['category_key'], o['rec_group']) for o in out)
for k, v in CATS.items():
    L.append(f'  {v}: ' + ', '.join(f'{dict((g[0], g[1]) for g in GROUPS)[g]} {n:,}' for (c, g), n in _rg.most_common() if c == k))
L.append(f'\n[착한가격업소] 대전 목록 {len(good)}곳 / 가맹점과 매칭된 업소 {len(good_hit)}곳 / 착한가격 표시된 가맹점 {gp}건')
L.append(f'  매칭 실패 {len(unmatched)}곳 (가맹점이 아니거나 이름·주소 표기가 달라서 안 맞은 업소)')
byg = collections.Counter(o['gu'] for o in out if o['is_good_price'] == 'true')
L.append('  구별 착한가격 표시: ' + ', '.join(f'{k} {v}' for k, v in byg.most_common()))
L.append('\n[매칭 실패 업소 목록]')
L += [f"  {g['gu']} | {g['name']} | {g['addr']}" for g in unmatched]
open(os.path.join(OUT_DIR, 'build_report.txt'), 'w', encoding='utf-8').write('\n'.join(L))
print('\n'.join(L[:L.index('\n[매칭 실패 업소 목록]')]))

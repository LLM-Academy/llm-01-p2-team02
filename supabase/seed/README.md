# 가맹점 시드 데이터

| 파일 | 내용 | 저장소 |
|---|---|---|
| `merchants_seed.csv` | 가맹점 86,887건: 카테고리(19개)·구·동·세부 종류·프랜차이즈·착한가격업소. **좌표 없음** | 올라감 |
| `build_report.txt` | 분류 결과 건수 리포트 | 올라감 |
| `geocode_cache.csv`, `keyword_matches.csv` | 카카오 주소→좌표 변환 결과 | **올리지 않음** (각자 생성) |
| `merchants_seed.local.csv` | 좌표가 합쳐진 시드(DB 임포트용) | **올리지 않음** (각자 생성) |

## 좌표가 필요할 때 (거리 표시·거리순 추천)

카카오 로컬 API 약관상 좌표 데이터를 공개 저장소에 두지 않습니다. 각자 아래 순서로 만듭니다.

1. 카카오 디벨로퍼스에서 앱을 만들고 **카카오맵 사용 설정을 ON**, REST API 키를 발급합니다.
2. 프로젝트 루트 `.env.local` 에 `KAKAO_REST_API_KEY=발급받은키` 를 추가합니다(`.env.example` 참고).
3. `python -I scripts/geocode_merchants.py` 로 주소를 좌표로 바꿉니다(무료 한도 안에서 하루 안에 끝남).
   - 못 찾은 주소: `python -I scripts/geocode_merchants.py --retry-failed`, 그다음 `--retry-keyword`
4. `python -I scripts/build_merchants.py` 를 실행하면 좌표가 합쳐진 `merchants_seed.local.csv` 가 만들어집니다.
5. DB(Supabase)에는 좌표 없는 `merchants_seed.csv` 또는 좌표 있는 `merchants_seed.local.csv` 중 필요한 것을 임포트합니다.

## 출처

- 대전광역시_온통대전 가맹점 정보 (2026-11-06), 공공데이터포털
- 행정안전부_착한가격업소 현황 (2026-09-30), 공공데이터포털

# 챙겼슈? (llm-01-p2-team02)

대전 지역화폐 '온통대전' 소비 관리·가맹점 추천 서비스. Next.js(모바일 웹앱) + Supabase.

## 실행

```bash
npm install
cp .env.example .env.local   # Supabase 값을 채운다
npm run dev                  # http://localhost:3000
```

## 폴더

| 폴더 | 내용 |
|---|---|
| `src/app/` | 화면(라우트). 하단 탭 5개 + 보조 화면 |
| `supabase/migrations/` | DB 스키마·추천 함수 (SQL Editor 에서 실행) |
| `supabase/seed/` | 가맹점 시드 CSV (`README.md` 참고) |
| `scripts/` | 가맹점 분류·동 보충·좌표 변환·업로드 스크립트(Python) |

# AI 비서 골든셋

정답을 미리 정해 둔 시험 문제 묶음이에요. 챗봇의 지침, 도구, 모델을 바꿀 때마다 같은 문제를 다시 풀려서 나빠진 곳이 없는지 확인해요.

| 파일 | 내용 |
| --- | --- |
| `golden.json` | 문제 35개: 질문, 사용자 유형, 기대 답, 자동 채점 기준 |
| `run.ts` | 문제를 실제 서버와 같은 코드(`supabase/functions/assistant/answer.ts`)로 풀고 채점 |
| `results/` | 채점 결과 요약(`.md`). 답 글 전체(`.json`)는 `--out` 폴더에만 저장하고 올리지 않아요 |

## 규칙
1. **날짜를 고정해요.** "이번 달"은 날마다 바뀌니까 끝난 달(9~11월)로 물어요. G-07 "지금"은 2026-12-31까지만 맞아요.
2. **같은 질문을 3번씩 풀어요.** AI는 돌릴 때마다 답이 조금씩 달라서 3번 모두 맞아야 통과예요.
3. **채점을 나눠요.** 숫자는 정확히 같아야 하고, 추천은 나오면 안 되는 가게가 있는지 봐요. `human: true` 문항은 자동 채점 뒤에 답 글을 사람이 읽고 최종 판정해요.
4. **통과 기준:** 계산·규칙·소비 분석은 100%, 나머지는 90% 이상 (팀이 정한 값, `golden.json`의 `pass_rate`).
5. **고친 버그는 문제로 남겨요.** 실제 사용에서 틀린 답이 나오면 문제를 하나씩 추가해요.

## 채점 기준 (`checks`)
| 칸 | 뜻 |
| --- | --- |
| `all` / `any` / `none` | 꼭 들어갈 말 / 이 중 하나는 들어갈 말 / 들어가면 안 되는 말 (띄어쓰기·쉼표는 빼고 비교, 2,600원 = 2600원) |
| `regex_all` / `regex_none` | 꼭 맞아야 하는 / 맞으면 안 되는 글 형식 |
| `tools_all` / `tools_any` / `max_tools` | 꼭 불러야 할 도구 / 이 중 하나 / 도구를 부를 수 있는 최대 횟수 |
| `min_cards` / `cards_none` / `cards_all` / `cards_category` / `first_card_sub_type` | 답에 나온 가게 카드: 최소 개수 / 나오면 안 되는 이름 / 모두 맞아야 하는 이름(`unless_text`가 답에 있으면 예외) / 업종 / 첫 가게의 세부 종류 |
| `max_lines` | 답의 최대 줄 수 |

## 실행
저장소 맨 위에서:

```bash
# 필요한 값: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, KAKAO_REST_API_KEY
npx -y deno run --no-lock --config supabase/functions/assistant/deno.json -A \
  evals/assistant/run.ts --model claude-haiku-5-5 --effort medium --repeat 3
```

- 선택: `--only G-01,G-14` (일부 문항만), `--concurrency 4`, `--out 폴더`
- 시험용 익명 사용자를 하나 만들고 끝나면 지워요. 대화는 DB에 저장하지 않아요.
- 서버의 하루 질문 수 제한과 대화 저장 단계는 거치지 않아요. 답을 만드는 부분만 시험해요.
- 비용(추정, 33문항 × 3번): Opus 5.5 약 3.2달러, Haiku 5.5 약 0.1달러예요.
- 여러 설정을 한꺼번에 돌리면 컴퓨터 메모리가 모자랄 수 있어요. 하나씩 돌리세요.
- 장소 추천 문항(G-23~25)은 카카오 장소 검색을 써요. 카카오 하루 사용 한도를 넘으면 모델과 상관없이 틀려요.

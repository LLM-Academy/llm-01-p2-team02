#!/usr/bin/env node
// skills/chaenggyeosyu/*.md 를 AI 비서 Edge Function 이 읽는 TS 파일로 묶는다.
// 스킬 원본은 skills/ 폴더 하나이고, supabase/functions/assistant/skill_text.ts 는 이 스크립트가 만든다(직접 고치지 않는다).
//
//   node scripts/build-assistant-skill.mjs          # skill_text.ts 다시 만들기
//   node scripts/build-assistant-skill.mjs --check  # 스킬과 skill_text.ts 가 어긋났으면 실패(배포 전 확인용)

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skillDir = join(root, "skills", "chaenggyeosyu");
const outFile = join(root, "supabase", "functions", "assistant", "skill_text.ts");

// 순서가 바뀌면 프롬프트 캐시가 깨지므로 고정한다.
const FILES = ["SKILL.md", "benefit-rules.md", "ontong-guide.md", "categories.md", "answer-format.md"];

const stripFrontmatter = (s) => s.replace(/^---\n[\s\S]*?\n---\n+/, "");

const parts = FILES.map((name) => {
  const text = stripFrontmatter(readFileSync(join(skillDir, name), "utf8")).trim();
  return name === "SKILL.md" ? text : `<참고 파일 이름="${name}">\n${text}\n</참고 파일>`;
});
const skillText = parts.join("\n\n") + "\n";

const output =
  "// 자동 생성 파일: scripts/build-assistant-skill.mjs 가 skills/chaenggyeosyu/*.md 로 만든다. 직접 고치지 말 것.\n" +
  `export const SKILL_TEXT = ${JSON.stringify(skillText)};\n`;

if (process.argv.includes("--check")) {
  const current = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
  if (current !== output) {
    console.error("skill_text.ts 가 skills/chaenggyeosyu 와 다릅니다. node scripts/build-assistant-skill.mjs 를 실행하세요.");
    process.exit(1);
  }
  console.log("skill_text.ts 가 최신입니다.");
} else {
  writeFileSync(outFile, output);
  console.log(`만듦: ${outFile} (${skillText.length}자)`);
}

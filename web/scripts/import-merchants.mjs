#!/usr/bin/env node
/**
 * 공공데이터포털 '대전광역시_온통대전 가맹점 정보' CSV → src/data/merchants.generated.json
 *
 * 사용: node scripts/import-merchants.mjs <다운받은.csv>
 *
 * 원본 CSV의 열 이름은 데이터셋 버전마다 다를 수 있으니, 아래 COLUMNS를 실제 헤더에 맞게 고친다.
 * 좌표 열이 없으면 주소 → 좌표 변환(카카오 로컬 API 등)이 별도로 필요하다.
 * 업종 → 카테고리(음식·카페·문화·쇼핑·생활) 매핑은 CATEGORY_RULES에서 관리한다.
 */
import fs from "node:fs";
import path from "node:path";

const COLUMNS = { name: "가맹점명", industry: "업종", address: "소재지", lat: "위도", lng: "경도", type: "가맹점유형" };

const CATEGORY_RULES = [
  ["카페", /커피|카페|제과|베이커리|디저트/],
  ["음식", /한식|중식|일식|양식|분식|음식|식당|치킨|피자|주점/],
  ["문화", /서적|서점|공연|영화|전시|문화|체육|레저|학원/],
  ["쇼핑", /의류|잡화|마트|슈퍼|편의점|시장|화장품|가전|가구/],
  ["생활", /.*/],
];

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const file = process.argv[2];
if (!file) {
  console.error("사용: node scripts/import-merchants.mjs <csv 파일>");
  process.exit(1);
}
const [header, ...rows] = parseCsv(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const idx = Object.fromEntries(Object.entries(COLUMNS).map(([k, col]) => [k, header.indexOf(col)]));
const missing = Object.entries(idx).filter(([, i]) => i < 0).map(([k]) => COLUMNS[k]);
if (missing.length) console.warn("CSV에 없는 열:", missing.join(", "), "→ COLUMNS를 고쳐 주세요. 헤더:", header.join(", "));

const merchants = rows
  .filter((r) => r[idx.name])
  .map((r, i) => {
    const industry = r[idx.industry] ?? "";
    const address = r[idx.address] ?? "";
    return {
      id: `od-${i}`,
      name: r[idx.name],
      category: CATEGORY_RULES.find(([, re]) => re.test(industry))[0],
      industry,
      dong: (address.match(/(\S+동)\b/) ?? [, ""])[1],
      address,
      lat: Number(r[idx.lat]) || null,
      lng: Number(r[idx.lng]) || null,
      isOntong: true,
      type: r[idx.type] || "일반",
    };
  });

const out = path.join(path.dirname(new URL(import.meta.url).pathname), "../src/data/merchants.generated.json");
fs.writeFileSync(out, JSON.stringify(merchants));
console.log(`${merchants.length}개 가맹점 → ${out}`);

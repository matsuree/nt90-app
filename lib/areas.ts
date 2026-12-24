// ランキング・マップで使う6エリア（docs/spec.md 6.6）。
// 投票区（第1〜第46投票区）をまとめたもの。投票区の番号が変わったら、ここを直す。
// scripts/build-area-geojson.mjs からも読み込むため、"@/..." での import や型以外の TypeScript 専用構文を使わない。

export type Area = {
  id: number; // 1〜6。地図データ（lib/geo/areas.json）の area と対応する
  name: string;
  precinctNumbers: number[];
};

export const AREAS: Area[] = [
  { id: 1, name: "南部・南流山エリア", precinctNumbers: [5, 6, 7, 36, 37, 42, 43] },
  { id: 2, name: "流山・平和台エリア", precinctNumbers: [1, 2, 3, 4, 35, 38] },
  { id: 3, name: "おおたかの森エリア", precinctNumbers: [18, 19, 41, 44, 45, 46] },
  { id: 4, name: "中部・八木・長崎エリア", precinctNumbers: [14, 15, 16, 17, 20, 21] },
  { id: 5, name: "東部・向小金・松ケ丘エリア", precinctNumbers: [8, 9, 10, 11, 12, 13] },
  {
    id: 6,
    name: "北部・初石・江戸川台・新川エリア",
    precinctNumbers: [22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 39, 40],
  },
];

/** 投票区番号からエリアを返す。どのエリアにも入っていなければ null */
export function areaOfPrecinct(number: number | null): Area | null {
  if (number == null) return null;
  return AREAS.find((a) => a.precinctNumbers.includes(number)) ?? null;
}

/** 「第5・6・7投票区」のような表記 */
export function formatPrecinctNumbers(numbers: number[]) {
  return `第${[...numbers].sort((a, b) => a - b).join("・")}投票区`;
}

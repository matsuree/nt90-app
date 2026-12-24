// 6エリアの範囲の地図データ（lib/geo/areas.json）を作るスクリプト（docs/spec.md 9.4）。
// 出力：GeoJSON。各エリアの properties は { area: エリア番号, label: [緯度, 経度]（番号を出す位置） }
//
// 実行方法
//   1. e-Stat から、令和2年国勢調査の小地域（町丁・字等）境界データ（流山市、世界測地系緯度経度、Shapefile）をダウンロードして展開する
//      https://www.e-stat.go.jp/gis/statmap-search/data?dlserveyId=A002005212020&code=12220&coordSys=1&format=shape&downloadType=5&datum=2011
//   2. node --experimental-strip-types scripts/build-area-geojson.mjs <展開先>/r2ka12220.shp
//      （変換には mapshaper を npx で使う。インストールは不要）
//
// 作り方
//   - 投票区の区域（どの町丁がどの投票区か）は公開されていないため、町丁ごとに「いちばん近い投票所」のエリアに割り当てる。
//   - 町名とエリア名が合わないものは TOWN_OVERRIDES で直す。
//   - 町丁をエリアごとにつなぎ合わせ、線を簡略化して書き出す。境界はおおよそ（docs/spec.md 2.2）。

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { AREAS } = await import(new URL("../lib/areas.ts", import.meta.url).href);

// 町丁コード（KEY_CODE）→ エリア。いちばん近い投票所では、町名と違うエリアになってしまうもの
const TOWN_OVERRIDES = {
  "12220007004": 2, // 平和台四丁目（近いのは第42投票区＝南部）
  "12220012005": 1, // 南流山五丁目（近いのは第4投票区＝流山・平和台）
  "12220062006": 5, // 松ケ丘六丁目（近いのは第17投票区＝中部）
};

const shp = process.argv[2];
if (!shp) {
  console.error("使い方: node --experimental-strip-types scripts/build-area-geojson.mjs <r2ka12220.shp>");
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "nt90-areas-"));
const mapshaper = (...args) =>
  execFileSync("npx", ["-y", "mapshaper@0.6", ...args], { stdio: "inherit", shell: true });

// 町丁の範囲と、範囲の内側の代表点（同じ順番で出る）
mapshaper(shp, "encoding=shift_jis", "-filter-fields", "KEY_CODE,S_NAME", "-o", join(work, "towns.json"), "format=geojson");
mapshaper(shp, "encoding=shift_jis", "-points", "inner", "-filter-fields", "KEY_CODE,S_NAME", "-o", join(work, "points.json"), "format=geojson");
const towns = JSON.parse(readFileSync(join(work, "towns.json"), "utf8"));
const points = JSON.parse(readFileSync(join(work, "points.json"), "utf8"));

// 投票所の位置（supabase/seed/precinct_locations.sql）
const seed = readFileSync(join(root, "supabase/seed/precinct_locations.sql"), "utf8");
const places = [...seed.matchAll(/\((\d+), ([\d.]+), ([\d.]+)\)/g)].map((m) => ({
  number: Number(m[1]),
  lng: Number(m[3]),
  lat: Number(m[2]),
}));
const areaOf = (number) => AREAS.find((a) => a.precinctNumbers.includes(number))?.id;

const cos = Math.cos((35.86 * Math.PI) / 180); // 経度1度の長さを緯度に合わせる
towns.features.forEach((town, i) => {
  const [lng, lat] = points.features[i].geometry.coordinates;
  const nearest = places.reduce((best, p) => {
    const d = ((p.lng - lng) * cos) ** 2 + (p.lat - lat) ** 2;
    return d < best.d ? { p, d } : best;
  }, { p: null, d: Infinity }).p;
  const area = TOWN_OVERRIDES[town.properties.KEY_CODE] ?? areaOf(nearest.number);
  if (!area) throw new Error(`第${nearest.number}投票区がどのエリアにも入っていない`);
  console.log(`${town.properties.S_NAME}\t第${nearest.number}投票区\tエリア${area}`);
  town.properties = { area };
});
writeFileSync(join(work, "assigned.json"), JSON.stringify(towns));

mapshaper(
  join(work, "assigned.json"), "snap",
  "-clean",
  "-dissolve", "area",
  "-simplify", "percentage=15%", "keep-shapes",
  "-clean",
  "-sort", "area",
  "-o", join(work, "areas.json"), "format=geojson", "precision=0.00001",
);

// 地図に番号を出す位置（範囲の内側。いくつかに分かれたエリアは、いちばん大きい部分）
mapshaper(join(work, "areas.json"), "-points", "inner", "-o", join(work, "labels.json"), "format=geojson");
const areas = JSON.parse(readFileSync(join(work, "areas.json"), "utf8"));
const labels = JSON.parse(readFileSync(join(work, "labels.json"), "utf8"));
areas.features.forEach((f, i) => {
  const [lng, lat] = labels.features[i].geometry.coordinates;
  f.properties.label = [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
});
writeFileSync(join(root, "lib/geo/areas.json"), JSON.stringify(areas) + "\n");

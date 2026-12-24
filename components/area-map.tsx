"use client";

import "leaflet/dist/leaflet.css";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { formatPrecinctNumbers } from "@/lib/areas";
import { formatCount } from "@/lib/election-status";
import areasGeoJson from "@/lib/geo/areas.json";
import { formatRate, type RankedArea } from "@/lib/ranking";

// 地理院タイル（淡色地図）。出典表示が必要（docs/spec.md 9.4・12章）
const TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">地理院タイル</a>｜境界：e-Stat（国勢調査）を加工';

// エリアの範囲（scripts/build-area-geojson.mjs で作る）
type AreaProps = { area: number; label: [number, number] };
const AREA_SHAPES = areasGeoJson as FeatureCollection<Geometry, AreaProps>;

// 色の段階数。globals.css の --chart-1（濃い）〜 --chart-5（薄い）を使う
const COLOR_STEPS = 5;

function themeColors() {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string) => style.getPropertyValue(name).trim();
  return {
    // 段階 0（低い）〜 4（高い）
    steps: [v("--chart-5"), v("--chart-4"), v("--chart-3"), v("--chart-2"), v("--chart-1")],
    none: v("--muted-foreground"),
    // 境界線。いちばん薄い段階の色は背景の地図とほぼ同じなので、線で範囲が分かるようにする
    border: v("--foreground"),
    mine: v("--celebrate"),
  };
}

// 最大値に対する割合で5段階に分ける（宣言率などは値が小さいため、絶対値ではなく相対で塗る）
function colorStep(rate: number | null, maxRate: number) {
  if (rate == null) return null;
  if (maxRate <= 0) return 0;
  return Math.min(COLOR_STEPS - 1, Math.floor((rate / maxRate) * COLOR_STEPS));
}

// 吹き出しの中身。文字は textContent で入れる
function popupContent(item: RankedArea, mine: boolean, pending: boolean) {
  const root = document.createElement("div");
  const line = (text: string, className: string) => {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    root.appendChild(el);
  };
  line(`${item.stats.area.id}. ${item.stats.area.name}${mine ? "（あなたのエリア）" : ""}`, "block text-sm font-bold");
  line(formatPrecinctNumbers(item.stats.area.precinctNumbers), "block text-xs");
  if (!pending) {
    const rank = item.rank != null ? `${item.rank}位　` : "";
    const count = item.count != null ? `（${formatCount(item.count)}人）` : "";
    line(`${rank}${formatRate(item.rate)}${count}`, "mt-1 block text-sm");
  }
  return root;
}

// 地図上に出すエリア番号
function labelIcon(id: number) {
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    html: `<span class="flex size-[26px] items-center justify-center rounded-full border-2 border-white bg-foreground/75 text-sm font-bold text-white">${id}</span>`,
  });
}

// react-leaflet は使わず、Leaflet を直接扱う。
// Next.js（cacheComponents）は画面を離れても DOM を残したまま Effect だけを片付け、戻ると Effect を再実行する。
// そのため、Effect の中で地図を作り、片付けで必ず map.remove() する。
export default function AreaMap({
  items,
  myAreaId,
  pending,
}: {
  items: RankedArea[];
  myAreaId: number | null;
  pending: boolean; // 集計前なら色分けしない
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shapesRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, { scrollWheelZoom: false });
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(map);
    shapesRef.current = L.layerGroup().addTo(map);
    // 最初の表示範囲は市全体
    map.fitBounds(L.geoJSON(AREA_SHAPES).getBounds(), { padding: [8, 8] });
    return () => {
      map.remove();
      shapesRef.current = null;
    };
  }, []);

  // 塗り直す（タブの切り替えや、画面に戻ったときの地図の作り直しのあと）
  useEffect(() => {
    const layer = shapesRef.current;
    if (!layer) return;
    const colors = themeColors();
    const maxRate = Math.max(0, ...items.map((i) => i.rate ?? 0));
    const byId = new Map(items.map((i) => [i.stats.area.id, i]));

    layer.clearLayers();
    const labels: L.Marker[] = [];
    let mineShape: L.GeoJSON | null = null;
    for (const feature of AREA_SHAPES.features) {
      const item = byId.get(feature.properties.area);
      if (!item) continue; // この選挙回に投票区がないエリア
      const step = pending ? 0 : colorStep(item.rate, maxRate);
      const mine = item.stats.area.id === myAreaId;
      const shape = L.geoJSON(feature as Feature<Geometry, AreaProps>, {
        style: {
          color: mine ? colors.mine : colors.border,
          weight: mine ? 4 : 1.5,
          opacity: mine ? 1 : 0.7,
          fillColor: step == null ? colors.none : colors.steps[step],
          fillOpacity: 0.65,
        },
      })
        .bindPopup(() => popupContent(item, mine, pending))
        .addTo(layer);
      if (mine) mineShape = shape;
      labels.push(L.marker(feature.properties.label, { icon: labelIcon(item.stats.area.id), interactive: false }));
    }
    // 自分のエリアの太い枠が隣のエリアに隠れないよう、前面に出す
    (mineShape as L.GeoJSON | null)?.bringToFront();
    for (const label of labels) label.addTo(layer);
  }, [items, myAreaId, pending]);

  return <div ref={containerRef} className="h-full w-full" />;
}

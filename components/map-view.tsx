"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ErrorScreen, LoadingScreen, NoElectionScreen } from "@/components/status-screens";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { aggregateAreas, formatRate, rankAreas, type RankingKind } from "@/lib/ranking";
import type { RankingResponse } from "@/lib/types";
import { RANKING_TABS, rankingContext, useRankingData } from "@/lib/use-ranking";
import { cn } from "@/lib/utils";

// Leaflet はブラウザでしか動かないため、サーバー側では読み込まない
const AreaMap = dynamic(() => import("@/components/area-map"), {
  ssr: false,
  loading: () => <LoadingScreen />,
});

type Loaded = Extract<RankingResponse, { precincts: unknown }>;

// 凡例の色。globals.css の --chart-5（低い）〜 --chart-1（高い）
const LEGEND = ["bg-chart-5", "bg-chart-4", "bg-chart-3", "bg-chart-2", "bg-chart-1"];

// マップ（docs/ui.md S7、docs/spec.md 9.4）。6エリアの範囲を割合で塗り分ける
export function MapView() {
  const { loaded, loadError, myAreaId } = useRankingData();
  const [kind, setKind] = useState<RankingKind | null>(null);

  if (loadError) return <ErrorScreen message={loadError} />;
  if (!loaded) return <LoadingScreen />;
  if (!loaded.data.election) return <NoElectionScreen />;

  const { election, precincts } = loaded.data as Loaded;
  const { defaultTab, pendingNote, periodNote } = rankingContext(election, precincts, loaded.now);
  const current = kind ?? defaultTab;
  const items = rankAreas(aggregateAreas(precincts), current);
  const pending = pendingNote[current];
  // 一覧はエリア番号順（地図上の番号と対応させる）
  const byId = [...items].sort((a, b) => a.stats.area.id - b.stats.area.id);

  return (
    <div className="flex flex-1 flex-col gap-3 px-4 pt-4 pb-4">
      <header>
        <h1 className="text-xl font-bold">エリアマップ</h1>
        <p className="text-sm text-muted-foreground">{election.name}</p>
      </header>

      <Tabs value={current} onValueChange={(v) => setKind(v as RankingKind)}>
        <TabsList className="w-full">
          {RANKING_TABS.map((t) => (
            <TabsTrigger key={t.kind} value={t.kind}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{pending ? `集計前（${pending}）` : periodNote[current]}</span>
        {!pending && (
          <span className="flex items-center gap-1" aria-label="色が濃いほど高い">
            低
            {LEGEND.map((c) => (
              <span key={c} className={cn("size-3 rounded-sm", c)} />
            ))}
            高
          </span>
        )}
      </div>

      {/* Leaflet の重なり順が下部メニューやパネルに干渉しないよう、ここで閉じ込める。
          Leaflet は入れ物の高さが決まっていないと描画できないため、高さを直接指定する */}
      <div className="isolate h-[55dvh] min-h-80 overflow-hidden rounded-xl border">
        <AreaMap items={items} myAreaId={myAreaId} pending={!!pending} />
      </div>

      <ol className="flex flex-col gap-1 text-sm">
        {byId.map((item) => (
          <li
            key={item.stats.area.id}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1",
              item.stats.area.id === myAreaId && "bg-accent",
            )}
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/75 text-xs font-bold text-white">
              {item.stats.area.id}
            </span>
            <span className="min-w-0 flex-1 truncate">{item.stats.area.name}</span>
            {!pending && <span className="font-semibold">{formatRate(item.rate)}</span>}
          </li>
        ))}
      </ol>

      <p className="text-xs text-muted-foreground">
        エリアをタップで詳細。色は最も高いエリアとの比較。境界はおおよその範囲
      </p>
    </div>
  );
}

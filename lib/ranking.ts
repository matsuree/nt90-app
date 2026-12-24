import { AREAS, type Area } from "@/lib/areas";
import type { PrecinctStats } from "@/lib/types";

// ランキングの種類（docs/spec.md 8.2）
export type RankingKind = "pledged" | "voted" | "official";

// エリアごとの集計（docs/spec.md 6.6）。投票区の値を足し合わせる
export type AreaStats = {
  area: Area;
  eligibleVoters: number | null; // エリア内のどれかの投票区で未登録なら null
  officialTurnout: number | null; // %。投票区の投票率を有権者数で重み付けした平均。未登録の投票区があれば null
  pledged: number;
  voted: number;
};

export type RankedArea = {
  stats: AreaStats;
  rate: number | null; // %。有権者数や公式投票率がなければ null
  count: number | null; // 人数。公式投票率では null
  rank: number | null; // 同率は同順位（1, 2, 2, 4 …）。rate が null なら null
};

// 選挙回の投票区をエリアごとにまとめる。投票区が1つもないエリアは出さない
export function aggregateAreas(precincts: PrecinctStats[]): AreaStats[] {
  return AREAS.flatMap((area) => {
    const members = precincts.filter((p) => area.precinctNumbers.includes(p.number));
    if (members.length === 0) return [];

    const allVoters = members.every((p) => p.eligibleVoters != null);
    const eligibleVoters = allVoters ? members.reduce((s, p) => s + p.eligibleVoters!, 0) : null;
    const allTurnout = members.every((p) => p.officialTurnout != null);
    const officialTurnout =
      allTurnout && eligibleVoters
        ? members.reduce((s, p) => s + p.officialTurnout! * p.eligibleVoters!, 0) / eligibleVoters
        : null;

    return [
      {
        area,
        eligibleVoters,
        officialTurnout,
        pledged: members.reduce((s, p) => s + p.pledged, 0),
        voted: members.reduce((s, p) => s + p.voted, 0),
      },
    ];
  });
}

export function rankAreas(areas: AreaStats[], kind: RankingKind): RankedArea[] {
  const items = areas.map((stats): RankedArea => {
    if (kind === "official") {
      return { stats, rate: stats.officialTurnout, count: null, rank: null };
    }
    const count = kind === "pledged" ? stats.pledged : stats.voted;
    const rate = stats.eligibleVoters ? (count / stats.eligibleVoters) * 100 : null;
    return { stats, rate, count, rank: null };
  });

  // 割合の高い順。割合がないものは最後にエリア番号順で並べる
  items.sort((a, b) => {
    if (a.rate == null || b.rate == null) {
      return a.rate == null && b.rate == null
        ? a.stats.area.id - b.stats.area.id
        : a.rate == null ? 1 : -1;
    }
    return b.rate - a.rate || a.stats.area.id - b.stats.area.id;
  });

  items.forEach((item, i) => {
    if (item.rate == null) return;
    const prev = items[i - 1];
    item.rank = prev && prev.rate === item.rate ? prev.rank : i + 1;
  });
  return items;
}

export function formatRate(rate: number | null) {
  return rate == null ? "—" : `${rate.toFixed(2)}%`;
}

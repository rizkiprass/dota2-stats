import type { Stats } from "../types/stats";

export type PlayerMetric = "win_rate" | "kda" | "kills" | "assists" | "matches";

// One axis of the player-vs-lobby radar, normalized to 0..1.
export interface RadarAxis {
  label: string;
  norm: number;
  avgNorm: number;
}

export interface DuoRef {
  other: string;
  matches: number;
  wins: number;
  losses: number;
  win_rate: number;
}

export function playerName(stats: Stats, id: string): string {
  return stats.players[id]?.player_name || id;
}

export function heroName(stats: Stats, heroId: number | string): string {
  const key = String(heroId);
  return stats.heroes[key]?.hero_name || `Hero ${heroId}`;
}

export interface Duo {
  other: string;
  matches: number;
  win_rate: number;
}

// The hero a player has played most often (used as their portrait).
export function playerTopHero(stats: Stats, id: string): number | null {
  const records = stats.player_heroes?.[id];
  if (!records) return null;
  let bestId: number | null = null;
  let bestMatches = -1;
  for (const [heroId, record] of Object.entries(records)) {
    if ((record.matches || 0) > bestMatches) {
      bestMatches = record.matches || 0;
      bestId = Number(heroId);
    }
  }
  return bestId;
}

export function lobbyIds(stats: Stats): string[] {
  return Object.keys(stats.players || {});
}

export function metricValues(stats: Stats, metric: PlayerMetric): number[] {
  return lobbyIds(stats).map((id) => Number(stats.players[id][metric]) || 0);
}

export function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

// Rank of a value (1 = best); ties share the best position.
export function rankOf(stats: Stats, metric: PlayerMetric, value: number): { rank: number; total: number } {
  const sorted = metricValues(stats, metric).sort((a, b) => b - a);
  const index = sorted.findIndex((v) => v <= value);
  return { rank: index < 0 ? sorted.length : index + 1, total: sorted.length };
}

export function heroPoolSize(stats: Stats, id: string): number {
  return Object.keys(stats.player_heroes?.[id] || {}).length;
}

export function bestDuoFor(stats: Stats, id: string): { best: DuoRef | null; most: DuoRef | null } {
  const duos: DuoRef[] = Object.values(stats.teammates || {})
    .filter((t) => t.player_a === id || t.player_b === id)
    .map((t) => ({
      other: t.player_a === id ? t.player_b : t.player_a,
      matches: t.matches,
      wins: t.wins,
      losses: t.losses,
      win_rate: t.win_rate,
    }));
  const eligible = duos.filter((d) => d.matches >= 3);
  const pool = eligible.length ? eligible : duos;
  const best = pool.slice().sort((a, b) => b.win_rate - a.win_rate || b.matches - a.matches)[0] || null;
  const most = duos.slice().sort((a, b) => b.matches - a.matches || b.win_rate - a.win_rate)[0] || null;
  return { best, most };
}

export function rivalriesFor(stats: Stats, id: string): DuoRef[] {
  return Object.values(stats.head_to_head || {})
    .filter((h) => h.player_a === id || h.player_b === id)
    .map((h) => ({
      other: h.player_a === id ? h.player_b : h.player_a,
      matches: h.matches,
      wins: h.player_a === id ? h.player_a_wins : h.player_b_wins,
      losses: h.player_a === id ? h.player_b_wins : h.player_a_wins,
      win_rate: h.player_a === id ? h.player_a_win_rate : h.player_b_win_rate,
    }));
}

// Tiers are calibrated against the lobby distribution so each trophy forms a
// comparable pyramid: roughly a third of players earn bronze, ~15% silver, and
// a handful reach gold. Keep the three sets roughly parallel when tuning.
export const victoryStreakTiers = [
  { tier: "Bronze", title: "Win Weaver", className: "bronze", wins: 5 },
  { tier: "Silver", title: "Victory Maestro", className: "silver", wins: 6 },
  { tier: "Gold", title: "Legend of the Streak", className: "gold", wins: 9 },
] as const;

export const victoryStreakName = "Victory Streak";

export const assistArchitectName = "Assist Architect";
export const assistArchitectTiers = [
  { tier: "Bronze", title: "Playmaker", className: "bronze", assists: 29 },
  { tier: "Silver", title: "Team Enabler", className: "silver", assists: 32 },
  { tier: "Gold", title: "Master Facilitator", className: "gold", assists: 40 },
] as const;


export const deathlessVictoryName = "Deathless Victory";
export const deathlessVictoryTiers = [
  { tier: "Bronze", title: "Untouchable", className: "bronze", value: 15 },
  { tier: "Silver", title: "Unbreakable", className: "silver", value: 25 },
  { tier: "Gold", title: "Immortal Spirit", className: "gold", value: 32 },
] as const;

export const slayerName = "Slayer";
export const slayerTiers = [
  { tier: "Bronze", title: "Bloodletter", className: "bronze", value: 16 },
  { tier: "Silver", title: "Executioner", className: "silver", value: 19 },
  { tier: "Gold", title: "Killing Machine", className: "gold", value: 25 },
] as const;

export const farmMachineName = "Farm Machine";
export const farmMachineTiers = [
  { tier: "Bronze", title: "Lane Farmer", className: "bronze", value: 400 },
  { tier: "Silver", title: "Gold Engine", className: "silver", value: 600 },
  { tier: "Gold", title: "Creep Conqueror", className: "gold", value: 720 },
] as const;

export const goldenHoardName = "Golden Hoard";
export const goldenHoardTiers = [
  { tier: "Bronze", title: "Coin Collector", className: "bronze", value: 65000 },
  { tier: "Silver", title: "Treasure Keeper", className: "silver", value: 85000 },
  { tier: "Gold", title: "Dragon's Treasury", className: "gold", value: 100000 },
] as const;

export const healerName = "Healer";
export const healerTiers = [
  { tier: "Bronze", title: "Field Medic", className: "bronze", value: 12000 },
  { tier: "Silver", title: "Lifesaver", className: "silver", value: 24000 },
  { tier: "Gold", title: "Miracle Worker", className: "gold", value: 36000 },
] as const;

export const disablerName = "Disabler";
export const disablerTiers = [
  { tier: "Bronze", title: "Initiator", className: "bronze", value: 120 },
  { tier: "Silver", title: "Lockdown", className: "silver", value: 200 },
  { tier: "Gold", title: "Unstoppable Force", className: "gold", value: 400 },
] as const;

export type TrophyMetric = "best_win_streak" | "best_win_assists" | "best_deathless_victory" | "best_slayer" | "best_farm_machine" | "best_golden_hoard" | "best_ward_master" | "best_healer" | "best_disabler";
export type TrophyMatchField = "best_win_assists_match_id" | "best_deathless_victory_match_id" | "best_slayer_match_id" | "best_farm_machine_match_id" | "best_golden_hoard_match_id" | "best_ward_master_match_id" | "best_healer_match_id" | "best_disabler_match_id";

export interface TrophySpec {
  id: string;
  name: string;
  description: string;
  recordLabel: string;
  unit: string;
  metric: TrophyMetric;
  /** Player field holding the match behind the record; absent when the record spans several matches (Victory Streak). */
  matchField?: TrophyMatchField;
  tiers: ReadonlyArray<{ tier: string; title: string; className: string; value: number }>;
}

export const trophySpecs: readonly TrophySpec[] = [
  { id: "victory-streak", name: victoryStreakName, description: "Win consecutive matches to earn a tier. Your highest tier remains after a loss.", recordLabel: "Best streak", unit: "wins in a row", metric: "best_win_streak", tiers: victoryStreakTiers.map((t) => ({ ...t, value: t.wins })) },
  { id: "assist-architect", name: assistArchitectName, description: "Earn assists in a single winning match.", recordLabel: "Best assists", unit: "assists in a win", metric: "best_win_assists", matchField: "best_win_assists_match_id", tiers: assistArchitectTiers.map((t) => ({ ...t, value: t.assists })) },
  { id: "deathless-victory", name: deathlessVictoryName, description: "Win a match without dying. The record is your kills plus assists in that victory.", recordLabel: "Best K+A", unit: "kills + assists in a deathless win", metric: "best_deathless_victory", matchField: "best_deathless_victory_match_id", tiers: deathlessVictoryTiers },
  { id: "slayer", name: slayerName, description: "Earn kills in a single winning match.", recordLabel: "Best kills", unit: "kills in a win", metric: "best_slayer", matchField: "best_slayer_match_id", tiers: slayerTiers },
  { id: "farm-machine", name: farmMachineName, description: "Reach a high last-hit count in a single match with scoreboard telemetry.", recordLabel: "Best last hits", unit: "last hits in a match", metric: "best_farm_machine", matchField: "best_farm_machine_match_id", tiers: farmMachineTiers },
  { id: "golden-hoard", name: goldenHoardName, description: "Build the highest end-of-match net worth in a match with scoreboard telemetry.", recordLabel: "Best net worth", unit: "net worth in a match", metric: "best_golden_hoard", matchField: "best_golden_hoard_match_id", tiers: goldenHoardTiers },
  { id: "healer", name: healerName, description: "Heal allied heroes in a single match. The record is healing done to heroes.", recordLabel: "Best healing", unit: "hero healing in a match", metric: "best_healer", matchField: "best_healer_match_id", tiers: healerTiers },
  { id: "disabler", name: disablerName, description: "Disable enemy heroes with stuns in a single match.", recordLabel: "Best stun duration", unit: "seconds of stun in a match", metric: "best_disabler", matchField: "best_disabler_match_id", tiers: disablerTiers },
];

export interface MedalRow {
  id: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  /** Olympic ranking: gold, then silver, then bronze; equal medal counts share a rank and the next rank is skipped. */
  rank: number;
}

/**
 * Olympic-style medal table. Every trophy counts once per player, at the
 * player's highest tier (Gold, Silver or Bronze). Like the real thing, only
 * players with at least one medal are listed.
 */
export function medalTable(stats: Stats): MedalRow[] {
  const rows = Object.entries(stats.players).map(([id, player]) => {
    const counts = { gold: 0, silver: 0, bronze: 0 };
    for (const trophy of trophySpecs) {
      const value = Number(player[trophy.metric]) || 0;
      const tier = [...trophy.tiers].reverse().find((entry) => value >= entry.value);
      if (tier && (tier.className === "gold" || tier.className === "silver" || tier.className === "bronze")) counts[tier.className] += 1;
    }
    return { id, ...counts, total: counts.gold + counts.silver + counts.bronze };
  }).filter((row) => row.total > 0);
  rows.sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || playerName(stats, a.id).localeCompare(playerName(stats, b.id)) || a.id.localeCompare(b.id));
  return rows.map((row) => ({
    ...row,
    rank: rows.findIndex((other) => other.gold === row.gold && other.silver === row.silver && other.bronze === row.bronze) + 1,
  }));
}

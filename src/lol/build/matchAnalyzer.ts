/**
 * Match Analyzer
 *
 * Fetches match history, filters by champion/role, extracts item cores,
 * and aggregates core stats with recency weighting.
 */

import { getMatchIds, getMatch, type MatchParticipant, type MatchData } from '../api/endpoints.js';
import { getItems, type ItemData } from '../data/ddragon.js';
import {
    type ItemCore, type CoreStats,
    MIN_GAME_DURATION, DEFAULT_MATCH_COUNT,
    normalizeRole,
} from './types.js';

// ─── Item Classification ─────────────────────────────────────

/** IDs of items that should never appear in a core build */
const TRINKET_AND_CONSUMABLE_TAGS = new Set([
    'Trinket', 'Consumable', 'Lane', 'Jungle',
]);

let completedItemCache: Set<number> | null = null;
let completedCacheVersion: string | null = null;

/**
 * Build a set of "completed / full item" IDs from Data Dragon metadata.
 * A completed item is purchasable, has components (from), doesn't build
 * into anything else, isn't a consumable/trinket, and has depth >= 2.
 */
async function getCompletedItemIds(): Promise<Set<number>> {
    const items = await getItems();
    // Check if we already cached for this data set
    const versionKey = items.size.toString();
    if (completedItemCache && completedCacheVersion === versionKey) {
        return completedItemCache;
    }

    const completed = new Set<number>();
    for (const [id, item] of items) {
        if (!item.gold.purchasable) continue;
        // Must have components (not a base item)
        if (!item.from || item.from.length === 0) continue;
        // Must not build into something else
        if (item.into && item.into.length > 0) continue;
        // Exclude trinkets and consumables by tag
        if (item.tags.some(t => TRINKET_AND_CONSUMABLE_TAGS.has(t))) continue;
        // Must be at least depth 2 (component → completed)
        if ((item.depth ?? 1) < 2) continue;
        // Boots are completed items (depth 2, no "into")
        completed.add(id);
    }

    completedItemCache = completed;
    completedCacheVersion = versionKey;
    return completed;
}

/**
 * Test-friendly version: checks whether an item is "completed" given a
 * full items map. Exported for unit testing.
 */
export function isCompletedItem(item: ItemData): boolean {
    if (!item.gold.purchasable) return false;
    if (!item.from || item.from.length === 0) return false;
    if (item.into && item.into.length > 0) return false;
    if (item.tags.some(t => TRINKET_AND_CONSUMABLE_TAGS.has(t))) return false;
    if ((item.depth ?? 1) < 2) return false;
    return true;
}

// ─── Core Extraction ─────────────────────────────────────────

export interface MatchItemResult {
    core: ItemCore;
    win: boolean;
    /** Match index (0 = most recent) for recency weighting */
    recencyIndex: number;
}

/**
 * Extract the first 2–3 completed items from a participant's item slots.
 * Items are read from item0..item5 in slot order (item6 is always trinket).
 * Returns null if fewer than 2 completed items are found.
 */
export function extractItemCore(
    participant: MatchParticipant,
    completedIds: Set<number>,
    itemNameMap: Map<number, string>,
): ItemCore | null {
    const slots = [
        participant.item0, participant.item1, participant.item2,
        participant.item3, participant.item4, participant.item5,
    ];

    const coreIds: number[] = [];
    const coreNames: string[] = [];

    for (const id of slots) {
        if (id === 0) continue; // empty slot
        if (!completedIds.has(id)) continue;
        coreIds.push(id);
        coreNames.push(itemNameMap.get(id) ?? `Unknown item (${id})`);
        if (coreIds.length >= 3) break;
    }

    if (coreIds.length < 2) return null;

    return { itemIds: coreIds, itemNames: coreNames };
}

// ─── Match Filtering ─────────────────────────────────────────

export interface FilteredMatch {
    core: ItemCore;
    win: boolean;
    recencyIndex: number;
    /** Confidence of role matching */
    roleConfidence: 'exact' | 'heuristic';
}

/**
 * Filter matches to those where the player used the target champion and role.
 * Filters out remakes (< 300s).
 */
export function filterMatchParticipant(
    match: MatchData,
    puuid: string,
    targetChampion: string,
    targetRole: string,
): { participant: MatchParticipant; roleConfidence: 'exact' | 'heuristic' } | null {
    // Filter remakes
    if (match.info.gameDuration < MIN_GAME_DURATION) return null;

    // Find the player
    const p = match.info.participants.find(pp => pp.puuid === puuid);
    if (!p) return null;

    // Check champion match (case-insensitive)
    if (p.championName.toLowerCase() !== targetChampion.toLowerCase()) return null;

    // Check role
    const matchRole = normalizeRole(p.teamPosition);
    if (matchRole === targetRole) {
        return { participant: p, roleConfidence: 'exact' };
    }

    // teamPosition is sometimes empty/unknown — allow if blank with lower confidence
    if (!p.teamPosition || p.teamPosition === '' || p.teamPosition === 'Invalid') {
        return { participant: p, roleConfidence: 'heuristic' };
    }

    return null;
}

/**
 * Broader filter: champion on any role.
 */
export function filterByChampAnyRole(
    match: MatchData, puuid: string, targetChampion: string,
): MatchParticipant | null {
    if (match.info.gameDuration < MIN_GAME_DURATION) return null;
    const p = match.info.participants.find(pp => pp.puuid === puuid);
    if (!p) return null;
    if (p.championName.toLowerCase() !== targetChampion.toLowerCase()) return null;
    return p;
}

/**
 * Broadest filter: any champion on the target role.
 */
export function filterByRoleAnyChamp(
    match: MatchData, puuid: string, targetRole: string,
): MatchParticipant | null {
    if (match.info.gameDuration < MIN_GAME_DURATION) return null;
    const p = match.info.participants.find(pp => pp.puuid === puuid);
    if (!p) return null;
    const matchRole = normalizeRole(p.teamPosition);
    if (matchRole === targetRole) return p;
    return null;
}

// ─── Aggregation ─────────────────────────────────────────────

/** Serialize a core to a stable string key for grouping */
function coreKey(core: ItemCore): string {
    return core.itemIds.join(',');
}

/**
 * Aggregate extracted match results into ranked CoreStats.
 * Uses Laplace-smoothed winrate and exponential recency decay.
 */
export function aggregateCores(results: MatchItemResult[]): CoreStats[] {
    const groups = new Map<string, {
        core: ItemCore;
        games: number;
        wins: number;
        recencyScores: number[];
    }>();

    for (const r of results) {
        const key = coreKey(r.core);
        let g = groups.get(key);
        if (!g) {
            g = { core: r.core, games: 0, wins: 0, recencyScores: [] };
            groups.set(key, g);
        }
        g.games++;
        if (r.win) g.wins++;
        // Exponential decay: e^(-0.05 * index), index 0 = most recent
        g.recencyScores.push(Math.exp(-0.05 * r.recencyIndex));
    }

    const stats: CoreStats[] = [];
    for (const g of groups.values()) {
        const smoothedWinrate = (g.wins + 1) / (g.games + 2);
        const recencyScore = g.recencyScores.reduce((a, b) => a + b, 0) / g.recencyScores.length;

        // Composite: winrate 50%, frequency 30%, recency 20%
        // Frequency is normalized against the most-played core (done after)
        stats.push({
            core: g.core,
            games: g.games,
            wins: g.wins,
            smoothedWinrate,
            recencyScore,
            compositeScore: 0, // filled below
        });
    }

    // Normalize frequency and compute composite
    const maxGames = Math.max(...stats.map(s => s.games), 1);
    for (const s of stats) {
        const freqNorm = s.games / maxGames;
        s.compositeScore =
            (s.smoothedWinrate * 0.5) +
            (freqNorm * 0.3) +
            (s.recencyScore * 0.2);
    }

    stats.sort((a, b) => b.compositeScore - a.compositeScore);
    return stats;
}

// ─── Top-Level Analysis ──────────────────────────────────────

export interface AnalysisResult {
    cores: CoreStats[];
    totalGames: number;
    fallbackTier: 'A' | 'B' | 'C';
}

/**
 * Full match analysis pipeline:
 * 1. Fetch match IDs
 * 2. Fetch match details (with caching)
 * 3. Filter by champ+role → champ any-role → role any-champ (tiered fallback)
 * 4. Extract item cores
 * 5. Aggregate and score
 */
export async function analyzePlayerBuilds(
    puuid: string,
    platform: string,
    apiKey: string,
    targetChampion: string,
    targetRole: string,
    matchCount = DEFAULT_MATCH_COUNT,
): Promise<AnalysisResult> {
    // 1. Fetch match IDs (ranked solo/duo queue = 420)
    const matchIds = await getMatchIds(puuid, platform, apiKey, matchCount, 420);

    // If no ranked matches, try all queues
    const ids = matchIds.length > 0
        ? matchIds
        : await getMatchIds(puuid, platform, apiKey, matchCount);

    // 2. Fetch all match details
    const matches: MatchData[] = [];
    for (const id of ids) {
        try {
            matches.push(await getMatch(id, platform, apiKey));
        } catch {
            // Skip failed fetches (rate limit etc.) — we have caching/retry in riotClient
            continue;
        }
    }

    // 3. Get completed item IDs + name map
    const completedIds = await getCompletedItemIds();
    const allItems = await getItems();
    const nameMap = new Map<number, string>();
    for (const [id, item] of allItems) nameMap.set(id, item.name);

    // 4. Tiered filtering
    // Tier A: champ + role
    let results = extractFromMatches(matches, puuid, completedIds, nameMap, (m) => {
        const f = filterMatchParticipant(m, puuid, targetChampion, targetRole);
        return f?.participant ?? null;
    });

    if (results.length >= 2) {
        return { cores: aggregateCores(results), totalGames: results.length, fallbackTier: 'A' };
    }

    // Tier B: champ any-role
    results = extractFromMatches(matches, puuid, completedIds, nameMap, (m) =>
        filterByChampAnyRole(m, puuid, targetChampion),
    );

    if (results.length >= 2) {
        return { cores: aggregateCores(results), totalGames: results.length, fallbackTier: 'B' };
    }

    // Tier C: role any-champ
    results = extractFromMatches(matches, puuid, completedIds, nameMap, (m) =>
        filterByRoleAnyChamp(m, puuid, targetRole),
    );

    return { cores: aggregateCores(results), totalGames: results.length, fallbackTier: 'C' };
}

function extractFromMatches(
    matches: MatchData[],
    puuid: string,
    completedIds: Set<number>,
    nameMap: Map<number, string>,
    filterFn: (m: MatchData) => MatchParticipant | null,
): MatchItemResult[] {
    const results: MatchItemResult[] = [];
    for (let i = 0; i < matches.length; i++) {
        const participant = filterFn(matches[i]!);
        if (!participant) continue;

        const core = extractItemCore(participant, completedIds, nameMap);
        if (!core) continue;

        results.push({ core, win: participant.win, recencyIndex: i });
    }
    return results;
}

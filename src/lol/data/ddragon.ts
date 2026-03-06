/**
 * Data Dragon — Champion & Item Data with In-Memory Caching
 *
 * Fetches static game data from Riot's Data Dragon CDN.
 * No API key required. Cached per patch version.
 */

const DDRAGON_BASE = 'https://ddragon.leagueoflegends.com';

import { getItemChangesCached } from './itemChanges.js';

// ─── Cache ───────────────────────────────────────────────────
let cachedVersion: string | null = null;
let cachedChampions: Map<string, ChampionData> | null = null;
let cachedItems: Map<number, ItemData> | null = null;
let cacheExpiresAt = 0;
const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 hours

/** Last version we confirmed caches were valid for */
let lastRefreshedVersion: string | null = null;

// ─── Cache Invalidation ─────────────────────────────────────

/** Force all caches to re-fetch on next call */
export function invalidateCache(): void {
    cachedVersion = null;
    cachedChampions = null;
    cachedItems = null;
    cacheExpiresAt = 0;
}

/**
 * Refresh caches if the Data Dragon version changed (primary signal).
 * Also checks leagueoflegends.com item changes for UX notes (best-effort).
 * Never throws — parsing/network failures are silently ignored.
 *
 * @returns Object with `refreshed` (caches were invalidated) and
 *          `patchChangeNote` (UX string if item changes detected, else null)
 */
export async function refreshIfPatchChanged(): Promise<{
    refreshed: boolean;
    patchChangeNote: string | null;
}> {
    try {
        const currentVersion = await getLatestVersion();

        // Primary signal: Data Dragon version changed
        let refreshed = false;
        if (lastRefreshedVersion && currentVersion !== lastRefreshedVersion) {
            invalidateCache();
            // Re-fetch version after invalidation so caches are primed
            await getLatestVersion();
            refreshed = true;
        }
        lastRefreshedVersion = currentVersion;

        // Secondary signal (UX only): leagueoflegends.com item changes
        let patchChangeNote: string | null = null;
        try {
            const changes = await getItemChangesCached();
            if (changes && changes.changedItems.length > 0) {
                patchChangeNote = '⚠️ Recent patch updated items; recommendations may shift.';
            }
        } catch {
            // Best-effort — never break /build for this
        }

        return { refreshed, patchChangeNote };
    } catch {
        // If even getLatestVersion fails, don't crash /build
        return { refreshed: false, patchChangeNote: null };
    }
}

// ─── Types ───────────────────────────────────────────────────
export interface ChampionData {
    id: string;    // "Ahri"
    key: string;   // "103" (numeric ID as string)
    name: string;  // "Ahri"
    tags: string[]; // ["Mage", "Assassin"]
}

export interface ItemData {
    id: number;
    name: string;
    gold: { total: number; base: number; purchasable: boolean };
    tags: string[];
    into?: string[];  // builds into
    from?: string[];  // built from
    depth?: number;
    description: string;
}

// ─── Version ─────────────────────────────────────────────────
export async function getLatestVersion(): Promise<string> {
    if (cachedVersion && Date.now() < cacheExpiresAt) return cachedVersion;

    const res = await fetch(`${DDRAGON_BASE}/api/versions.json`);
    const versions = await res.json() as string[];
    cachedVersion = versions[0]!;
    cacheExpiresAt = Date.now() + CACHE_TTL;
    return cachedVersion;
}

// ─── Champions ───────────────────────────────────────────────
export async function getChampions(version?: string): Promise<Map<string, ChampionData>> {
    if (cachedChampions && Date.now() < cacheExpiresAt) return cachedChampions;

    const v = version ?? await getLatestVersion();
    const res = await fetch(`${DDRAGON_BASE}/cdn/${v}/data/en_US/champion.json`);
    const json = await res.json() as { data: Record<string, ChampionData> };

    cachedChampions = new Map();
    for (const [key, champ] of Object.entries(json.data)) {
        cachedChampions.set(key.toLowerCase(), champ);
        cachedChampions.set(champ.name.toLowerCase(), champ);
    }
    return cachedChampions;
}

/** Resolve champion name to Data Dragon ID (e.g., "ahri" → "Ahri") */
export async function resolveChampion(input: string): Promise<ChampionData | null> {
    const champs = await getChampions();
    return champs.get(input.toLowerCase()) ?? null;
}

/** Build a map from numeric champion key to ChampionData */
export async function getChampionsByKey(): Promise<Map<number, ChampionData>> {
    const champs = await getChampions();
    const byKey = new Map<number, ChampionData>();
    for (const champ of champs.values()) {
        byKey.set(parseInt(champ.key, 10), champ);
    }
    return byKey;
}

// ─── Items ───────────────────────────────────────────────────
export async function getItems(version?: string): Promise<Map<number, ItemData>> {
    if (cachedItems && Date.now() < cacheExpiresAt) return cachedItems;

    const v = version ?? await getLatestVersion();
    const res = await fetch(`${DDRAGON_BASE}/cdn/${v}/data/en_US/item.json`);
    const json = await res.json() as { data: Record<string, { name: string; gold: ItemData['gold']; tags: string[]; into?: string[]; from?: string[]; depth?: number; description: string }> };

    cachedItems = new Map();
    for (const [idStr, item] of Object.entries(json.data)) {
        const id = parseInt(idStr, 10);
        cachedItems.set(id, { id, ...item });
    }
    return cachedItems;
}

/** Get only completed (final tier) items — items that don't build into anything */
export async function getCompletedItems(): Promise<Map<number, ItemData>> {
    const all = await getItems();
    const completed = new Map<number, ItemData>();
    for (const [id, item] of all) {
        // Completed items: purchasable, no "into", decent gold cost, has "from" components
        if (
            item.gold.purchasable &&
            (!item.into || item.into.length === 0) &&
            item.gold.total >= 1800 &&
            item.from && item.from.length > 0
        ) {
            completed.set(id, item);
        }
    }
    return completed;
}

/** Get item icon URL */
export function itemIconUrl(itemId: number, version: string): string {
    return `${DDRAGON_BASE}/cdn/${version}/img/item/${itemId}.png`;
}

/** Get champion icon URL */
export function championIconUrl(championId: string, version: string): string {
    return `${DDRAGON_BASE}/cdn/${version}/img/champion/${championId}.png`;
}

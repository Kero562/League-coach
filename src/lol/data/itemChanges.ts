/**
 * Item Change Watcher — Patch Notes from leagueoflegends.com
 *
 * Fetches the latest patch notes index and parses item sections
 * to detect which items changed. Used as a signal to refresh
 * Data Dragon caches — not as item data itself.
 *
 * Cached with 24hr TTL.
 */

// ─── Types ───────────────────────────────────────────────────
export interface PatchItemChanges {
    patchId: string;           // e.g., "26.4" extracted from URL/title
    patchUrl: string;          // full URL to patch notes
    changedItems: string[];    // item names mentioned in ## Items section
    fetchedAt: number;         // timestamp
}

// ─── Cache ───────────────────────────────────────────────────
let cachedChanges: PatchItemChanges | null = null;
let changesExpiresAt = 0;
const CHANGES_TTL = 24 * 60 * 60 * 1000; // 24 hours

const PATCH_NOTES_INDEX = 'https://www.leagueoflegends.com/en-us/news/tags/patch-notes/';

// ─── Parsers ─────────────────────────────────────────────────

/**
 * Parse the patch notes index page to extract the latest patch URL.
 * Looks for links matching: /news/game-updates/...patch...notes
 */
export function parseLatestPatchUrl(html: string): { url: string; patchId: string } | null {
    // Match markdown-style links or href patterns for patch notes
    const patterns = [
        // Markdown link: [text](url)
        /\(https?:\/\/www\.leagueoflegends\.com(\/en-us\/news\/game-updates\/[^\s)]*patch[^\s)]*notes[^\s)]*)\)/i,
        // Plain URL in text
        /https?:\/\/www\.leagueoflegends\.com(\/en-us\/news\/game-updates\/[^\s"'>]*patch[^\s"'>]*notes[^\s"'>]*)/i,
        // HTML href
        /href="(\/en-us\/news\/game-updates\/[^"]*patch[^"]*notes[^"]*)"/i,
    ];

    for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match?.[1]) {
            const path = match[1];
            const url = `https://www.leagueoflegends.com${path}`;

            // Extract patch ID from URL (e.g., "patch-26-4-notes" → "26.4")
            const patchMatch = path.match(/patch-(\d+)-(\d+)/i);
            const patchId = patchMatch ? `${patchMatch[1]}.${patchMatch[2]}` : 'unknown';

            return { url, patchId };
        }
    }

    return null;
}

/**
 * Parse a patch notes page to extract item names from the Items section.
 * Looks for:  ## Items  followed by  #### ItemName  subheaders
 */
export function parsePatchItemChanges(html: string): string[] {
    const items: string[] = [];

    // Find the Items section
    // The items section starts with "## Items" and ends at the next "## " header
    const itemsSectionMatch = html.match(/##\s+items\b([\s\S]*?)(?=\n##\s+[^#]|$)/i);
    if (!itemsSectionMatch) return items;

    const itemsSection = itemsSectionMatch[1]!;

    // Extract item names from #### headers
    const itemPattern = /####\s+(.+)/g;
    for (const match of itemsSection.matchAll(itemPattern)) {
        const itemName = match[1]!.trim();
        // Skip empty or obviously non-item entries
        if (itemName.length > 0 && itemName.length < 80) {
            items.push(itemName);
        }
    }

    return items;
}

// ─── Fetchers ────────────────────────────────────────────────

/**
 * Fetch the latest patch notes URL from the index page.
 */
export async function fetchLatestPatchUrl(): Promise<{ url: string; patchId: string } | null> {
    try {
        const res = await fetch(PATCH_NOTES_INDEX, {
            headers: { 'User-Agent': 'LoLBuildBot/1.0 (personal use)', 'Accept': 'text/html' },
        });
        if (!res.ok) return null;
        const html = await res.text();
        return parseLatestPatchUrl(html);
    } catch {
        return null;
    }
}

/**
 * Fetch a specific patch notes page and extract item changes.
 */
export async function fetchPatchItemChanges(patchUrl: string): Promise<string[]> {
    try {
        const res = await fetch(patchUrl, {
            headers: { 'User-Agent': 'LoLBuildBot/1.0 (personal use)', 'Accept': 'text/html' },
        });
        if (!res.ok) return [];
        const html = await res.text();
        return parsePatchItemChanges(html);
    } catch {
        return [];
    }
}

// ─── Cached Access ───────────────────────────────────────────

/**
 * Get item changes from the latest patch (cached for 24 hours).
 * Returns null on failure — never crashes.
 */
export async function getItemChangesCached(): Promise<PatchItemChanges | null> {
    if (cachedChanges && Date.now() < changesExpiresAt) return cachedChanges;

    const latest = await fetchLatestPatchUrl();
    if (!latest) return cachedChanges; // return stale cache or null

    const changedItems = await fetchPatchItemChanges(latest.url);
    cachedChanges = {
        patchId: latest.patchId,
        patchUrl: latest.url,
        changedItems,
        fetchedAt: Date.now(),
    };
    changesExpiresAt = Date.now() + CHANGES_TTL;

    return cachedChanges;
}

/**
 * Check if the latest patch notes patch ID differs from the current Data Dragon version.
 * Returns true if a Data Dragon refresh may be needed.
 */
export async function hasPatchChanged(currentDDragonVersion: string): Promise<boolean> {
    const changes = await getItemChangesCached();
    if (!changes) return false;

    // Data Dragon versions are like "14.5.1", patch IDs are like "26.4"
    // We can't directly compare — but if the patch ID changed since we last checked, it's a signal
    // Compare patch portion of version: e.g., DDragon "26.4.1" contains patch "26.4"
    const ddPatch = currentDDragonVersion.split('.').slice(0, 2).join('.');
    return changes.patchId !== ddPatch;
}

// ─── Test Helpers ────────────────────────────────────────────

/** Clear the cache (for testing) */
export function clearItemChangesCache(): void {
    cachedChanges = null;
    changesExpiresAt = 0;
}

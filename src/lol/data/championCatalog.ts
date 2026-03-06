/**
 * Champion Catalog — Official Roster from leagueoflegends.com
 *
 * Fetches the champion roster from the official League of Legends champions page.
 * Parsed from markdown-style links: [DisplayName](url/slug/)
 * Cached with 24hr TTL. Used to detect new/unknown champions.
 */

// ─── Types ───────────────────────────────────────────────────
export interface ChampionEntry {
    displayName: string;  // e.g., "Aurelion Sol", "K'Sante"
    slug: string;         // e.g., "aurelionsol", "ksante"
}

// ─── Cache ───────────────────────────────────────────────────
let cachedCatalog: ChampionEntry[] | null = null;
let catalogExpiresAt = 0;
const CATALOG_TTL = 24 * 60 * 60 * 1000; // 24 hours

const CHAMPIONS_URL = 'https://www.leagueoflegends.com/en-us/champions/';

// ─── Parser ──────────────────────────────────────────────────

/**
 * Parse champion entries from the leagueoflegends.com champions page HTML/text.
 * Looks for links matching the pattern: [Name](https://www.leagueoflegends.com/en-us/champions/slug/)
 *
 * @param html Raw page content (HTML or converted markdown)
 * @returns Array of champion entries
 */
export function parseChampionCatalog(html: string): ChampionEntry[] {
    const entries: ChampionEntry[] = [];
    const seen = new Set<string>();

    // Match markdown-style links: [Display Name](url/champions/slug/)
    // Also match raw HTML links: href="/en-us/champions/slug/"
    const markdownPattern = /\[([^\]]+)\]\(https?:\/\/www\.leagueoflegends\.com\/en-us\/champions\/([a-z0-9]+)\/?[^)]*\)/gi;

    for (const match of html.matchAll(markdownPattern)) {
        const displayName = match[1]!.trim();
        const slug = match[2]!.toLowerCase();

        // Skip duplicates and non-champion pages
        if (seen.has(slug)) continue;
        if (slug === 'champions' || slug === '') continue;

        seen.add(slug);
        entries.push({ displayName, slug });
    }

    // Also try raw HTML href pattern as fallback
    const hrefPattern = /href="\/en-us\/champions\/([a-z0-9]+)\/?"/gi;
    for (const match of html.matchAll(hrefPattern)) {
        const slug = match[1]!.toLowerCase();
        if (seen.has(slug) || slug === 'champions' || slug === '') continue;
        seen.add(slug);
        // Display name unknown from href alone — use slug capitalized
        entries.push({ displayName: slug.charAt(0).toUpperCase() + slug.slice(1), slug });
    }

    return entries;
}

// ─── Fetcher ─────────────────────────────────────────────────

/**
 * Fetch the champion catalog from leagueoflegends.com.
 * Returns parsed champion entries or empty array on failure.
 */
export async function fetchChampionCatalog(): Promise<ChampionEntry[]> {
    try {
        const res = await fetch(CHAMPIONS_URL, {
            headers: {
                'User-Agent': 'LoLBuildBot/1.0 (personal use)',
                'Accept': 'text/html',
            },
        });
        if (!res.ok) {
            console.warn(`Champion catalog fetch failed: ${res.status}`);
            return [];
        }
        const html = await res.text();
        return parseChampionCatalog(html);
    } catch (err) {
        console.warn('Champion catalog fetch error:', err);
        return [];
    }
}

// ─── Cached Access ───────────────────────────────────────────

/**
 * Get the champion catalog (cached for 24 hours).
 * Returns empty array on fetch failure — never crashes.
 */
export async function getChampionCatalogCached(): Promise<ChampionEntry[]> {
    if (cachedCatalog && Date.now() < catalogExpiresAt) return cachedCatalog;

    const catalog = await fetchChampionCatalog();
    if (catalog.length > 0) {
        cachedCatalog = catalog;
        catalogExpiresAt = Date.now() + CATALOG_TTL;
    }
    return cachedCatalog ?? [];
}

/**
 * Check if a champion name exists in the official catalog.
 * Uses slug matching (case-insensitive, stripped of special chars).
 */
export async function isOfficialChampion(name: string): Promise<boolean> {
    const catalog = await getChampionCatalogCached();
    if (catalog.length === 0) return true; // fail-open: if catalog unavailable, assume it exists
    const slug = name.toLowerCase().replace(/['\s.]/g, '');
    return catalog.some(c => c.slug === slug);
}

/**
 * Get champion slugs that exist in the official catalog but NOT in our trait map.
 * Useful for identifying new champions that need trait classification.
 */
export async function getUnmappedChampions(traitMap: Record<string, unknown>): Promise<string[]> {
    const catalog = await getChampionCatalogCached();
    const mapped = new Set(Object.keys(traitMap));
    return catalog
        .filter(c => !mapped.has(c.slug))
        .map(c => c.displayName);
}

// ─── Test Helpers ────────────────────────────────────────────

/** Clear the cache (for testing) */
export function clearCatalogCache(): void {
    cachedCatalog = null;
    catalogExpiresAt = 0;
}

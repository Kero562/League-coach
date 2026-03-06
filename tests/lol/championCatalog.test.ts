/**
 * Champion Catalog Tests
 *
 * Tests for parsing champion entries from leagueoflegends.com HTML.
 */

import { describe, it, expect } from 'vitest';
import { parseChampionCatalog } from '../../src/lol/data/championCatalog.js';

// ─── Mock HTML Fixtures ──────────────────────────────────────

const MOCK_MARKDOWN_HTML = `
# Champions
[Ahri](https://www.leagueoflegends.com/en-us/champions/ahri/)
[Aurelion Sol](https://www.leagueoflegends.com/en-us/champions/aurelionsol/)
[K'Sante](https://www.leagueoflegends.com/en-us/champions/ksante/)
[Mel](https://www.leagueoflegends.com/en-us/champions/mel/)
`;

const MOCK_HREF_HTML = `
<a href="/en-us/champions/jinx/">Jinx</a>
<a href="/en-us/champions/zed/">Zed</a>
`;

const MOCK_MIXED_HTML = `
[Ahri](https://www.leagueoflegends.com/en-us/champions/ahri/)
<a href="/en-us/champions/jinx/">Jinx</a>
[Ahri](https://www.leagueoflegends.com/en-us/champions/ahri/)
`;

// ─── Tests ───────────────────────────────────────────────────

describe('parseChampionCatalog', () => {
    it('parses markdown-style champion links', () => {
        const entries = parseChampionCatalog(MOCK_MARKDOWN_HTML);
        expect(entries.length).toBe(4);
        expect(entries[0]).toEqual({ displayName: 'Ahri', slug: 'ahri' });
        expect(entries[1]).toEqual({ displayName: 'Aurelion Sol', slug: 'aurelionsol' });
        expect(entries[2]).toEqual({ displayName: "K'Sante", slug: 'ksante' });
        expect(entries[3]).toEqual({ displayName: 'Mel', slug: 'mel' });
    });

    it('parses href-style champion links', () => {
        const entries = parseChampionCatalog(MOCK_HREF_HTML);
        expect(entries.length).toBe(2);
        expect(entries[0]!.slug).toBe('jinx');
        expect(entries[1]!.slug).toBe('zed');
    });

    it('deduplicates entries by slug', () => {
        const entries = parseChampionCatalog(MOCK_MIXED_HTML);
        const slugs = entries.map(e => e.slug);
        expect(slugs.filter(s => s === 'ahri').length).toBe(1);
    });

    it('returns empty array for empty/malformed HTML', () => {
        expect(parseChampionCatalog('')).toEqual([]);
        expect(parseChampionCatalog('<html><body></body></html>')).toEqual([]);
        expect(parseChampionCatalog('no champions here')).toEqual([]);
    });

    it('skips the generic "champions" slug', () => {
        const html = '[All Champions](https://www.leagueoflegends.com/en-us/champions/champions/)';
        const entries = parseChampionCatalog(html);
        expect(entries.length).toBe(0);
    });
});

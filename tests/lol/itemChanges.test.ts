/**
 * Item Changes Tests
 *
 * Tests for parsing patch notes URLs and item change sections.
 */

import { describe, it, expect } from 'vitest';
import { parseLatestPatchUrl, parsePatchItemChanges } from '../../src/lol/data/itemChanges.js';

// ─── Mock Fixtures ───────────────────────────────────────────

const MOCK_PATCH_INDEX = `
# Game Updates
[Patch 26.4 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-4-notes/)
[Patch 26.3 Notes](https://www.leagueoflegends.com/en-us/news/game-updates/patch-26-3-notes/)
`;

const MOCK_PATCH_INDEX_HREF = `
<a href="/en-us/news/game-updates/patch-26-5-notes/">Patch 26.5 Notes</a>
`;

const MOCK_PATCH_NOTES = `
# Patch 26.4

## Champions
#### Ahri
Orb of Deception damage reduced.

## Items
#### Infinity Edge
Critical strike damage increased from 210% to 215%.

#### Morellonomicon
AP increased from 80 to 90.
Grievous Wounds duration extended.

#### Terminus
New item added.

## Runes
#### Conqueror
Max stacks reduced.
`;

const MOCK_PATCH_NOTES_NO_ITEMS = `
# Patch 26.4

## Champions
#### Ahri
Some changes.

## Runes
#### Conqueror
Some changes.
`;

// ─── Tests ───────────────────────────────────────────────────

describe('parseLatestPatchUrl', () => {
    it('extracts patch URL and ID from markdown-style link', () => {
        const result = parseLatestPatchUrl(MOCK_PATCH_INDEX);
        expect(result).not.toBeNull();
        expect(result!.patchId).toBe('26.4');
        expect(result!.url).toContain('patch-26-4-notes');
    });

    it('extracts patch URL from href-style link', () => {
        const result = parseLatestPatchUrl(MOCK_PATCH_INDEX_HREF);
        expect(result).not.toBeNull();
        expect(result!.patchId).toBe('26.5');
    });

    it('returns null for empty/non-matching content', () => {
        expect(parseLatestPatchUrl('')).toBeNull();
        expect(parseLatestPatchUrl('no patch notes here')).toBeNull();
    });
});

describe('parsePatchItemChanges', () => {
    it('extracts item names from ## Items section', () => {
        const items = parsePatchItemChanges(MOCK_PATCH_NOTES);
        expect(items).toContain('Infinity Edge');
        expect(items).toContain('Morellonomicon');
        expect(items).toContain('Terminus');
    });

    it('does not include champion names from ## Champions section', () => {
        const items = parsePatchItemChanges(MOCK_PATCH_NOTES);
        expect(items).not.toContain('Ahri');
    });

    it('does not include rune names', () => {
        const items = parsePatchItemChanges(MOCK_PATCH_NOTES);
        expect(items).not.toContain('Conqueror');
    });

    it('returns empty array when no Items section exists', () => {
        expect(parsePatchItemChanges(MOCK_PATCH_NOTES_NO_ITEMS)).toEqual([]);
    });

    it('returns empty array for empty content', () => {
        expect(parsePatchItemChanges('')).toEqual([]);
    });
});

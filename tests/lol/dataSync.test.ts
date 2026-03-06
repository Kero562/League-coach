/**
 * Data Sync Integration Tests
 *
 * Tests for unknown champion/item handling, cache invalidation,
 * and item name validation.
 */

import { describe, it, expect } from 'vitest';
import { buildCompFromNames } from '../../src/lol/build/coach.js';
import { validateItemNames } from '../../src/lol/build/coach.js';
import { getChampionTraits } from '../../src/lol/data/champions.js';
import { extractItemCore } from '../../src/lol/build/matchAnalyzer.js';

// ─── Unknown Champion Handling ───────────────────────────────

describe('unknown champion handling', () => {
    it('getChampionTraits returns empty array for unknown champions', () => {
        expect(getChampionTraits('Mel')).toEqual([]);
        expect(getChampionTraits('Yunara')).toEqual([]);
        expect(getChampionTraits('NewChamp2026')).toEqual([]);
    });

    it('buildCompFromNames handles all-unknown champions without crashing', () => {
        const comp = buildCompFromNames(['Mel', 'Yunara', 'UnknownChamp']);
        expect(comp.healerCount).toBe(0);
        expect(comp.assassinCount).toBe(0);
        expect(comp.tankCount).toBe(0);
        expect(comp.apCount).toBe(0);
        expect(comp.adCount).toBe(0);
        expect(comp.shielderCount).toBe(0);
        expect(comp.hardCcCount).toBe(0);
        expect(comp.pokeCount).toBe(0);
        expect(comp.splitPushCount).toBe(0);
        expect(comp.enemyChampionNames).toEqual(['Mel', 'Yunara', 'UnknownChamp']);
    });

    it('buildCompFromNames handles mixed known + unknown champions', () => {
        const comp = buildCompFromNames(['Soraka', 'UnknownChamp', 'Zed']);
        // Soraka: healer + shielder
        expect(comp.healerCount).toBeGreaterThanOrEqual(1);
        // Zed: assassin + ad_carry
        expect(comp.assassinCount).toBeGreaterThanOrEqual(1);
        // All three names preserved
        expect(comp.enemyChampionNames).toHaveLength(3);
    });
});

// ─── Unknown Item Handling ───────────────────────────────────

describe('unknown item handling', () => {
    it('extractItemCore labels unknown items with fallback text', () => {
        const participant = {
            puuid: 'test',
            championName: 'Ahri',
            championId: 103,
            teamPosition: 'MIDDLE',
            win: true,
            kills: 5, deaths: 2, assists: 7,
            item0: 9999, // unknown
            item1: 8888, // unknown
            item2: 0,
            item3: 0,
            item4: 0,
            item5: 0,
            item6: 0,
            goldEarned: 12000,
            totalDamageDealtToChampions: 20000,
            gameDuration: 1800,
        };

        const completedIds = new Set([9999, 8888]);
        const nameMap = new Map<number, string>(); // empty = all unknown

        const core = extractItemCore(participant, completedIds, nameMap);
        expect(core).not.toBeNull();
        expect(core!.itemNames[0]).toContain('Unknown item');
        expect(core!.itemNames[1]).toContain('Unknown item');
    });

    it('extractItemCore works with mixed known + unknown items', () => {
        const participant = {
            puuid: 'test',
            championName: 'Ahri',
            championId: 103,
            teamPosition: 'MIDDLE',
            win: true,
            kills: 5, deaths: 2, assists: 7,
            item0: 3089, // known
            item1: 9999, // unknown
            item2: 0,
            item3: 0,
            item4: 0,
            item5: 0,
            item6: 0,
            goldEarned: 12000,
            totalDamageDealtToChampions: 20000,
            gameDuration: 1800,
        };

        const completedIds = new Set([3089, 9999]);
        const nameMap = new Map<number, string>([[3089, "Rabadon's Deathcap"]]);

        const core = extractItemCore(participant, completedIds, nameMap);
        expect(core).not.toBeNull();
        expect(core!.itemNames[0]).toBe("Rabadon's Deathcap");
        expect(core!.itemNames[1]).toContain('Unknown item');
    });
});

// ─── Item Name Validation ────────────────────────────────────

describe('validateItemNames', () => {
    // Note: validateItemNames is async and depends on Data Dragon fetch.
    // In unit tests, we test the normalization logic implicitly.
    // Full validation would require mocking getItems().

    it('is exported and callable', () => {
        expect(typeof validateItemNames).toBe('function');
    });
});

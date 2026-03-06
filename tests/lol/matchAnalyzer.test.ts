/**
 * Match Analyzer Tests
 *
 * Tests for role filtering, item core extraction, and core aggregation.
 */

import { describe, it, expect } from 'vitest';
import {
    extractItemCore,
    filterMatchParticipant,
    filterByChampAnyRole,
    filterByRoleAnyChamp,
    aggregateCores,
    isCompletedItem,
    type MatchItemResult,
} from '../../src/lol/build/matchAnalyzer.js';
import { normalizeRole, MIN_GAME_DURATION } from '../../src/lol/build/types.js';
import type { MatchParticipant, MatchData } from '../../src/lol/api/endpoints.js';
import type { ItemData } from '../../src/lol/data/ddragon.js';

// ─── Role Mapping ────────────────────────────────────────────

describe('normalizeRole', () => {
    it('maps JUNGLE → jg', () => expect(normalizeRole('JUNGLE')).toBe('jg'));
    it('maps MIDDLE → mid', () => expect(normalizeRole('MIDDLE')).toBe('mid'));
    it('maps BOTTOM → bot', () => expect(normalizeRole('BOTTOM')).toBe('bot'));
    it('maps UTILITY → sup', () => expect(normalizeRole('UTILITY')).toBe('sup'));
    it('maps TOP → top', () => expect(normalizeRole('TOP')).toBe('top'));
    it('is case-insensitive', () => expect(normalizeRole('jungle')).toBe('jg'));
    it('passes through unknown values', () => expect(normalizeRole('FILL')).toBe('fill'));
});

// ─── Item Core Extraction ────────────────────────────────────

describe('extractItemCore', () => {
    const completedIds = new Set([3071, 6333, 3053, 3006, 3047]);
    const nameMap = new Map([
        [3071, 'Black Cleaver'],
        [6333, 'Trinity Force'],
        [3053, "Sterak's Gage"],
        [3006, "Berserker's Greaves"],
        [3047, 'Plated Steelcaps'],
    ]);

    const makeParticipant = (items: number[]): MatchParticipant => ({
        puuid: 'test-puuid',
        championName: 'Darius',
        championId: 122,
        teamPosition: 'TOP',
        win: true,
        kills: 5, deaths: 2, assists: 3,
        item0: items[0] ?? 0,
        item1: items[1] ?? 0,
        item2: items[2] ?? 0,
        item3: items[3] ?? 0,
        item4: items[4] ?? 0,
        item5: items[5] ?? 0,
        item6: 3364, // trinket
        goldEarned: 15000,
        totalDamageDealtToChampions: 25000,
        gameDuration: 1800,
    });

    it('extracts first 3 completed items in slot order', () => {
        const p = makeParticipant([3071, 6333, 3053, 3006, 0, 0]);
        const core = extractItemCore(p, completedIds, nameMap);

        expect(core).not.toBeNull();
        expect(core!.itemIds).toEqual([3071, 6333, 3053]);
        expect(core!.itemNames).toEqual(['Black Cleaver', 'Trinity Force', "Sterak's Gage"]);
    });

    it('extracts 2 items when only 2 completed', () => {
        const p = makeParticipant([3071, 1055, 6333, 0, 0, 0]); // 1055 = Doran's Blade (not completed)
        const core = extractItemCore(p, completedIds, nameMap);

        expect(core).not.toBeNull();
        expect(core!.itemIds).toEqual([3071, 6333]);
    });

    it('returns null when fewer than 2 completed items', () => {
        const p = makeParticipant([3071, 0, 0, 0, 0, 0]);
        const core = extractItemCore(p, completedIds, nameMap);

        expect(core).toBeNull();
    });

    it('skips empty slots (id 0)', () => {
        const p = makeParticipant([0, 3071, 0, 6333, 0, 3053]);
        const core = extractItemCore(p, completedIds, nameMap);

        expect(core!.itemIds).toEqual([3071, 6333, 3053]);
    });
});

// ─── isCompletedItem ─────────────────────────────────────────

describe('isCompletedItem', () => {
    it('returns true for a standard completed item', () => {
        const item: ItemData = {
            id: 3071, name: 'Black Cleaver',
            gold: { total: 3100, base: 950, purchasable: true },
            tags: ['Damage', 'Health'], from: ['3133', '3044'],
            depth: 3, description: '',
        };
        expect(isCompletedItem(item)).toBe(true);
    });

    it('returns false for a component', () => {
        const item: ItemData = {
            id: 3133, name: 'Caulfield\'s Warhammer',
            gold: { total: 1100, base: 400, purchasable: true },
            tags: ['Damage'], from: ['1036'], into: ['3071', '6333'],
            depth: 2, description: '',
        };
        expect(isCompletedItem(item)).toBe(false); // has "into"
    });

    it('returns false for a consumable', () => {
        const item: ItemData = {
            id: 2003, name: 'Health Potion',
            gold: { total: 50, base: 50, purchasable: true },
            tags: ['Consumable'], depth: 1, description: '',
        };
        expect(isCompletedItem(item)).toBe(false);
    });

    it('returns false for a base item with no components', () => {
        const item: ItemData = {
            id: 1036, name: 'Long Sword',
            gold: { total: 350, base: 350, purchasable: true },
            tags: ['Damage'], depth: 1, description: '',
        };
        expect(isCompletedItem(item)).toBe(false);
    });
});

// ─── Match Filtering ─────────────────────────────────────────

describe('filterMatchParticipant', () => {
    const makeMatch = (
        champName: string, position: string, duration: number, puuid = 'test-puuid',
    ): MatchData => ({
        metadata: { matchId: 'NA1_1234', participants: [puuid] },
        info: {
            gameVersion: '14.1', gameDuration: duration,
            gameMode: 'CLASSIC', queueId: 420,
            participants: [{
                puuid, championName: champName, championId: 103,
                teamPosition: position, win: true,
                kills: 5, deaths: 2, assists: 3,
                item0: 3071, item1: 6333, item2: 3053,
                item3: 0, item4: 0, item5: 0, item6: 3364,
                goldEarned: 15000, totalDamageDealtToChampions: 25000,
                gameDuration: duration,
            }],
        },
    });

    it('matches champion + role correctly', () => {
        const match = makeMatch('Ahri', 'MIDDLE', 1800);
        const result = filterMatchParticipant(match, 'test-puuid', 'Ahri', 'mid');

        expect(result).not.toBeNull();
        expect(result!.roleConfidence).toBe('exact');
    });

    it('rejects wrong champion', () => {
        const match = makeMatch('Jinx', 'BOTTOM', 1800);
        const result = filterMatchParticipant(match, 'test-puuid', 'Ahri', 'mid');

        expect(result).toBeNull();
    });

    it('rejects wrong role', () => {
        const match = makeMatch('Ahri', 'TOP', 1800);
        const result = filterMatchParticipant(match, 'test-puuid', 'Ahri', 'mid');

        expect(result).toBeNull();
    });

    it('filters out remakes (< 300s)', () => {
        const match = makeMatch('Ahri', 'MIDDLE', 180);
        const result = filterMatchParticipant(match, 'test-puuid', 'Ahri', 'mid');

        expect(result).toBeNull();
    });

    it('accepts empty teamPosition with heuristic confidence', () => {
        const match = makeMatch('Ahri', '', 1800);
        const result = filterMatchParticipant(match, 'test-puuid', 'Ahri', 'mid');

        expect(result).not.toBeNull();
        expect(result!.roleConfidence).toBe('heuristic');
    });
});

describe('filterByChampAnyRole', () => {
    it('matches champion regardless of role', () => {
        const match: MatchData = {
            metadata: { matchId: 'NA1_1234', participants: ['test-puuid'] },
            info: {
                gameVersion: '14.1', gameDuration: 1800,
                gameMode: 'CLASSIC', queueId: 420,
                participants: [{
                    puuid: 'test-puuid', championName: 'Ahri', championId: 103,
                    teamPosition: 'TOP', win: true,
                    kills: 5, deaths: 2, assists: 3,
                    item0: 3071, item1: 6333, item2: 3053,
                    item3: 0, item4: 0, item5: 0, item6: 3364,
                    goldEarned: 15000, totalDamageDealtToChampions: 25000,
                    gameDuration: 1800,
                }],
            },
        };

        const result = filterByChampAnyRole(match, 'test-puuid', 'Ahri');
        expect(result).not.toBeNull();
    });
});

// ─── Core Aggregation ────────────────────────────────────────

describe('aggregateCores', () => {
    it('groups identical cores and computes stats', () => {
        const results: MatchItemResult[] = [
            { core: { itemIds: [3071, 6333], itemNames: ['BC', 'TF'] }, win: true, recencyIndex: 0 },
            { core: { itemIds: [3071, 6333], itemNames: ['BC', 'TF'] }, win: true, recencyIndex: 1 },
            { core: { itemIds: [3071, 6333], itemNames: ['BC', 'TF'] }, win: false, recencyIndex: 2 },
            { core: { itemIds: [6333, 3053], itemNames: ['TF', 'SG'] }, win: true, recencyIndex: 3 },
        ];

        const cores = aggregateCores(results);

        expect(cores.length).toBe(2);
        // First core should be the more played one (3 games vs 1)
        expect(cores[0]!.games).toBe(3);
        expect(cores[0]!.wins).toBe(2);
        // Laplace-smoothed: (2+1)/(3+2) = 0.6
        expect(cores[0]!.smoothedWinrate).toBeCloseTo(0.6, 2);
    });

    it('handles single match', () => {
        const results: MatchItemResult[] = [
            { core: { itemIds: [3071, 6333], itemNames: ['BC', 'TF'] }, win: true, recencyIndex: 0 },
        ];

        const cores = aggregateCores(results);
        expect(cores.length).toBe(1);
        // Laplace: (1+1)/(1+2) ≈ 0.667
        expect(cores[0]!.smoothedWinrate).toBeCloseTo(0.667, 2);
    });

    it('returns empty for no matches', () => {
        const cores = aggregateCores([]);
        expect(cores).toEqual([]);
    });

    it('gives higher recency score to recent matches', () => {
        const results: MatchItemResult[] = [
            { core: { itemIds: [3071, 6333], itemNames: ['BC', 'TF'] }, win: true, recencyIndex: 0 },
            { core: { itemIds: [6333, 3053], itemNames: ['TF', 'SG'] }, win: true, recencyIndex: 20 },
        ];

        const cores = aggregateCores(results);
        const recentCore = cores.find(c => c.core.itemIds[0] === 3071);
        const oldCore = cores.find(c => c.core.itemIds[0] === 6333);

        expect(recentCore!.recencyScore).toBeGreaterThan(oldCore!.recencyScore);
    });

    it('sorts by composite score descending', () => {
        const results: MatchItemResult[] = [
            // Core A: 1 game, older
            { core: { itemIds: [1001], itemNames: ['A'] }, win: false, recencyIndex: 10 },
            // Core B: 5 games, recent, high WR
            { core: { itemIds: [2001], itemNames: ['B'] }, win: true, recencyIndex: 0 },
            { core: { itemIds: [2001], itemNames: ['B'] }, win: true, recencyIndex: 1 },
            { core: { itemIds: [2001], itemNames: ['B'] }, win: true, recencyIndex: 2 },
            { core: { itemIds: [2001], itemNames: ['B'] }, win: false, recencyIndex: 3 },
            { core: { itemIds: [2001], itemNames: ['B'] }, win: true, recencyIndex: 4 },
        ];

        const cores = aggregateCores(results);
        expect(cores[0]!.core.itemIds[0]).toBe(2001); // B should rank first
    });
});

/**
 * Build Merger Tests
 *
 * Tests for merging player history with enemy comp into ordered build paths.
 */

import { describe, it, expect } from 'vitest';
import { mergeBuildPath } from '../../src/lol/build/buildMerger.js';
import type { CoreStats } from '../../src/lol/build/types.js';
import type { CompProfile } from '../../src/lol/live/compInference.js';

// ─── Fixtures ────────────────────────────────────────────────

function makeCore(names: string[], games = 10, wins = 6): CoreStats {
    return {
        core: { itemIds: [1, 2, 3].slice(0, names.length), itemNames: names },
        games, wins,
        smoothedWinrate: (wins + 1) / (games + 2),
        recencyScore: 0.8,
        compositeScore: 0.7,
    };
}

function makeComp(overrides: Partial<CompProfile> = {}): CompProfile {
    return {
        healerCount: 0, assassinCount: 0, tankCount: 0,
        apCount: 0, adCount: 0, shielderCount: 0, hardCcCount: 0,
        pokeCount: 0, splitPushCount: 0,
        enemyChampionNames: [],
        ...overrides,
    };
}

// ─── Tests ───────────────────────────────────────────────────

describe('mergeBuildPath', () => {
    it('produces ordered steps: Start → First recall → Core items', () => {
        const core = makeCore(['Trinity Force', "Sterak's Gage", 'Dead Man\'s Plate']);
        const result = mergeBuildPath(core, null, null, 'top', 'A');

        expect(result.steps.length).toBeGreaterThanOrEqual(5);
        expect(result.steps[0]!.slot).toBe('Start');
        expect(result.steps[1]!.slot).toBe('First recall');
        expect(result.steps[2]!.slot).toBe('Core 1');
        expect(result.steps[2]!.itemName).toBe('Trinity Force');
        expect(result.steps[3]!.slot).toBe('Core 2');
        expect(result.steps[4]!.slot).toBe('Core 3');
    });

    it('recommends Mercury Treads when 3+ hard CC', () => {
        const comp = makeComp({ hardCcCount: 3 });
        const result = mergeBuildPath(makeCore(['Infinity Edge', 'Phantom Dancer']), null, comp, 'bot', 'A');

        expect(result.boots.name).toContain("Mercury's Treads");
        expect(result.boots.reason).toContain('CC');
    });

    it('recommends Plated Steelcaps when 3+ AD', () => {
        const comp = makeComp({ adCount: 3 });
        const result = mergeBuildPath(makeCore(['IE', 'PD']), null, comp, 'mid', 'A');

        expect(result.boots.name).toContain('Plated Steelcaps');
    });

    it('generates at most 2 pivot rules', () => {
        const comp = makeComp({
            healerCount: 3, assassinCount: 2, tankCount: 3,
            apCount: 4, shielderCount: 2,
        });
        const result = mergeBuildPath(makeCore(['IE', 'PD']), null, comp, 'bot', 'A');

        expect(result.pivots.length).toBeLessThanOrEqual(2);
    });

    it('prioritizes anti-heal over %pen', () => {
        const comp = makeComp({ healerCount: 2, tankCount: 2 });
        const result = mergeBuildPath(makeCore(['IE', 'PD']), null, comp, 'bot', 'A');

        expect(result.pivots.length).toBe(2);
        // Anti-heal should be first
        expect(result.pivots[0]!.action).toContain('Grievous');
    });

    it('provides alternate path when confidence is low', () => {
        const best = makeCore(['IE', 'PD'], 3, 2); // low games
        const alt = makeCore(['Kraken', 'LDR'], 4, 2);
        const result = mergeBuildPath(best, alt, null, 'bot', 'B');

        expect(result.alternatePath).not.toBeNull();
        expect(result.alternatePath).toEqual(['Kraken', 'LDR']);
    });

    it('no alternate path when tier A with enough games', () => {
        const best = makeCore(['IE', 'PD'], 12, 8);
        const alt = makeCore(['Kraken', 'LDR'], 5, 3);
        const result = mergeBuildPath(best, alt, null, 'bot', 'A');

        expect(result.alternatePath).toBeNull();
    });

    it('handles null bestCore gracefully', () => {
        const result = mergeBuildPath(null, null, null, 'mid', 'C');

        expect(result.steps.length).toBeGreaterThanOrEqual(2); // Start + First recall
        expect(result.steps[0]!.slot).toBe('Start');
    });

    it('assigns correct starter for each role', () => {
        for (const role of ['top', 'jg', 'mid', 'bot', 'sup']) {
            const result = mergeBuildPath(null, null, null, role, 'A');
            expect(result.steps[0]!.slot).toBe('Start');
            expect(result.steps[0]!.itemName.length).toBeGreaterThan(0);
        }
    });
});

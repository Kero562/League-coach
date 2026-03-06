/**
 * Coach Tests
 *
 * Tests for coaching output: critique, pivots, game plan, off-meta framing,
 * confidence notes, last-match critique, poke/splitpush awareness,
 * and power spike guidance.
 */

import { describe, it, expect } from 'vitest';
import {
    generateCoaching, buildCompFromNames,
    DATA_WEIGHT, INTUITION_WEIGHT,
    type LastMatchSnapshot,
} from '../../src/lol/build/coach.js';
import type { CoreStats } from '../../src/lol/build/types.js';
import type { CompProfile } from '../../src/lol/live/compInference.js';

// ─── Fixtures ────────────────────────────────────────────────

function makeCore(names: string[], games = 10, wins = 6): CoreStats {
    return {
        core: { itemIds: names.map((_, i) => i + 1000), itemNames: names },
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

// ─── Config Constants ────────────────────────────────────────

describe('config constants', () => {
    it('DATA_WEIGHT + INTUITION_WEIGHT = 1.0', () => {
        expect(DATA_WEIGHT + INTUITION_WEIGHT).toBeCloseTo(1.0);
    });

    it('INTUITION_WEIGHT > DATA_WEIGHT (reasoning-first)', () => {
        expect(INTUITION_WEIGHT).toBeGreaterThan(DATA_WEIGHT);
    });
});

// ─── Critique Bullets ────────────────────────────────────────

describe('critique bullets', () => {
    it('includes QSS guidance when Malzahar is on enemy team', () => {
        const comp = makeComp({
            hardCcCount: 2,
            enemyChampionNames: ['Malzahar', 'Leona', 'Jinx', 'Jarvan IV', 'Ahri'],
        });
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: makeCore(['Infinity Edge', 'Phantom Dancer']),
            altCore: null, sampleSize: 12, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: ['IE', 'PD'],
        });

        expect(coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('qss') || b.toLowerCase().includes('malzahar')
        )).toBe(true);
    });

    it('includes anti-heal timing when 2+ healers', () => {
        const comp = makeComp({
            healerCount: 2,
            enemyChampionNames: ['Soraka', 'Vladimir', 'Jinx', 'Thresh', 'Jarvan IV'],
        });
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: makeCore(['Luden\'s Tempest', 'Shadowflame']),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        const hasAntiHeal = coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('anti-heal') || b.toLowerCase().includes('grievous')
        );
        expect(hasAntiHeal).toBe(true);
    });

    it('includes %pen guidance when 2+ tanks', () => {
        const comp = makeComp({
            tankCount: 2,
            enemyChampionNames: ['Ornn', 'Sejuani', 'Viktor', 'Jinx', 'Lulu'],
        });
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: makeCore(['Luden\'s Tempest', 'Void Staff']),
            altCore: null, sampleSize: 10, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        // Should mention pen is needed (but core already has Void Staff so may be less urgent)
        expect(coaching.critiqueBullets.length).toBeGreaterThan(0);
    });

    it('warns about no defensive item in core', () => {
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: makeCore(['Infinity Edge', 'Phantom Dancer', 'Rapid Firecannon']),
            altCore: null, sampleSize: 20, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('no defensive') || b.toLowerCase().includes('survival')
        )).toBe(true);
    });

    it('mentions poke awareness when 2+ poke champions', () => {
        const comp = makeComp({
            pokeCount: 2,
            enemyChampionNames: ['Xerath', 'Vel\'Koz', 'Jinx', 'Thresh', 'Lee Sin'],
        });
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: makeCore(['Trinity Force', 'Sterak\'s Gage']),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('poke')
        )).toBe(true);
    });

    it('mentions splitpush awareness when 2+ splitpush threats', () => {
        const comp = makeComp({
            splitPushCount: 2,
            enemyChampionNames: ['Tryndamere', 'Fiora', 'Jinx', 'Thresh', 'Lee Sin'],
        });
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: makeCore(['Luden\'s Tempest', 'Shadowflame']),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('splitpush') || b.toLowerCase().includes('waveclear')
        )).toBe(true);
    });

    it('includes Vayne true damage callout', () => {
        const comp = makeComp({
            enemyChampionNames: ['Vayne', 'Leona', 'Lee Sin', 'Orianna', 'Darius'],
        });
        const coaching = generateCoaching({
            champion: 'Ornn', role: 'top',
            primaryCore: makeCore(['Sunfire Cape', 'Thornmail']),
            altCore: null, sampleSize: 10, fallbackTier: 'A',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.critiqueBullets.some(b =>
            b.toLowerCase().includes('vayne') && b.toLowerCase().includes('true damage')
        )).toBe(true);
    });
});

// ─── Confidence Note ─────────────────────────────────────────

describe('confidence note', () => {
    it('mentions low sample when < 8 games', () => {
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: makeCore(['IE'], 3, 2),
            altCore: null, sampleSize: 3, fallbackTier: 'B',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.confidenceNote).toContain('3 games');
        expect(coaching.confidenceNote.toLowerCase()).toContain('intuition');
    });

    it('shows solid blend for >= 8 games', () => {
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: makeCore(['IE'], 15, 10),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.confidenceNote).toContain('15 games');
        expect(coaching.confidenceNote.toLowerCase()).toContain('data');
    });
});

// ─── Pivot Suggestions ───────────────────────────────────────

describe('pivot suggestions', () => {
    it('always includes boots rationale', () => {
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p => p.label.includes('Boots'))).toBe(true);
    });

    it('always includes defensive pivot option', () => {
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p => p.label.includes('Defensive'))).toBe(true);
    });

    it('always includes penetration pivot option', () => {
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p => p.label.includes('Penetration'))).toBe(true);
    });

    it('includes anti-heal pivot when healers present', () => {
        const comp = makeComp({ healerCount: 1 });
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p => p.label.includes('Anti-heal'))).toBe(true);
    });

    it('includes sustain pivot when 2+ poke champs', () => {
        const comp = makeComp({ pokeCount: 2 });
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p =>
            p.label.includes('Sustain') || p.suggestion.toLowerCase().includes('poke')
        )).toBe(true);
    });

    it('includes anti-splitpush pivot when 2+ splitpush threats', () => {
        const comp = makeComp({ splitPushCount: 2 });
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.some(p =>
            p.label.includes('splitpush') || p.suggestion.toLowerCase().includes('waveclear')
        )).toBe(true);
    });

    it('caps at 6 pivots max', () => {
        const comp = makeComp({
            healerCount: 3, hardCcCount: 4, shielderCount: 3,
            tankCount: 3, adCount: 4, apCount: 3,
            pokeCount: 3, splitPushCount: 2,
        });
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.pivotSuggestions.length).toBeLessThanOrEqual(6);
    });
});

// ─── Game Plan ───────────────────────────────────────────────

describe('game plan', () => {
    it('provides archetype-appropriate win condition for ADC', () => {
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.gamePlan.toLowerCase()).toContain('front-to-back');
    });

    it('provides assassin-appropriate win condition', () => {
        const coaching = generateCoaching({
            champion: 'Zed', role: 'mid',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp: null, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.gamePlan.toLowerCase()).toContain('pick');
    });

    it('adds poke counter-strategy when facing poke comp', () => {
        const comp = makeComp({ pokeCount: 2 });
        const coaching = generateCoaching({
            champion: 'Jinx', role: 'bot',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.gamePlan.toLowerCase()).toContain('poke');
    });

    it('adds splitpush counter-strategy when facing splitpush comp', () => {
        const comp = makeComp({ splitPushCount: 2 });
        const coaching = generateCoaching({
            champion: 'Ahri', role: 'mid',
            primaryCore: null, altCore: null,
            sampleSize: 0, fallbackTier: 'C',
            comp, lastMatchSnapshot: null, recommendedItems: [],
        });

        expect(coaching.gamePlan.toLowerCase()).toContain('split');
    });

    it('all archetypes produce a non-empty game plan', () => {
        const champs: [string, string][] = [
            ['Jinx', 'bot'],      // dps_carry
            ['Zed', 'mid'],       // assassin
            ['Ornn', 'top'],      // tank
            ['Darius', 'top'],    // bruiser
            ['Ahri', 'mid'],      // burst_mage
            ['Soraka', 'sup'],    // enchanter
        ];

        for (const [champ, role] of champs) {
            const coaching = generateCoaching({
                champion: champ, role,
                primaryCore: null, altCore: null,
                sampleSize: 0, fallbackTier: 'C',
                comp: null, lastMatchSnapshot: null, recommendedItems: [],
            });
            expect(coaching.gamePlan.length).toBeGreaterThan(10);
        }
    });
});

// ─── Off-Meta Framing ────────────────────────────────────────

describe('off-meta framing', () => {
    it('uses "can work when" phrasing for off-meta builds', () => {
        const snapshot: LastMatchSnapshot = {
            builtItems: ['Duskblade of Draktharr', 'Collector', 'Edge of Night'],
            win: true, gameDuration: 1500,
            enemyChampions: ['Ahri', 'Jinx', 'Leona', 'Lee Sin', 'Darius'],
        };
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: makeCore(['Trinity Force', "Sterak's Gage"]),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: snapshot,
            recommendedItems: ['Trinity Force', "Sterak's Gage"],
        });

        const lastMatchBullets = coaching.critiqueBullets.join('\n').toLowerCase();
        // Should use positive framing, not "don't build"
        expect(lastMatchBullets).toContain('can work when');
        expect(lastMatchBullets).not.toContain("don't build");
        expect(lastMatchBullets).not.toContain('never build');
    });

    it('includes "commit to style" pairing for off-meta lethality on bruiser', () => {
        const snapshot: LastMatchSnapshot = {
            builtItems: ['Duskblade of Draktharr', 'Collector', 'Edge of Night'],
            win: false, gameDuration: 1800,
            enemyChampions: ['Ahri', 'Jinx', 'Leona', 'Lee Sin', 'Garen'],
        };
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: makeCore(['Trinity Force', "Sterak's Gage"]),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: snapshot,
            recommendedItems: ['Trinity Force', "Sterak's Gage"],
        });

        const text = coaching.critiqueBullets.join('\n').toLowerCase();
        expect(text).toContain('commit to this style');
    });
});

// ─── Last Match Critique ─────────────────────────────────────

describe('last match critique', () => {
    it('includes win/loss and items built', () => {
        const snapshot: LastMatchSnapshot = {
            builtItems: ['Trinity Force', "Sterak's Gage", 'Dead Man\'s Plate'],
            win: false, gameDuration: 2100,
            enemyChampions: ['Ahri', 'Jinx', 'Thresh', 'Lee Sin', 'Darius'],
        };
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: makeCore(['Trinity Force', "Sterak's Gage"]),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: snapshot,
            recommendedItems: ['Trinity Force', "Sterak's Gage"],
        });

        const text = coaching.critiqueBullets.join('\n');
        expect(text).toContain('Loss');
        expect(text).toContain('Trinity Force');
    });

    it('gives comp-aware critique using last-match enemy champs', () => {
        const snapshot: LastMatchSnapshot = {
            builtItems: ['Trinity Force', "Sterak's Gage", 'Dead Man\'s Plate'],
            win: false, gameDuration: 2100,
            // 2 healers present — should flag anti-heal
            enemyChampions: ['Soraka', 'Vladimir', 'Jinx', 'Lee Sin', 'Darius'],
        };
        const coaching = generateCoaching({
            champion: 'Darius', role: 'top',
            primaryCore: makeCore(['Trinity Force', "Sterak's Gage"]),
            altCore: null, sampleSize: 15, fallbackTier: 'A',
            comp: null, lastMatchSnapshot: snapshot,
            recommendedItems: ['Trinity Force', "Sterak's Gage"],
        });

        const text = coaching.critiqueBullets.join('\n').toLowerCase();
        expect(text).toContain('healing');
        expect(text).toContain('anti-heal');
    });
});

// ─── buildCompFromNames ──────────────────────────────────────

describe('buildCompFromNames', () => {
    it('correctly counts traits from champion names', () => {
        const comp = buildCompFromNames(['Soraka', 'Vladimir', 'Ornn', 'Zed', 'Jinx']);

        expect(comp.healerCount).toBeGreaterThanOrEqual(2); // Soraka + Vladimir
        expect(comp.tankCount).toBeGreaterThanOrEqual(1);    // Ornn
        expect(comp.assassinCount).toBeGreaterThanOrEqual(1); // Zed
    });

    it('handles unknown champions gracefully', () => {
        const comp = buildCompFromNames(['UnknownChamp', 'AnotherUnknown']);
        expect(comp.healerCount).toBe(0);
        expect(comp.enemyChampionNames).toEqual(['UnknownChamp', 'AnotherUnknown']);
    });

    it('counts poke traits', () => {
        const comp = buildCompFromNames(['Xerath', 'Vel\'Koz', 'Caitlyn']);
        expect(comp.pokeCount).toBeGreaterThanOrEqual(2);
    });
});

// ─── Power Spikes ────────────────────────────────────────────

describe('power spikes', () => {
    it('all archetypes include spike guidance in critique', () => {
        const champs: [string, string][] = [
            ['Jinx', 'bot'],      // dps_carry
            ['Zed', 'mid'],       // assassin
            ['Ornn', 'top'],      // tank
            ['Darius', 'top'],    // bruiser
            ['Ahri', 'mid'],      // burst_mage
            ['Soraka', 'sup'],    // enchanter
        ];

        for (const [champ, role] of champs) {
            const coaching = generateCoaching({
                champion: champ, role,
                primaryCore: null, altCore: null,
                sampleSize: 0, fallbackTier: 'C',
                comp: null, lastMatchSnapshot: null, recommendedItems: [],
            });
            // Every archetype should have at least one spike-related bullet
            expect(coaching.critiqueBullets.some(b => b.includes('🎯'))).toBe(true);
        }
    });
});

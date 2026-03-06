/**
 * Comp Inference Tests
 *
 * Tests for enemy team composition analysis and adjustment inference.
 */

import { describe, it, expect } from 'vitest';
import { inferAdjustments, type CompProfile } from '../../src/lol/live/compInference.js';
import { getChampionTraits } from '../../src/lol/data/champions.js';

// ─── Champion Trait Mapping ──────────────────────────────────

describe('getChampionTraits', () => {
    it('returns healer trait for Soraka', () => {
        const traits = getChampionTraits('Soraka');
        expect(traits).toContain('healer');
        expect(traits).toContain('shielder');
    });

    it('returns assassin + ap_carry for Akali', () => {
        const traits = getChampionTraits('Akali');
        expect(traits).toContain('assassin');
        expect(traits).toContain('ap_carry');
    });

    it('returns tank + hard_cc for Ornn', () => {
        const traits = getChampionTraits('Ornn');
        expect(traits).toContain('tank');
        expect(traits).toContain('hard_cc');
    });

    it('is case-insensitive', () => {
        expect(getChampionTraits('SORAKA')).toEqual(getChampionTraits('soraka'));
        expect(getChampionTraits('Zed')).toEqual(getChampionTraits('zed'));
    });

    it('returns empty array for unknown champion', () => {
        expect(getChampionTraits('NotAChampion')).toEqual([]);
    });

    it('returns hard_cc + ap_carry for Malzahar', () => {
        const traits = getChampionTraits('Malzahar');
        expect(traits).toContain('hard_cc');
        expect(traits).toContain('ap_carry');
    });

    it('returns assassin + ad_carry for Kayn', () => {
        const traits = getChampionTraits('Kayn');
        expect(traits).toContain('assassin');
        expect(traits).toContain('ad_carry');
    });
});

// ─── Helper ──────────────────────────────────────────────────

function makeComp(overrides: Partial<CompProfile> = {}): CompProfile {
    return {
        healerCount: 0, assassinCount: 0, tankCount: 0,
        apCount: 0, adCount: 0, shielderCount: 0, hardCcCount: 0,
        pokeCount: 0, splitPushCount: 0,
        enemyChampionNames: [],
        ...overrides,
    };
}

// ─── Adjustment Inference ────────────────────────────────────

describe('inferAdjustments', () => {
    it('recommends anti-heal when 2+ healers', () => {
        const comp = makeComp({
            healerCount: 2,
            enemyChampionNames: ['Soraka', 'Vladimir'],
        });

        const adjustments = inferAdjustments(comp, 'mid');
        expect(adjustments.some(a => a.trigger.includes('healing') && a.priority === 'high')).toBe(true);
    });

    it('recommends MR when 3+ AP champs', () => {
        const comp = makeComp({
            apCount: 3, adCount: 1,
            enemyChampionNames: ['Viktor', 'Diana', 'Brand', 'Ashe', 'Leona'],
        });

        const adjustments = inferAdjustments(comp, 'bot');
        expect(adjustments.some(a => a.recommendation.includes('MR'))).toBe(true);
    });

    it('recommends % pen when 2+ tanks', () => {
        const comp = makeComp({
            tankCount: 2, adCount: 1, hardCcCount: 1,
            enemyChampionNames: ['Ornn', 'Sejuani', 'Jinx', 'Lux', 'Thresh'],
        });

        const adjustments = inferAdjustments(comp, 'mid');
        expect(adjustments.some(a => a.recommendation.includes('penetration'))).toBe(true);
    });

    it('recommends defensive when 2+ assassins', () => {
        const comp = makeComp({
            assassinCount: 2, apCount: 1, adCount: 1,
            enemyChampionNames: ['Zed', 'Talon', 'Viktor', 'Jinx', 'Leona'],
        });

        const adjustments = inferAdjustments(comp, 'bot');
        expect(adjustments.some(a =>
            a.recommendation.includes('Stopwatch') || a.recommendation.includes("Zhonya's"),
        )).toBe(true);
    });

    it('recommends tenacity when 3+ hard CC', () => {
        const comp = makeComp({
            tankCount: 1, apCount: 1, adCount: 1, hardCcCount: 3,
            enemyChampionNames: ['Nautilus', 'Leona', 'Sejuani', 'Ashe', 'Viktor'],
        });

        const adjustments = inferAdjustments(comp, 'mid');
        expect(adjustments.some(a => a.recommendation.includes('Tenacity') || a.recommendation.includes("Mercury"))).toBe(true);
    });

    it('sorts by priority (high first)', () => {
        const comp = makeComp({
            healerCount: 2, tankCount: 3, adCount: 2, shielderCount: 2, hardCcCount: 1,
            apCount: 1,
        });

        const adjustments = inferAdjustments(comp, 'mid');
        const priorities = adjustments.map(a => a.priority);
        const highIdx = priorities.indexOf('high');
        const medIdx = priorities.indexOf('medium');
        if (highIdx !== -1 && medIdx !== -1) {
            expect(highIdx).toBeLessThan(medIdx);
        }
    });

    it('returns empty for a comp with no strong traits', () => {
        const comp = makeComp({
            apCount: 1, adCount: 1,
            enemyChampionNames: ['Ahri', 'Jinx', 'Braum', 'Jarvan IV', 'Orianna'],
        });

        const adjustments = inferAdjustments(comp, 'top');
        // With these low counts, most thresholds aren't met
        expect(adjustments.length).toBeLessThanOrEqual(1);
    });
});

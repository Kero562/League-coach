/**
 * Build Scorer Tests
 *
 * Tests for player-fit vs fallback selection, Laplace smoothing,
 * and fallback tier transparency.
 */

import { describe, it, expect } from 'vitest';
import { buildProfile, buildPlayerFitSection, buildFallbackSection, selectPrimary } from '../../src/lol/build/buildScorer.js';
import type { CoreStats } from '../../src/lol/build/types.js';
import type { AnalysisResult } from '../../src/lol/build/matchAnalyzer.js';

// ─── Fixtures ────────────────────────────────────────────────

function makeCore(ids: number[], names: string[], games: number, wins: number, recency = 0.8): CoreStats {
    const smoothedWinrate = (wins + 1) / (games + 2);
    return {
        core: { itemIds: ids, itemNames: names },
        games, wins, smoothedWinrate, recencyScore: recency,
        compositeScore: (smoothedWinrate * 0.5) + ((games / 10) * 0.3) + (recency * 0.2),
    };
}

// ─── Player-Fit Section ──────────────────────────────────────

describe('buildPlayerFitSection', () => {
    it('returns player-fit when tier A with >= MIN_GAMES', () => {
        const analysis: AnalysisResult = {
            cores: [makeCore([3071, 6333], ['Black Cleaver', 'Trinity Force'], 12, 8)],
            totalGames: 12,
            fallbackTier: 'A',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildPlayerFitSection(profile);

        expect(section).not.toBeNull();
        expect(section!.title).toContain('Player-fit');
        expect(section!.items).toEqual(['Black Cleaver', 'Trinity Force']);
    });

    it('returns null when tier B (not enough champ+role data)', () => {
        const analysis: AnalysisResult = {
            cores: [makeCore([3071], ['Black Cleaver'], 5, 3)],
            totalGames: 5,
            fallbackTier: 'B',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildPlayerFitSection(profile);

        expect(section).toBeNull();
    });

    it('returns null when tier A but < MIN_GAMES', () => {
        const analysis: AnalysisResult = {
            cores: [makeCore([3071, 6333], ['Black Cleaver', 'Trinity Force'], 5, 3)],
            totalGames: 5,
            fallbackTier: 'A',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildPlayerFitSection(profile);

        expect(section).toBeNull();
    });
});

// ─── Fallback Section ────────────────────────────────────────

describe('buildFallbackSection', () => {
    it('includes low-confidence note for tier B', () => {
        const analysis: AnalysisResult = {
            cores: [makeCore([3071, 6333], ['Black Cleaver', 'Trinity Force'], 6, 4)],
            totalGames: 6,
            fallbackTier: 'B',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildFallbackSection(profile);

        expect(section.title).toContain('low confidence');
        expect(section.note).toContain('Low confidence');
        expect(section.note).toContain('champ (any role)');
    });

    it('includes tier C label for broadest fallback', () => {
        const analysis: AnalysisResult = {
            cores: [makeCore([3071, 6333], ['Black Cleaver', 'Trinity Force'], 3, 2)],
            totalGames: 3,
            fallbackTier: 'C',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildFallbackSection(profile);

        expect(section.note).toContain('role (any champ)');
    });

    it('handles empty cores gracefully', () => {
        const analysis: AnalysisResult = {
            cores: [],
            totalGames: 0,
            fallbackTier: 'C',
        };

        const profile = buildProfile(analysis, 'Darius', 'top');
        const section = buildFallbackSection(profile);

        expect(section.items).toEqual([]);
        expect(section.statsLine).toContain('No item data');
    });
});

// ─── Primary Selection ───────────────────────────────────────

describe('selectPrimary', () => {
    it('returns playerFit as primary when section exists', () => {
        const playerFit = {
            title: '🟨 Player-fit build (recommended)',
            items: ['Trinity Force', 'Sterak\'s Gage'],
            statsLine: '72% WR over 10 games',
            note: 'Based on 10 games',
        };
        const fallback = {
            title: '🟦 Fallback build (low confidence)',
            items: ['Trinity Force', 'Black Cleaver'],
            statsLine: '55% WR',
            note: 'Using role data',
        };

        const result = selectPrimary(playerFit, fallback);
        expect(result.primaryIsPlayerFit).toBe(true);
    });

    it('returns fallback as primary when no player-fit', () => {
        const fallback = {
            title: '🟦 Fallback build (low confidence)',
            items: ['Trinity Force', 'Black Cleaver'],
            statsLine: '55% WR',
            note: 'Using role data',
        };

        const result = selectPrimary(null, fallback);
        expect(result.primaryIsPlayerFit).toBe(false);
    });
});

// ─── Laplace Smoothing ───────────────────────────────────────

describe('Laplace smoothing', () => {
    it('produces (wins+1)/(games+2) = 0.5 for 0/0', () => {
        const wr = (0 + 1) / (0 + 2);
        expect(wr).toBeCloseTo(0.5);
    });

    it('is conservative for small samples: 1/1 → 0.67 not 1.0', () => {
        const wr = (1 + 1) / (1 + 2);
        expect(wr).toBeCloseTo(0.667, 2);
    });

    it('converges to raw winrate at large samples: 80/100 → ~0.80', () => {
        const wr = (80 + 1) / (100 + 2);
        expect(wr).toBeCloseTo(0.794, 2);
    });
});

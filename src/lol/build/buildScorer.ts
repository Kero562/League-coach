/**
 * Build Scorer
 *
 * Decides between player-fit and fallback builds.
 * Uses Laplace-smoothed winrate and composite scoring.
 */

import type { CoreStats, PlayerBuildProfile, BuildSection } from './types.js';
import { MIN_GAMES } from './types.js';
import type { AnalysisResult } from './matchAnalyzer.js';

// ─── Profile Construction ────────────────────────────────────

/**
 * Build a PlayerBuildProfile from analysis results.
 */
export function buildProfile(
    analysis: AnalysisResult,
    champion: string,
    role: string,
): PlayerBuildProfile {
    return {
        cores: analysis.cores,
        totalGames: analysis.totalGames,
        champion,
        role,
        fallbackTier: analysis.fallbackTier,
    };
}

// ─── Section Builders ────────────────────────────────────────

function tierLabel(tier: 'A' | 'B' | 'C'): string {
    switch (tier) {
        case 'A': return 'champ + role';
        case 'B': return 'champ (any role)';
        case 'C': return 'role (any champ)';
    }
}

function formatCore(core: CoreStats): string {
    const items = core.core.itemNames.join(' → ');
    const wr = (core.smoothedWinrate * 100).toFixed(0);
    return `${items}\n  ↳ ${wr}% smoothed WR · ${core.wins}W/${core.games - core.wins}L over ${core.games} games`;
}

/**
 * Build Section A: Player-fit build.
 * Returns null if not enough data on champ+role specifically (tier A).
 */
export function buildPlayerFitSection(profile: PlayerBuildProfile): BuildSection | null {
    // Only offer player-fit if we have tier A data with enough games
    if (profile.fallbackTier !== 'A') return null;
    if (profile.totalGames < MIN_GAMES) return null;
    if (profile.cores.length === 0) return null;

    const best = profile.cores[0]!;
    const alt = profile.cores[1];

    let statsLine = formatCore(best);
    if (alt && alt.games >= 3) {
        statsLine += `\n\n**Alt core:** ${formatCore(alt)}`;
    }

    return {
        title: '🟨 Player-fit build (recommended)',
        items: best.core.itemNames,
        statsLine,
        note: `Based on your last ${profile.totalGames} games on ${profile.champion} ${profile.role} · ${tierLabel(profile.fallbackTier)}`,
    };
}

/**
 * Build Section B: Fallback build.
 * Always provided. Transparent about confidence tier.
 */
export function buildFallbackSection(profile: PlayerBuildProfile): BuildSection {
    if (profile.cores.length === 0) {
        return {
            title: '🟦 Fallback build (low confidence)',
            items: [],
            statsLine: 'No item data available from recent matches.',
            note: `Could not find enough match data. Try playing more games on ${profile.champion} ${profile.role}.`,
        };
    }

    const best = profile.cores[0]!;
    const alt = profile.cores[1];

    let statsLine = formatCore(best);
    if (alt && alt.games >= 2) {
        statsLine += `\n\n**Alt core:** ${formatCore(alt)}`;
    }

    const confidenceNote = profile.fallbackTier === 'A'
        ? `Based on ${profile.totalGames} games · ${tierLabel(profile.fallbackTier)}`
        : `⚠️ Low confidence — using ${tierLabel(profile.fallbackTier)} data (${profile.totalGames} games). Play more ${profile.champion} ${profile.role} for better recommendations.`;

    return {
        title: '🟦 Fallback build (low confidence)',
        items: best.core.itemNames,
        statsLine,
        note: confidenceNote,
    };
}

/**
 * Select whether player-fit or fallback is the primary recommendation.
 */
export function selectPrimary(
    playerFit: BuildSection | null,
    fallback: BuildSection,
): { primaryIsPlayerFit: boolean } {
    if (!playerFit) return { primaryIsPlayerFit: false };

    // Player-fit is primary if it exists (implies tier A + enough games)
    return { primaryIsPlayerFit: true };
}

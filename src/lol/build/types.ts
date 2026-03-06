/**
 * Build Recommendation Types
 *
 * Core types for the item build scoring and recommendation system.
 */

// ─── Item Core ───────────────────────────────────────────────
/** An ordered sequence of 2–3 completed item IDs representing a "core build" */
export interface ItemCore {
    /** Ordered item IDs (first completed items bought in the match) */
    itemIds: number[];
    /** Human-readable item names in the same order */
    itemNames: string[];
}

/** Stats for a particular core build */
export interface CoreStats {
    core: ItemCore;
    games: number;
    wins: number;
    /** Laplace-smoothed winrate: (wins + 1) / (games + 2) */
    smoothedWinrate: number;
    /** Normalized 0–1, higher = more recent matches used this core */
    recencyScore: number;
    /** Composite ranking score */
    compositeScore: number;
}

// ─── Player Build Profile ────────────────────────────────────
export interface PlayerBuildProfile {
    /** Ranked core builds, best first */
    cores: CoreStats[];
    /** Total qualifying matches analyzed */
    totalGames: number;
    /** What champion+role combo was queried */
    champion: string;
    role: string;
    /** Fallback tier used (A = champ+role, B = champ any-role, C = role any-champ) */
    fallbackTier: 'A' | 'B' | 'C';
}

// ─── Build Recommendation ────────────────────────────────────
export interface BuildSection {
    /** Display title */
    title: string;
    /** Core item names, ordered */
    items: string[];
    /** e.g. "62% WR over 13 games" */
    statsLine: string;
    /** Confidence/caveats note */
    note: string;
}

export interface LiveAdjustment {
    trigger: string;
    recommendation: string;
    priority: 'high' | 'medium' | 'low';
}

// ─── Live Match Build (merged output) ────────────────────────
export interface BuildStep {
    slot: string;    // "Start", "First recall", "Core 1", "Core 2", "Core 3", "Situational"
    itemName: string;
    reason?: string;
}

export interface PivotRule {
    condition: string;   // e.g. "If enemy has 2+ healers"
    action: string;      // e.g. "Swap Core 2 for Morellonomicon"
}

export interface LiveMatchBuild {
    /** Ordered build steps */
    steps: BuildStep[];
    /** Boots choice with reason */
    boots: { name: string; reason: string };
    /** Conditional pivot rules (max 2) */
    pivots: PivotRule[];
    /** Alternate path (only if confidence low) */
    alternatePath: string[] | null;
}

export interface BuildResult {
    /** Whether this is a live match or last-match result */
    isLive: boolean;
    /** Whether champion/role were auto-detected */
    autoDetected: boolean;

    championName: string;
    championIcon: string; // URL
    role: string;
    roleSource: 'live' | 'history' | 'option' | 'auto';
    patch: string;

    // ── Live match mode ──────────────────────────────────
    /** Merged build path for current match (null if not live) */
    liveBuild: LiveMatchBuild | null;
    /** Enemy team info (null if not live) */
    enemyTeam: {
        champions: string[];
        adjustments: LiveAdjustment[];
    } | null;

    // ── Shared / fallback ────────────────────────────────
    /** Player-fit section (may be null) */
    playerFit: BuildSection | null;
    /** Fallback build */
    fallback: BuildSection;

    /** Which was recommended as primary */
    primaryIsPlayerFit: boolean;
    /** Total matches analyzed */
    sampleSize: number;
    /** Fallback tier indicator */
    fallbackTier: 'A' | 'B' | 'C';
    /** Live game ID for caching (null if not in game) */
    liveGameId: number | null;

    // ── Coaching ──────────────────────────────────────────
    /** Coaching output (always present) */
    coaching: {
        critiqueBullets: string[];
        pivotSuggestions: { label: string; suggestion: string }[];
        gamePlan: string;
        confidenceNote: string;
    } | null;

    /** Last match item snapshot for critique (not-in-game mode only) */
    lastMatchItems: string[] | null;

    /** Footer note when recent patch item changes detected (UX only) */
    patchChangeNote: string | null;
}

// ─── Constants ───────────────────────────────────────────────
/** Minimum games on champ+role before player-fit is offered */
export const MIN_GAMES = 8;
/** Default number of recent matches to pull */
export const DEFAULT_MATCH_COUNT = 50;
/** Minimum game duration to exclude remakes (seconds) */
export const MIN_GAME_DURATION = 300;

// ─── Role Mapping ────────────────────────────────────────────
/** Map Riot's teamPosition values to our short role names */
export const POSITION_TO_ROLE: Record<string, string> = {
    TOP: 'top',
    JUNGLE: 'jg',
    MIDDLE: 'mid',
    BOTTOM: 'bot',
    UTILITY: 'sup',
};

export function normalizeRole(teamPosition: string): string {
    return POSITION_TO_ROLE[teamPosition.toUpperCase()] ?? teamPosition.toLowerCase();
}

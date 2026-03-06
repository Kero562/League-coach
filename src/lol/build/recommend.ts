/**
 * Build Recommendation Orchestrator — LIVE-MATCH-FIRST
 *
 * Flow:
 * 1. Resolve player PUUID
 * 2. Try Spectator current-game
 *    - In game: auto-detect champ/role from live match, analyze enemy comp,
 *      merge with player history into a single build path
 *    - Not in game: fetch most recent match, derive champ/role, run normal scoring
 * 3. Cache results (keyed by gameId+puuid if live, matchId+puuid if not)
 */

import { getAccountByRiotId, getActiveGame, getMatchIds, getMatch } from '../api/endpoints.js';
import { resolveChampion, getLatestVersion, championIconUrl, getChampionsByKey, refreshIfPatchChanged } from '../data/ddragon.js';
import { analyzeEnemyComp, inferAdjustments } from '../live/compInference.js';
import { analyzePlayerBuilds } from './matchAnalyzer.js';
import { buildProfile, buildPlayerFitSection, buildFallbackSection, selectPrimary } from './buildScorer.js';
import { mergeBuildPath } from './buildMerger.js';
import { generateCoaching, buildCompFromNames, type LastMatchSnapshot } from './coach.js';
import type { BuildResult } from './types.js';
import { DEFAULT_MATCH_COUNT, normalizeRole } from './types.js';
import { getItems } from '../data/ddragon.js';

// ─── Result Cache ────────────────────────────────────────────
interface CachedResult { data: BuildResult; expiresAt: number }
const resultCache = new Map<string, CachedResult>();
const RESULT_CACHE_TTL = 3 * 60 * 1000; // 3 minutes

function getCached(key: string): BuildResult | null {
    const cached = resultCache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.data;
    if (cached) resultCache.delete(key);
    return null;
}

function setCache(key: string, data: BuildResult): void {
    resultCache.set(key, { data, expiresAt: Date.now() + RESULT_CACHE_TTL });
}

// ─── Options ─────────────────────────────────────────────────

export interface BuildOptions {
    riotId: string;            // "GameName#TAG"
    region: string;            // e.g. "na1"
    champion?: string;         // optional — auto-detected if in game
    role?: string;             // optional — "auto" or specific role
    patch?: string;
    liveComp?: boolean;        // default true
}

// ─── Main Entry Point ────────────────────────────────────────

export async function generateBuildRecommendation(options: BuildOptions): Promise<BuildResult> {
    const apiKey = process.env.RIOT_API_KEY;
    if (!apiKey) throw new Error('RIOT_API_KEY is not set in environment variables.');

    const { riotId, region, patch: patchOpt, liveComp = true } = options;

    // 1. Resolve Riot ID → PUUID
    const [gameName, tagLine] = riotId.split('#');
    if (!gameName || !tagLine) {
        throw new Error('Invalid Riot ID format. Use "GameName#TAG" (e.g., "Doublelift#NA1").');
    }

    const account = await getAccountByRiotId(gameName, tagLine, region, apiKey);
    const puuid = account.puuid;
    const patch = patchOpt ?? await getLatestVersion();

    // Check for patch changes (primary: DD version; secondary: item changes UX)
    const { patchChangeNote } = await refreshIfPatchChanged();

    // 2. Try Spectator — live match first
    let spectatorData = null;
    if (liveComp) {
        try {
            spectatorData = await getActiveGame(puuid, region, apiKey);
        } catch { /* non-fatal */ }
    }

    if (spectatorData) {
        return handleLiveMatch(puuid, region, apiKey, patch, spectatorData, options, patchChangeNote);
    } else {
        return handleNotInGame(puuid, region, apiKey, patch, options, patchChangeNote);
    }
}

// ─── LIVE MATCH PATH ─────────────────────────────────────────

async function handleLiveMatch(
    puuid: string, region: string, apiKey: string, patch: string,
    spectatorData: NonNullable<Awaited<ReturnType<typeof getActiveGame>>>,
    options: BuildOptions,
    patchChangeNote: string | null,
): Promise<BuildResult> {
    // Check cache (keyed by gameId + puuid)
    const cacheKey = `live:${spectatorData.gameId}:${puuid}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    // A) Auto-detect champion from live match
    const champsByKey = await getChampionsByKey();
    const playerEntry = spectatorData.participants.find(p => p.puuid === puuid);
    if (!playerEntry) throw new Error('Could not find you in the live match participant list.');

    const champData = champsByKey.get(playerEntry.championId);
    const championName = champData?.name ?? `Champion(${playerEntry.championId})`;
    const championId = champData?.id ?? championName;

    // If user provided a champion override and it matches, use it; otherwise use auto-detected
    let autoDetected = true;
    if (options.champion) {
        const resolved = await resolveChampion(options.champion);
        if (resolved && resolved.key === String(playerEntry.championId)) {
            autoDetected = false; // user's choice matched
        }
    }

    // B) Auto-detect role
    let role = 'mid'; // fallback default
    let roleSource: BuildResult['roleSource'] = 'auto';

    // Spectator doesn't always have teamPosition — check if we can infer
    if (options.role && options.role !== 'auto') {
        role = options.role;
        roleSource = 'option';
    }
    // (Spectator-V5 doesn't expose teamPosition directly, so rely on user option or default)

    // C) Analyze enemy comp
    const comp = await analyzeEnemyComp(spectatorData, puuid);
    const adjustments = inferAdjustments(comp, role).slice(0, 3);

    // D) Personalization — analyze player history on this champ+role
    const analysis = await analyzePlayerBuilds(puuid, region, apiKey, championId, role, DEFAULT_MATCH_COUNT);
    const profile = buildProfile(analysis, championName, role);
    const playerFit = buildPlayerFitSection(profile);
    const fallback = buildFallbackSection(profile);
    const { primaryIsPlayerFit } = selectPrimary(playerFit, fallback);

    // E) Merge into a single live build path
    const bestCore = analysis.cores[0] ?? null;
    const altCore = analysis.cores[1] ?? null;
    const liveBuild = mergeBuildPath(bestCore, altCore, comp, role, analysis.fallbackTier);

    // F) Coaching
    const coaching = generateCoaching({
        champion: championName,
        role,
        primaryCore: bestCore,
        altCore: altCore,
        sampleSize: analysis.totalGames,
        fallbackTier: analysis.fallbackTier,
        comp,
        lastMatchSnapshot: null,
        recommendedItems: bestCore?.core.itemNames ?? [],
    });

    const result: BuildResult = {
        isLive: true,
        autoDetected,
        championName,
        championIcon: championIconUrl(championId, patch),
        role,
        roleSource,
        patch,
        liveBuild,
        enemyTeam: {
            champions: comp.enemyChampionNames,
            adjustments: adjustments.map(a => ({
                trigger: a.trigger,
                recommendation: a.recommendation,
                priority: a.priority,
            })),
        },
        playerFit,
        fallback,
        primaryIsPlayerFit,
        sampleSize: analysis.totalGames,
        fallbackTier: analysis.fallbackTier,
        liveGameId: spectatorData.gameId,
        coaching,
        lastMatchItems: null,
        patchChangeNote,
    };

    setCache(cacheKey, result);
    return result;
}

// ─── NOT IN GAME PATH ────────────────────────────────────────

async function handleNotInGame(
    puuid: string, region: string, apiKey: string, patch: string,
    options: BuildOptions,
    patchChangeNote: string | null,
): Promise<BuildResult> {
    // Fetch most recent match to detect champion + role
    const matchIds = await getMatchIds(puuid, region, apiKey, 5);
    if (matchIds.length === 0) {
        throw new Error('No recent matches found for this player.');
    }

    const lastMatch = await getMatch(matchIds[0]!, region, apiKey);
    const lastParticipant = lastMatch.info.participants.find(p => p.puuid === puuid);
    if (!lastParticipant) {
        throw new Error('Could not find player in their most recent match.');
    }

    // Check cache (keyed by matchId + puuid)
    const cacheKey = `last:${matchIds[0]}:${puuid}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    // Auto-detect champion + role from last match (or use overrides)
    let championName = lastParticipant.championName;
    let championId = championName;
    let autoDetected = true;
    let role = normalizeRole(lastParticipant.teamPosition) || 'mid';
    let roleSource: BuildResult['roleSource'] = 'history';

    // User overrides
    if (options.champion) {
        const resolved = await resolveChampion(options.champion);
        if (resolved) {
            championName = resolved.name;
            championId = resolved.id;
            autoDetected = false;
        }
    }

    if (options.role && options.role !== 'auto') {
        role = options.role;
        roleSource = 'option';
        autoDetected = false;
    }

    // Analyze match history
    const analysis = await analyzePlayerBuilds(puuid, region, apiKey, championId, role, DEFAULT_MATCH_COUNT);
    const profile = buildProfile(analysis, championName, role);
    const playerFit = buildPlayerFitSection(profile);
    const fallback = buildFallbackSection(profile);
    const { primaryIsPlayerFit } = selectPrimary(playerFit, fallback);

    // Parse last match items for critique
    const itemsMap = await getItems();
    const lastMatchItemNames: string[] = [];
    const slots = [
        lastParticipant.item0, lastParticipant.item1, lastParticipant.item2,
        lastParticipant.item3, lastParticipant.item4, lastParticipant.item5,
    ];
    for (const id of slots) {
        if (id === 0) continue;
        const item = itemsMap.get(id);
        if (item) lastMatchItemNames.push(item.name);
    }

    // Build last-match snapshot for coach
    const lastMatchSnapshot: LastMatchSnapshot = {
        builtItems: lastMatchItemNames,
        win: lastParticipant.win,
        gameDuration: lastMatch.info.gameDuration,
        enemyChampions: lastMatch.info.participants
            .filter(p => p.puuid !== puuid)
            .map(p => p.championName),
    };

    // Build a comp profile from last match enemy champs for comp-aware coaching
    // Reuse the enemy champs already parsed into the snapshot
    const lastMatchComp = lastMatchSnapshot.enemyChampions.length > 0
        ? buildCompFromNames(lastMatchSnapshot.enemyChampions)
        : null;

    // Coaching
    const coaching = generateCoaching({
        champion: championName,
        role,
        primaryCore: analysis.cores[0] ?? null,
        altCore: analysis.cores[1] ?? null,
        sampleSize: analysis.totalGames,
        fallbackTier: analysis.fallbackTier,
        comp: lastMatchComp,
        lastMatchSnapshot,
        recommendedItems: analysis.cores[0]?.core.itemNames ?? [],
    });

    const result: BuildResult = {
        isLive: false,
        autoDetected,
        championName,
        championIcon: championIconUrl(championId, patch),
        role,
        roleSource,
        patch,
        liveBuild: null,
        enemyTeam: null,
        playerFit,
        fallback,
        primaryIsPlayerFit,
        sampleSize: analysis.totalGames,
        fallbackTier: analysis.fallbackTier,
        liveGameId: null,
        coaching,
        lastMatchItems: lastMatchItemNames,
        patchChangeNote,
    };

    setCache(cacheKey, result);
    return result;
}

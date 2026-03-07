/**
 * Draft Scout — Engine (Elite Final Edition)
 *
 * Core service:
 *  1. [ELITE] 100-match deep memory with batch-10 parallel fetching
 *  2. [ELITE] Mastery 2.0 — top 20 champions, WARM/COMFORT/RUSTY tiers
 *  3. [ELITE] Fraud Detector + Objective Carry (percentile) + Death Share
 *  4. [ELITE] 3 Lobby Modes: Hunter / Tactician / Blind
 *  5. [ELITE] Patch awareness with 1.1x/0.9x multipliers
 *  6. [ELITE] Flicker-free UI with \x1Bc reset
 *  7. Zero-lag Promise.all parallelization
 *  8. Lean memory — JSON stripped to 10 core stats
 *
 * Completely standalone — does NOT import any code from the main bot.
 */

import WebSocket from 'ws';
import { readFileSync, existsSync } from 'node:fs';
import type {
    LCUCredentials, DraftState, DraftPlayer,
    ImpactMetrics, ImpactGrade, MatchupRecord,
    TeamCompAnalysis, ScoredPick, RiotMatchData,
    ChampionIdMap, DraftQuality, EnemyScoutReport,
    StrippedParticipant, PatchMeta, PatchStatus,
    UserCache, PoolTier, MasteryEntry, LobbyMode,
} from './types.js';
import { normalizePosition } from './types.js';
import {
    getChampionMeta, isTank, isAP, isAD, isSquishy, getTempo,
    champKey, hasLowWaveclear, getAllSynergyPartners,
    isDiveChamp, isAntiDiveChamp, detectEnemyArchetype,
} from './data.js';

// ─── Internal Types ──────────────────────────────────────────
interface StrippedMatch { matchIndex: number; participants: StrippedParticipant[]; }
interface RawChampAccum {
    wins: number; losses: number; kills: number; deaths: number; assists: number;
    totalDGR: number; totalOE: number; totalKP: number; totalCSPerMin: number;
    totalTurretDmg: number; totalGold: number; totalDeathShare: number;
    turretCarryGames: number; games: number; latestMatchIndex: number;
}

// ─── Constants ───────────────────────────────────────────────
const RANKED_SOLO_QUEUE = 420;
const MIN_GAME_DURATION = 300;
const MATCH_COUNT_TOTAL = 100;
const ENEMY_SCOUT_COUNT = 15;
const BATCH_SIZE = 10;
const MASTERY_TOP_COUNT = 20;
const MASTERY_MIN_LEVEL = 5;
const WARM_THRESHOLD = 10;       // last 10 games = WARM
const RUSTY_GAMES_THRESHOLD = 20; // 0 games in last 20 = RUSTY eligible

const WEIGHT_IMPACT = 0.35;
const WEIGHT_SYNERGY = 0.40;
const WEIGHT_COUNTER = 0.25;

const AD_HEAVY_THRESHOLD = 0.75;
const TEMPO_BOOST = 1.2;
const DODGE_THRESHOLD = 40;
const DGR_FRAUD_THRESHOLD = 0.7;
const DGR_CARRY_THRESHOLD = 1.2;
const KP_FRAUD_THRESHOLD = 0.30;
const DEATH_SHARE_PENALTY_THRESHOLD = 0.35;
const DEATH_SHARE_PENALTY_MULT = 0.85;

const POOL_MULT: Record<PoolTier, number> = { WARM: 1.2, COMFORT: 1.0, RUSTY: 0.8 };
const PATCH_MULT_BUFFED = 1.1;
const PATCH_MULT_NERFED = 0.9;

// ─── Utilities ───────────────────────────────────────────────
function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// ─── Riot API Helpers ────────────────────────────────────────
const PLATFORM_TO_REGION: Record<string, string> = {
    na1: 'americas', br1: 'americas', la1: 'americas', la2: 'americas',
    euw1: 'europe', eun1: 'europe', tr1: 'europe', ru: 'europe',
    kr: 'asia', jp1: 'asia',
    oc1: 'sea', ph2: 'sea', sg2: 'sea', th2: 'sea', tw2: 'sea', vn2: 'sea',
};

function regionalBase(p: string): string {
    return `https://${PLATFORM_TO_REGION[p.toLowerCase()] ?? 'americas'}.api.riotgames.com`;
}
function platformBase(p: string): string {
    return `https://${p.toLowerCase()}.api.riotgames.com`;
}

async function riotGet<T>(url: string, apiKey: string, retries = 3): Promise<T> {
    const headers: Record<string, string> = {};
    if (apiKey) headers['X-Riot-Token'] = apiKey;
    const res = await fetch(url, { headers });
    if (res.status === 429 && retries > 0) {
        const wait = Number(res.headers.get('retry-after') || '2');
        console.warn(`  ⏳ Rate-limited, retry in ${wait}s…`);
        await sleep(wait * 1000);
        return riotGet<T>(url, apiKey, retries - 1);
    }
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Riot API ${res.status}: ${body || res.statusText} — ${url}`);
    }
    return res.json() as Promise<T>;
}

// ─── Account Lookup ──────────────────────────────────────────
export async function resolvePuuid(
    gameName: string, tagLine: string, platform: string, apiKey: string,
): Promise<string> {
    const url = `${regionalBase(platform)}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    return (await riotGet<{ puuid: string }>(url, apiKey)).puuid;
}

export async function resolvePuuidBySummonerId(
    summonerId: string, platform: string, apiKey: string,
): Promise<string> {
    return (await riotGet<{ puuid: string }>(`${platformBase(platform)}/lol/summoner/v4/summoners/${summonerId}`, apiKey)).puuid;
}

// ─── Match Fetching ──────────────────────────────────────────
async function fetchMatchIds(
    puuid: string, platform: string, apiKey: string, count = MATCH_COUNT_TOTAL,
): Promise<string[]> {
    return riotGet<string[]>(
        `${regionalBase(platform)}/lol/match/v5/matches/by-puuid/${puuid}/ids?queue=${RANKED_SOLO_QUEUE}&count=${count}`,
        apiKey,
    );
}

async function fetchMatch(matchId: string, platform: string, apiKey: string): Promise<RiotMatchData> {
    return riotGet<RiotMatchData>(`${regionalBase(platform)}/lol/match/v5/matches/${matchId}`, apiKey);
}

// ─── [ELITE] JSON Stripping ─────────────────────────────────
function stripMatch(match: RiotMatchData): StrippedParticipant[] {
    return match.info.participants.map(p => ({
        puuid: p.puuid, championName: p.championName, teamPosition: p.teamPosition,
        win: p.win, kills: p.kills, deaths: p.deaths, assists: p.assists,
        totalDamageDealtToChampions: p.totalDamageDealtToChampions,
        goldEarned: p.goldEarned, damageDealtToTurrets: p.damageDealtToTurrets,
        totalMinionsKilled: p.totalMinionsKilled, neutralMinionsKilled: p.neutralMinionsKilled,
        teamId: p.teamId, gameDuration: match.info.gameDuration,
    }));
}

// ─── [ELITE] Parallel Batch Fetching (batches of 10) ────────
async function fetchMatchesBatched(
    matchIds: string[], platform: string, apiKey: string,
): Promise<StrippedMatch[]> {
    const results: StrippedMatch[] = [];
    let idx = 0;
    for (let i = 0; i < matchIds.length; i += BATCH_SIZE) {
        const batch = matchIds.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(batch.map(id => fetchMatch(id, platform, apiKey)));
        for (const r of settled) {
            if (r.status === 'fulfilled' && r.value.info.gameDuration >= MIN_GAME_DURATION) {
                results.push({ matchIndex: idx, participants: stripMatch(r.value) });
            }
            idx++;
        }
        process.stdout.write(`\r  ↳ Fetched ${Math.min(i + BATCH_SIZE, matchIds.length)}/${matchIds.length} matches…`);
    }
    process.stdout.write('\n');
    return results;
}

// ─── Champion ID Map ─────────────────────────────────────────
let cachedChampMap: ChampionIdMap | null = null;
export async function getChampionIdMap(): Promise<ChampionIdMap> {
    if (cachedChampMap) return cachedChampMap;
    const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json() as string[];
    const body = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${versions[0]}/data/en_US/champion.json`)).json() as { data: Record<string, { key: string; id: string }> };
    const map: ChampionIdMap = new Map();
    for (const c of Object.values(body.data)) map.set(Number(c.key), c.id);
    cachedChampMap = map;
    return map;
}

// ─── [ELITE] Mastery v4 Fetch ────────────────────────────────
async function fetchMasteryRaw(puuid: string, platform: string, apiKey: string) {
    return riotGet<Array<{ championId: number; championLevel: number; championPoints: number }>>(
        `${platformBase(platform)}/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top?count=${MASTERY_TOP_COUNT}`,
        apiKey,
    );
}

// ─── [ELITE] Patch Awareness (DDragon stat diff) ────────────
const STAT_KEYS = ['hp', 'hpperlevel', 'attackdamage', 'attackdamageperlevel', 'armor', 'armorperlevel', 'spellblock', 'spellblockperlevel', 'attackspeed', 'attackspeedperlevel', 'mp', 'mpperlevel'];
interface DDChamp { id: string; stats: Record<string, number> }

async function fetchPatchMeta(): Promise<PatchMeta> {
    const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json() as string[];
    const [curRes, prevRes] = await Promise.all([
        fetch(`https://ddragon.leagueoflegends.com/cdn/${versions[0]}/data/en_US/champion.json`),
        fetch(`https://ddragon.leagueoflegends.com/cdn/${versions[1]}/data/en_US/champion.json`),
    ]);
    const curData = (await curRes.json() as { data: Record<string, DDChamp> }).data;
    const prevData = (await prevRes.json() as { data: Record<string, DDChamp> }).data;
    const champions = new Map<string, PatchStatus>();
    for (const [name, cur] of Object.entries(curData)) {
        const prev = prevData[name];
        if (!prev) { champions.set(name, 'BUFFED'); continue; }
        let delta = 0;
        for (const k of STAT_KEYS) delta += (cur.stats[k] ?? 0) - (prev.stats[k] ?? 0);
        if (delta > 0.5) champions.set(name, 'BUFFED');
        else if (delta < -0.5) champions.set(name, 'NERFED');
    }
    return { currentVersion: versions[0]!, champions };
}

// ─── [ELITE] Impact Metrics (from stripped data) ─────────────
function computeImpactMetrics(
    matches: StrippedMatch[], puuid: string, mastery: MasteryEntry[], patch: PatchMeta,
): ImpactMetrics[] {
    const accum = new Map<string, RawChampAccum>();
    // Collect all user turret damages across all games for percentile
    const allUserTurretDmgs: number[] = [];

    for (const match of matches) {
        const me = match.participants.find(p => p.puuid === puuid);
        if (!me) continue;
        allUserTurretDmgs.push(me.damageDealtToTurrets);

        const teamMates = match.participants.filter(p => p.teamId === me.teamId);
        const teamKills = teamMates.reduce((s, p) => s + p.kills, 0);
        const teamDeaths = teamMates.reduce((s, p) => s + p.deaths, 0);

        const kp = teamKills > 0 ? (me.kills + me.assists) / teamKills : 0;
        const dgr = me.goldEarned > 0 ? me.totalDamageDealtToChampions / me.goldEarned : 0;
        const oe = me.goldEarned > 0 ? (me.damageDealtToTurrets + me.totalDamageDealtToChampions) / me.goldEarned : 0;
        const durMin = me.gameDuration / 60;
        const csPerMin = durMin > 0 ? (me.totalMinionsKilled + me.neutralMinionsKilled) / durMin : 0;
        const deathShare = teamDeaths > 0 ? me.deaths / teamDeaths : 0;

        const prev = accum.get(me.championName) ?? {
            wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0,
            totalDGR: 0, totalOE: 0, totalKP: 0, totalCSPerMin: 0,
            totalTurretDmg: 0, totalGold: 0, totalDeathShare: 0,
            turretCarryGames: 0, games: 0, latestMatchIndex: 999,
        };
        if (me.win) prev.wins++; else prev.losses++;
        prev.kills += me.kills; prev.deaths += me.deaths; prev.assists += me.assists;
        prev.totalDGR += dgr; prev.totalOE += oe; prev.totalKP += kp;
        prev.totalCSPerMin += csPerMin; prev.totalTurretDmg += me.damageDealtToTurrets;
        prev.totalGold += me.goldEarned; prev.totalDeathShare += deathShare;
        prev.games++;
        prev.latestMatchIndex = Math.min(prev.latestMatchIndex, match.matchIndex);
        accum.set(me.championName, prev);
    }

    // Top 10th percentile turret damage threshold
    allUserTurretDmgs.sort((a, b) => b - a);
    const p10Idx = Math.max(0, Math.ceil(allUserTurretDmgs.length * 0.1) - 1);
    const objCarryThreshold = allUserTurretDmgs[p10Idx] ?? 0;

    const masteryMap = new Map(mastery.map(m => [champKey(m.championName), m]));
    const playedKeys = new Set(Array.from(accum.keys()).map(champKey));
    const results: ImpactMetrics[] = [];

    for (const [champ, s] of accum) {
        const g = s.games;
        const avgDGR = s.totalDGR / g;
        const avgOE = s.totalOE / g;
        const avgKP = s.totalKP / g;
        const avgCSPerMin = s.totalCSPerMin / g;
        const avgTurretDmg = s.totalTurretDmg / g;
        const avgGold = s.totalGold / g;
        const avgDeaths = s.deaths / g;
        const kda = (s.kills + s.assists) / Math.max(1, s.deaths);
        const wr = s.wins / g;
        const deathShare = s.totalDeathShare / g;
        const isObjectiveCarry = avgTurretDmg >= objCarryThreshold && objCarryThreshold > 0;
        const isCarry = avgDGR > DGR_CARRY_THRESHOLD || isObjectiveCarry;
        const isFraud = avgCSPerMin > 6 && avgDGR < DGR_FRAUD_THRESHOLD && avgKP < KP_FRAUD_THRESHOLD;

        let grade: ImpactGrade;
        if (isFraud) grade = 'FRAUD';
        else if (isCarry && wr > 0.6) grade = 'S+';
        else if (isCarry) grade = 'S';
        else if (avgDGR > 1.0 && wr > 0.5) grade = 'A';
        else if (avgDGR > 0.8) grade = 'B';
        else if (avgDGR > 0.6) grade = 'C';
        else grade = 'D';

        // WARM: any game in last 10 · COMFORT: in 100 but not last 10 · RUSTY assigned below
        const poolTier: PoolTier = s.latestMatchIndex < WARM_THRESHOLD ? 'WARM' : 'COMFORT';
        const mEntry = masteryMap.get(champKey(champ));

        results.push({
            championName: champ, gamesPlayed: g, wins: s.wins, losses: s.losses, winRate: wr,
            avgKDA: Math.round(kda * 100) / 100, avgDGR: Math.round(avgDGR * 100) / 100,
            avgObjectiveEfficiency: Math.round(avgOE * 100) / 100,
            avgKP: Math.round(avgKP * 100) / 100, avgCSPerMin: Math.round(avgCSPerMin * 10) / 10,
            avgTurretDamage: Math.round(avgTurretDmg), avgGoldEarned: Math.round(avgGold),
            avgDeaths: Math.round(avgDeaths * 100) / 100,
            isObjectiveCarry, isCarry, isFraud, deathShare: Math.round(deathShare * 100) / 100,
            grade, poolTier, masteryLevel: mEntry?.championLevel ?? 0,
            patchStatus: patch.champions.get(champ) ?? 'UNCHANGED',
        });
    }

    // RUSTY: mastery ≥5 but 0 games in last 20 (or no games at all)
    for (const m of mastery) {
        if (!playedKeys.has(champKey(m.championName)) && m.championLevel >= MASTERY_MIN_LEVEL) {
            results.push({
                championName: m.championName, gamesPlayed: 0, wins: 0, losses: 0, winRate: 0,
                avgKDA: 0, avgDGR: 0, avgObjectiveEfficiency: 0, avgKP: 0, avgCSPerMin: 0,
                avgTurretDamage: 0, avgGoldEarned: 0, avgDeaths: 0,
                isObjectiveCarry: false, isCarry: false, isFraud: false, deathShare: 0,
                grade: 'C', poolTier: 'RUSTY', masteryLevel: m.championLevel,
                patchStatus: patch.champions.get(m.championName) ?? 'UNCHANGED',
            });
        }
    }

    // Check for COMFORT champs that should be RUSTY (mastery but no game in last 20)
    for (const r of results) {
        const acc = accum.get(r.championName);
        if (acc && acc.latestMatchIndex >= RUSTY_GAMES_THRESHOLD) {
            const mEntry = masteryMap.get(champKey(r.championName));
            if (mEntry && mEntry.championLevel >= MASTERY_MIN_LEVEL) r.poolTier = 'RUSTY';
        }
    }

    const tierOrd: Record<PoolTier, number> = { WARM: 0, COMFORT: 1, RUSTY: 2 };
    return results.sort((a, b) => {
        const td = tierOrd[a.poolTier] - tierOrd[b.poolTier];
        return td !== 0 ? td : b.gamesPlayed - a.gamesPlayed;
    });
}

// ─── Matchup Records (from stripped data) ────────────────────
function computeMatchupRecords(matches: StrippedMatch[], puuid: string): MatchupRecord[] {
    const records = new Map<string, { wins: number; total: number; ourChamp: string; totalDGR: number }>();
    for (const match of matches) {
        const me = match.participants.find(p => p.puuid === puuid);
        if (!me || !me.teamPosition) continue;
        const enemy = match.participants.find(
            p => p.puuid !== puuid && p.teamPosition === me.teamPosition && p.teamPosition !== '',
        );
        if (!enemy) continue;
        const dgr = me.goldEarned > 0 ? me.totalDamageDealtToChampions / me.goldEarned : 0;
        const key = `${me.championName}_vs_${enemy.championName}`;
        const prev = records.get(key) ?? { wins: 0, total: 0, ourChamp: me.championName, totalDGR: 0 };
        prev.total++; prev.totalDGR += dgr; if (me.win) prev.wins++;
        records.set(key, prev);
    }
    return Array.from(records.entries()).map(([key, r]) => ({
        enemyChampion: key.split('_vs_')[1]!, ourChampion: r.ourChamp,
        gamesPlayed: r.total, wins: r.wins, winRate: r.wins / r.total,
        avgDGR: Math.round((r.totalDGR / r.total) * 100) / 100,
    }));
}

// ─── [ELITE] Build User Cache ────────────────────────────────
export async function buildUserCache(puuid: string, platform: string, apiKey: string): Promise<UserCache> {
    console.log('  ⚡ Elite parallel init — fetching all data simultaneously…');
    const [matchIds, champIdMap, patchResult, masteryRaw] = await Promise.all([
        fetchMatchIds(puuid, platform, apiKey, MATCH_COUNT_TOTAL).catch(() => [] as string[]),
        getChampionIdMap(),
        fetchPatchMeta().catch((): PatchMeta => ({ currentVersion: 'unknown', champions: new Map() })),
        fetchMasteryRaw(puuid, platform, apiKey).catch(() => [] as Array<{ championId: number; championLevel: number; championPoints: number }>),
    ]);

    const mastery: MasteryEntry[] = masteryRaw.map(m => ({
        championId: m.championId,
        championName: champIdMap.get(m.championId) ?? `Unknown(${m.championId})`,
        championLevel: m.championLevel, championPoints: m.championPoints,
    }));

    console.log(`  ↳ ${matchIds.length} match IDs | ${mastery.length} mastery entries | Patch ${patchResult.currentVersion}`);
    console.log(`  ↳ Batch-fetching ${matchIds.length} matches (${BATCH_SIZE} concurrent)…`);
    const strippedMatches = await fetchMatchesBatched(matchIds, platform, apiKey);
    console.log(`  ✅ ${strippedMatches.length} valid matches stripped`);

    const impactMetrics = computeImpactMetrics(strippedMatches, puuid, mastery, patchResult);
    const matchupRecords = computeMatchupRecords(strippedMatches, puuid);
    const matchData = strippedMatches.flatMap(m => m.participants.filter(p => p.puuid === puuid));

    return { puuid, platform, matchData, impactMetrics, matchupRecords, mastery, patch: patchResult, champIdMap };
}

// ─── Enemy Scouting (Hunter Mode) ───────────────────────────
export async function scoutEnemy(summonerId: string, platform: string, apiKey: string): Promise<EnemyScoutReport | null> {
    try {
        const puuid = await resolvePuuidBySummonerId(summonerId, platform, apiKey);
        const matchIds = await fetchMatchIds(puuid, platform, apiKey, ENEMY_SCOUT_COUNT);
        const champStats = new Map<string, { games: number; wins: number }>();
        let totalGames = 0;
        for (const id of matchIds) {
            try {
                const match = await fetchMatch(id, platform, apiKey);
                if (match.info.gameDuration < MIN_GAME_DURATION) continue;
                const them = match.info.participants.find(p => p.puuid === puuid);
                if (!them) continue;
                totalGames++;
                const prev = champStats.get(them.championName) ?? { games: 0, wins: 0 };
                prev.games++; if (them.win) prev.wins++;
                champStats.set(them.championName, prev);
            } catch { /* skip */ }
        }
        if (totalGames === 0) return null;
        const pool = Array.from(champStats.entries())
            .map(([name, s]) => ({ name, games: s.games, winRate: s.wins / s.games }))
            .sort((a, b) => b.games - a.games);
        const main = pool[0]!;
        const mainPickRate = main.games / totalGames;
        const isOneTrick = mainPickRate > 0.5 || main.winRate > 0.6;
        return {
            enemyName: summonerId, mainChampion: main.name, mainGames: main.games,
            mainPickRate, mainWinRate: main.winRate, isOneTrick,
            suggestedBan: isOneTrick ? main.name : null, champPool: pool,
        };
    } catch (err) {
        console.warn(`  ⚠ Could not scout enemy:`, (err as Error).message);
        return null;
    }
}

// ─── Team Comp Analysis ──────────────────────────────────────
export function analyzeTeamComp(allies: DraftPlayer[]): TeamCompAnalysis {
    let adCount = 0, apCount = 0, hybridCount = 0, tankCount = 0, totalPicked = 0;
    let assassinCount = 0, squishyCount = 0;
    for (const ally of allies) {
        if (!ally.championName || ally.championName === 'None') continue;
        totalPicked++;
        const meta = getChampionMeta(ally.championName);
        switch (meta.damageType) { case 'AD': adCount++; break; case 'AP': apCount++; break; case 'HYBRID': hybridCount++; break; }
        if (isTank(ally.championName)) tankCount++;
        if (meta.classes.includes('Assassin')) assassinCount++;
        if (isSquishy(ally.championName)) squishyCount++;
    }
    const adRatio = totalPicked > 0 ? adCount / totalPicked : 0;
    return {
        adCount, apCount, hybridCount, tankCount, totalPicked, adRatio,
        isADHeavy: adRatio > AD_HEAVY_THRESHOLD, lacksTank: tankCount === 0 && totalPicked >= 2,
        assassinCount, squishyCount
    };
}

// ─── Tempo Analysis ──────────────────────────────────────────
interface TempoAnalysis { earlyCount: number; midCount: number; lateCount: number; isEarlyHeavy: boolean; }
function analyzeTeamTempo(allies: DraftPlayer[]): TempoAnalysis {
    let earlyCount = 0, midCount = 0, lateCount = 0;
    for (const ally of allies) {
        if (!ally.championName || ally.championName === 'None') continue;
        switch (getTempo(ally.championName)) { case 'Early': earlyCount++; break; case 'Mid': midCount++; break; case 'Late': lateCount++; break; }
    }
    return { earlyCount, midCount, lateCount, isEarlyHeavy: earlyCount >= 2 };
}

// ─── [ELITE] Win Condition Generator ─────────────────────────
function generateWinCondition(
    impact: ImpactMetrics, enemyInLane: string | null,
    enemyComp: { assassinCount: number; squishyCount: number; lacksWaveclear: boolean; isDiveHeavy: boolean },
    matchup: MatchupRecord | undefined, lobbyMode: LobbyMode,
): string {
    // Objective Carry + enemy lacks waveclear
    if (impact.isObjectiveCarry && enemyComp.lacksWaveclear) {
        return 'Split-push (top 10% turret impact; enemy can\'t match)';
    }
    // Anti-dive specialist vs dive-heavy enemy
    if (impact.avgKP > 0.5 && enemyComp.isDiveHeavy) {
        return 'Peel & Group (high KP% + enemy is dive-heavy)';
    }
    // Lane bully: buffed + good matchup WR
    if (impact.patchStatus === 'BUFFED' && matchup && matchup.winRate > 0.6) {
        return `Lane Bully (buffed pick + ${Math.round(matchup.winRate * 100)}% WR in matchup)`;
    }
    if (impact.avgKP > 0.5 && enemyComp.assassinCount >= 2) {
        return 'Peel Hypercarry (high KP%; protect damage dealers)';
    }
    if (enemyComp.squishyCount >= 3 && impact.avgDGR > DGR_CARRY_THRESHOLD) {
        const target = enemyInLane ? ` — delete ${enemyInLane}` : '';
        return `Assassinate (high gold-efficiency${target})`;
    }
    if (impact.isCarry && impact.winRate > 0.55) {
        return 'Teamfight Carry (proven carry, group and win)';
    }
    if (impact.isObjectiveCarry) {
        return 'Objective Carry (elite structure damage)';
    }
    if (impact.avgKDA > 3.5 && getTempo(impact.championName) === 'Late') {
        return 'Scale & Outscale (play safe → win late)';
    }
    // Blind mode: low-variance
    if (lobbyMode === 'BLIND' && impact.avgGoldEarned > 10000 && impact.avgDeaths < 4) {
        return 'Safe Blind (high gold + low deaths — consistent)';
    }
    if (impact.winRate > 0.5) {
        return `Standard (${Math.round(impact.winRate * 100)}% WR — trust the process)`;
    }
    return 'Adapt (no clear edge — play reactively)';
}

// ─── Draft Quality ───────────────────────────────────────────
export function calculateDraftQuality(
    teamComp: TeamCompAnalysis, tempoAnalysis: TempoAnalysis,
    bestPickScore: number, enemyHasTanks: boolean,
): DraftQuality {
    let score = 70;
    const warnings: string[] = [];
    if (teamComp.adRatio >= 1.0 && teamComp.totalPicked >= 3 && enemyHasTanks) { score -= 35; warnings.push('Full AD into enemy tanks — will be outscaled'); }
    else if (teamComp.isADHeavy) { score -= 15; warnings.push('AD-heavy — enemies can stack armor'); }
    if (teamComp.lacksTank && teamComp.totalPicked >= 3) { score -= 15; warnings.push('No frontline — vulnerable to dive'); }
    if (tempoAnalysis.earlyCount >= 3) { score -= 15; warnings.push('3+ Early-game picks — falls off post-20min'); }
    if (bestPickScore < 0.35) { score -= 15; warnings.push('Best pick has low score — pool mismatch?'); }
    if (teamComp.apCount >= 1 && teamComp.adCount >= 1 && teamComp.tankCount >= 1) score += 10;
    if (tempoAnalysis.lateCount >= 1 && tempoAnalysis.earlyCount >= 1) score += 5;
    score = Math.max(0, Math.min(100, score));
    return { score, shouldDodge: score < DODGE_THRESHOLD, warnings };
}

// ─── Availability Set ────────────────────────────────────────
function buildUnavailableSet(
    bannedIds: Set<number>, allies: DraftPlayer[], enemies: DraftPlayer[], champIdMap: ChampionIdMap,
): Set<string> {
    const unavail = new Set<string>();
    for (const id of bannedIds) { const n = champIdMap.get(id); if (n) unavail.add(champKey(n)); }
    for (const a of allies) { if (a.championName && a.championName !== 'None') unavail.add(champKey(a.championName)); }
    for (const e of enemies) { if (e.championName && e.championName !== 'None') unavail.add(champKey(e.championName)); }
    return unavail;
}

// ─── [ELITE] Lobby Mode Detection ────────────────────────────
function detectLobbyMode(draftState: DraftState, myPos: string): LobbyMode {
    // Check if enemy in our lane has a visible identity (summonerId > 0)
    for (const enemy of draftState.enemies) {
        if (normalizePosition(enemy.assignedPosition) === myPos && enemy.summonerId > 0 && enemy.championName !== 'None') {
            return 'HUNTER'; // We know who they are AND what they picked
        }
    }
    // Check if any enemy has picked
    const enemyPicked = draftState.enemies.some(e => e.championName !== 'None');
    if (enemyPicked) return 'TACTICIAN'; // Enemy picked but identity unknown
    return 'BLIND'; // No enemy pick yet
}

// ─── [ELITE] Scoring Engine ──────────────────────────────────
export function scorePicks(
    impactMetrics: ImpactMetrics[], matchupRecords: MatchupRecord[],
    teamComp: TeamCompAnalysis, tempoAnalysis: TempoAnalysis,
    enemyInLane: string | null, unavailableNames: Set<string>,
    enemyComp: { assassinCount: number; squishyCount: number; lacksWaveclear: boolean; isDiveHeavy: boolean },
    lobbyMode: LobbyMode,
): ScoredPick[] {
    const candidates: ScoredPick[] = [];

    for (const impact of impactMetrics) {
        const key = champKey(impact.championName);
        if (unavailableNames.has(key)) continue;
        const meta = getChampionMeta(impact.championName);

        // ── Impact Score ──────────────────────────────────
        let impactScore = 0;
        if (impact.isFraud) {
            impactScore = 0.15;
        } else if (impact.isCarry) {
            impactScore = Math.min(0.7 + impact.avgDGR * 0.2, 1.0);
        } else if (impact.poolTier === 'RUSTY') {
            impactScore = Math.min(0.2 + impact.masteryLevel * 0.04, 0.5);
        } else {
            impactScore = 0.5 * impact.winRate + 0.5 * Math.min(impact.avgDGR / 1.5, 1);
        }

        // Objective carry bonus
        if (impact.isObjectiveCarry && !impact.isFraud) impactScore = Math.min(impactScore + 0.15, 1.0);

        // ── Synergy Score ─────────────────────────────────
        let synergyScore = 0.5;
        const reasons: string[] = [];

        if (teamComp.isADHeavy && isAP(key)) { synergyScore += 0.4; reasons.push('AP into AD-heavy'); }
        if (teamComp.lacksTank && isTank(key)) { synergyScore += 0.3; reasons.push('Tank needed'); }
        if (teamComp.apCount === 0 && isAP(key) && !teamComp.isADHeavy) { synergyScore += 0.15; reasons.push('Adds magic dmg'); }
        // [ELITE] Anti-dive boost in Tactician mode
        if (lobbyMode === 'TACTICIAN' && enemyComp.isDiveHeavy && isAntiDiveChamp(impact.championName)) {
            synergyScore += 0.25; reasons.push('🛡️ Anti-Dive');
        }
        if (tempoAnalysis.isEarlyHeavy && meta.tempo === 'Late') { synergyScore *= TEMPO_BOOST; reasons.push('📈 Scaling'); }
        synergyScore = Math.min(synergyScore, 1);

        // ── Counter Score ─────────────────────────────────
        let counterScore = 0.5;
        let matchup: MatchupRecord | undefined;

        if (lobbyMode === 'BLIND') {
            // Mode C: boost low-variance (high gold, low deaths)
            if (impact.avgGoldEarned > 10000 && impact.avgDeaths < 4) {
                counterScore = 0.7;
                reasons.push('🎯 Low Variance');
            }
        } else if (enemyInLane) {
            matchup = matchupRecords.find(
                r => champKey(r.ourChampion) === key && champKey(r.enemyChampion) === champKey(enemyInLane),
            );
            if (matchup && matchup.gamesPlayed > 0) {
                const wrBoost = matchup.winRate > 0.5 ? 0.3 : -0.2;
                const dgrBoost = matchup.avgDGR > DGR_CARRY_THRESHOLD ? 0.2 : 0;
                counterScore = Math.max(0, Math.min(1, 0.5 + wrBoost + dgrBoost));
                if (matchup.winRate > 0.5 || matchup.avgDGR > DGR_CARRY_THRESHOLD) {
                    reasons.push(`${Math.round(matchup.winRate * 100)}%WR vs ${enemyInLane}`);
                }
            }
        }

        // ── Composite ─────────────────────────────────────
        let composite = WEIGHT_IMPACT * impactScore + WEIGHT_SYNERGY * synergyScore + WEIGHT_COUNTER * counterScore;

        // [ELITE] Pool tier multiplier
        composite *= POOL_MULT[impact.poolTier];
        // [ELITE] Patch multiplier
        if (impact.patchStatus === 'BUFFED') composite *= PATCH_MULT_BUFFED;
        else if (impact.patchStatus === 'NERFED') composite *= PATCH_MULT_NERFED;
        // [ELITE] Death share penalty
        if (impact.deathShare > DEATH_SHARE_PENALTY_THRESHOLD) {
            composite *= DEATH_SHARE_PENALTY_MULT;
            reasons.push('💀 High death share');
        }
        // Fraud penalty
        if (impact.isFraud) { composite *= 0.6; reasons.push('⚠️ FRAUD'); }
        // Tags
        if (impact.isCarry && !impact.isFraud) reasons.push('🏆 Carry');
        if (impact.isObjectiveCarry && !impact.isFraud) reasons.push('🏗️ Obj Carry');

        // Win condition
        const winCon = generateWinCondition(impact, enemyInLane, enemyComp, matchup, lobbyMode);
        const poolLabel = impact.poolTier === 'WARM' ? 'WARM' : impact.poolTier === 'COMFORT' ? 'CMFT' : 'RUST';
        let patchTag = '';
        if (impact.patchStatus === 'BUFFED') patchTag = ' ⬆BUFF';
        else if (impact.patchStatus === 'NERFED') patchTag = ' ⬇NERF';
        else if (impact.poolTier === 'RUSTY') patchTag = ' 😴';

        candidates.push({
            rank: 0, championName: impact.championName,
            compositeScore: Math.round(composite * 100) / 100,
            impactGrade: impact.grade, poolTier: impact.poolTier,
            patchTag: `${poolLabel}${patchTag}`, winCondition: winCon,
            reason: reasons.length > 0 ? reasons.join(' · ') : `${impact.gamesPlayed}G ${Math.round(impact.winRate * 100)}%WR`,
        });
    }

    candidates.sort((a, b) => b.compositeScore - a.compositeScore);
    return candidates.slice(0, 8).map((c, i) => ({ ...c, rank: i + 1 }));
}

// ─── Combo Breakers ──────────────────────────────────────────
export function getComboBreakers(enemies: DraftPlayer[]): string[] {
    const suggestions: string[] = [];
    for (const enemy of enemies) {
        if (!enemy.championName || enemy.championName === 'None') continue;
        for (const partner of getAllSynergyPartners(enemy.championName)) {
            suggestions.push(`🚫 Ban ${partner} — synergy with ${enemy.championName}`);
        }
    }
    return suggestions;
}

// ─── LCU Lockfile Reader ────────────────────────────────────
const LEAGUE_LOCKFILE_PATHS = [
    'C:\\Riot Games\\League of Legends\\lockfile',
    'D:\\Riot Games\\League of Legends\\lockfile',
    'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
    'D:\\Program Files\\Riot Games\\League of Legends\\lockfile',
    '/Applications/League of Legends.app/Contents/LoL/lockfile',
];

export function readLockfile(customPath?: string): LCUCredentials | null {
    const paths = customPath ? [customPath] : LEAGUE_LOCKFILE_PATHS;
    for (const p of paths) {
        if (!existsSync(p)) continue;
        try {
            const content = readFileSync(p, 'utf-8').trim();
            const parts = content.split(':');
            if (parts.length < 5) continue;
            return { pid: Number(parts[1]), port: Number(parts[2]), password: parts[3]!, protocol: parts[4]! };
        } catch { continue; }
    }
    return null;
}

// ─── LCU Session Parser ─────────────────────────────────────
interface LCURawSession {
    myTeam: Array<{ cellId: number; championId: number; assignedPosition: string; summonerId: number }>;
    theirTeam: Array<{ cellId: number; championId: number; assignedPosition: string; summonerId: number }>;
    bans: { myTeamBans: number[]; theirTeamBans: number[] };
    timer: { phase: string };
    localPlayerCellId: number;
}

export function parseLCUSession(raw: LCURawSession, champIdMap: ChampionIdMap): DraftState {
    const allies: DraftPlayer[] = raw.myTeam.map(p => ({
        cellId: p.cellId, championId: p.championId,
        championName: p.championId > 0 ? (champIdMap.get(p.championId) ?? `Unknown(${p.championId})`) : 'None',
        teamId: 1, assignedPosition: p.assignedPosition ?? '',
        summonerId: p.summonerId, isLocalPlayer: p.cellId === raw.localPlayerCellId,
    }));
    const enemies: DraftPlayer[] = raw.theirTeam.map(p => ({
        cellId: p.cellId, championId: p.championId,
        championName: p.championId > 0 ? (champIdMap.get(p.championId) ?? `Unknown(${p.championId})`) : 'None',
        teamId: 2, assignedPosition: p.assignedPosition ?? '',
        summonerId: p.summonerId, isLocalPlayer: false,
    }));
    const localPlayer = allies.find(a => a.isLocalPlayer);
    const bannedIds = [...(raw.bans?.myTeamBans ?? []), ...(raw.bans?.theirTeamBans ?? [])].filter(id => id > 0);
    return {
        phase: raw.timer?.phase ?? 'UNKNOWN', allies, enemies,
        localPlayerPosition: localPlayer?.assignedPosition ?? '', bannedChampionIds: bannedIds
    };
}

// ─── [ELITE] Flicker-Free Terminal UI ────────────────────────
let isFirstRender = true;

export function printSuggestions(
    picks: ScoredPick[], draftState: DraftState | null,
    draftQuality: DraftQuality | null, enemyScout: EnemyScoutReport | null,
    comboBreakers: string[], patchVersion?: string,
    poolSummary?: { warm: number; comfort: number; rusty: number },
    lobbyMode?: LobbyMode,
): void {
    const L: string[] = [];
    L.push('');
    L.push('╔══════════════════════════════════════════════════════════════════════════════════════════════╗');
    L.push('║                   ⚔️  DRAFT SCOUT ELITE — PERSONALIZED PICKS  (v5.0)                       ║');
    L.push('╚══════════════════════════════════════════════════════════════════════════════════════════════╝');
    L.push('');

    if (draftState) {
        const pos = draftState.localPlayerPosition || '?';
        const allyStr = draftState.allies.filter(a => a.championName !== 'None').map(a => `${a.championName}${a.isLocalPlayer ? ' (YOU)' : ''}`).join(', ') || 'None yet';
        const enemyStr = draftState.enemies.filter(e => e.championName !== 'None').map(e => e.championName).join(', ') || 'Not visible';
        L.push(`  🎯 Role: ${pos.toUpperCase()}  |  Mode: ${lobbyMode ?? 'BLIND'}`);
        L.push(`  🟢 Allies:  ${allyStr}`);
        L.push(`  🔴 Enemies: ${enemyStr}`);
        L.push(`  📋 Phase:   ${draftState.phase}`);
    }
    if (patchVersion || poolSummary) {
        const pStr = patchVersion ? `Patch ${patchVersion}` : '';
        const poolStr = poolSummary ? `Pool: ${poolSummary.warm} WARM · ${poolSummary.comfort} CMFT · ${poolSummary.rusty} RUST` : '';
        L.push(`  📦 ${pStr}${pStr && poolStr ? '  |  ' : ''}${poolStr}`);
    }
    L.push('');

    if (draftQuality) {
        const icon = draftQuality.score >= 60 ? '🟢' : draftQuality.score >= 40 ? '🟡' : '🔴';
        L.push(`  📊 Draft Quality: ${icon} ${draftQuality.score}/100`);
        if (draftQuality.shouldDodge) {
            L.push('  ╔══════════════════════════════════════════════════════════════════════════════╗');
            L.push('  ║  ⚠️  PROJECTED WINRATE LOW — CONSIDER DODGING                                ║');
            L.push('  ╚══════════════════════════════════════════════════════════════════════════════╝');
        }
        for (const w of draftQuality.warnings) L.push(`  ⚠️  ${w}`);
        L.push('');
    }
    if (comboBreakers.length > 0) { for (const cb of comboBreakers.slice(0, 3)) L.push(`  ${cb}`); L.push(''); }

    if (picks.length === 0) {
        L.push('  No suggestions — waiting for draft data…');
    } else {
        const div = '─'.repeat(105);
        L.push(`  ${div}`);
        L.push('  ' + '  #'.padEnd(5) + 'Champion'.padEnd(16) + 'Score'.padEnd(8) + 'Grade'.padEnd(8) + 'Tags'.padEnd(14) + 'Win-Con'.padEnd(48) + 'Reason');
        L.push(`  ${div}`);
        for (const p of picks) {
            const winCon = p.winCondition.length > 46 ? p.winCondition.slice(0, 43) + '…' : p.winCondition;
            L.push(`  ${'  ' + p.rank + '.'}`.slice(-4).padEnd(5) + p.championName.padEnd(16) + `${(p.compositeScore * 100).toFixed(0)}%`.padEnd(8) + p.impactGrade.padEnd(8) + p.patchTag.padEnd(14) + winCon.padEnd(48) + p.reason);
        }
        L.push(`  ${div}`);
    }
    L.push('');

    if (enemyScout) {
        const ot = enemyScout.isOneTrick ? ' 🚨 ONE-TRICK' : '';
        L.push(`  ┌─ ENEMY SCOUT ${'─'.repeat(85)}`);
        L.push(`  │ ${enemyScout.mainChampion} main (${enemyScout.mainGames}G, ${Math.round(enemyScout.mainWinRate * 100)}%WR)${ot}`);
        if (enemyScout.suggestedBan) L.push(`  │ 🚨 CRITICAL BAN: ${enemyScout.suggestedBan} — One-Trick`);
        if (enemyScout.champPool.length > 1) L.push(`  │ Also plays: ${enemyScout.champPool.slice(1, 4).map(c => `${c.name}(${c.games}G)`).join(', ')}`);
        L.push(`  └${'─'.repeat(100)}`);
        L.push('');
    }

    L.push('  Weights: Impact 35% · Synergy 40% · Counter 25%  |  WARM 1.2x · CMFT 1.0x · RUST 0.8x');
    L.push('  Buff 1.1x · Nerf 0.9x · Death>35% 0.85x  |  Refreshes every draft update.');
    L.push('');

    const output = L.join('\n');
    if (isFirstRender) { process.stdout.write('\x1Bc'); isFirstRender = false; }
    else { process.stdout.write('\x1B[H'); }
    process.stdout.write(output);
    process.stdout.write('\x1B[J');
}

// ─── [ELITE] LCU WebSocket ──────────────────────────────────
export function connectToLCU(
    creds: LCUCredentials, cache: UserCache, apiKey: string,
    onUpdate: (state: DraftState, picks: ScoredPick[], quality: DraftQuality, scout: EnemyScoutReport | null, combos: string[], lobbyMode: LobbyMode) => void,
    onEnd: () => void,
): WebSocket {
    const ws = new WebSocket(`wss://127.0.0.1:${creds.port}/`, {
        headers: { 'Authorization': `Basic ${Buffer.from(`riot:${creds.password}`).toString('base64')}` },
        rejectUnauthorized: false,
    });
    const scoutCache = new Map<number, EnemyScoutReport | null>();

    ws.on('open', () => {
        console.log('  ✅ Connected to League Client');
        console.log('  ⏳ Waiting for champion select…\n');
        ws.send(JSON.stringify([5, 'OnJsonApiEvent_lol-champ-select_v1_session']));
    });

    ws.on('message', async (data: WebSocket.Data) => {
        try {
            const msg = JSON.parse(data.toString());
            if (!Array.isArray(msg) || msg[0] !== 8) return;
            const payload = msg[2];
            if (!payload?.data) return;
            if ((payload.eventType as string) === 'Delete') { onEnd(); return; }

            const draftState = parseLCUSession(payload.data as LCURawSession, cache.champIdMap);
            const myPos = normalizePosition(draftState.localPlayerPosition);
            const lobbyMode = detectLobbyMode(draftState, myPos);

            // Find enemy in lane
            let enemyInLane: string | null = null;
            let enemyLaneSummonerId: number | null = null;
            for (const e of draftState.enemies) {
                if (e.championName !== 'None' && normalizePosition(e.assignedPosition) === myPos) {
                    enemyInLane = e.championName; enemyLaneSummonerId = e.summonerId; break;
                }
            }

            // Hunter mode: scout enemy
            let enemyScout: EnemyScoutReport | null = null;
            if (lobbyMode === 'HUNTER' && enemyLaneSummonerId && !scoutCache.has(enemyLaneSummonerId)) {
                enemyScout = await scoutEnemy(String(enemyLaneSummonerId), cache.platform, apiKey);
                scoutCache.set(enemyLaneSummonerId, enemyScout);
            } else if (enemyLaneSummonerId) {
                enemyScout = scoutCache.get(enemyLaneSummonerId) ?? null;
            }

            const bannedIds = new Set(draftState.bannedChampionIds);
            const unavailable = buildUnavailableSet(bannedIds, draftState.allies, draftState.enemies, cache.champIdMap);
            const teamComp = analyzeTeamComp(draftState.allies);
            const tempoAnalysis = analyzeTeamTempo(draftState.allies);
            const enemyHasTanks = draftState.enemies.some(e => e.championName !== 'None' && isTank(e.championName));

            // Enemy comp info with dive detection
            const enemyChampNames = draftState.enemies.filter(e => e.championName !== 'None').map(e => e.championName);
            const archetype = detectEnemyArchetype(enemyChampNames);
            const enemyCompInfo = {
                assassinCount: draftState.enemies.filter(e => e.championName !== 'None' && getChampionMeta(e.championName).classes.includes('Assassin')).length,
                squishyCount: draftState.enemies.filter(e => e.championName !== 'None' && isSquishy(e.championName)).length,
                lacksWaveclear: draftState.enemies.filter(e => e.championName !== 'None' && hasLowWaveclear(e.championName)).length >= 3,
                isDiveHeavy: archetype === 'DIVE',
            };

            const picks = scorePicks(cache.impactMetrics, cache.matchupRecords, teamComp, tempoAnalysis, enemyInLane, unavailable, enemyCompInfo, lobbyMode);
            const bestScore = picks.length > 0 ? picks[0]!.compositeScore : 0;
            const quality = calculateDraftQuality(teamComp, tempoAnalysis, bestScore, enemyHasTanks);
            const combos = getComboBreakers(draftState.enemies);

            onUpdate(draftState, picks, quality, enemyScout, combos, lobbyMode);
        } catch { /* ignore malformed */ }
    });

    ws.on('error', (err) => console.error('  ❌ LCU error:', err.message));
    ws.on('close', () => {
        console.log('  🔌 LCU disconnected. Reconnecting in 3s…');
        setTimeout(() => connectToLCU(creds, cache, apiKey, onUpdate, onEnd), 3000);
    });
    return ws;
}

// Re-export
export { analyzeTeamTempo, buildUnavailableSet, detectLobbyMode };

/**
 * Riot API Endpoint Wrappers
 *
 * Uses riotClient for rate-limited, cached HTTP requests.
 * All endpoints use official Riot APIs only.
 */

import { riotFetch, platformBaseUrl, regionalBaseUrl, type RiotApiError } from './riotClient.js';

// ─── Types ───────────────────────────────────────────────────
export interface RiotAccount {
    puuid: string;
    gameName: string;
    tagLine: string;
}

export interface Summoner {
    id: string;
    accountId: string;
    puuid: string;
    profileIconId: number;
    summonerLevel: number;
}

export interface MatchParticipant {
    puuid: string;
    championName: string;
    championId: number;
    teamPosition: string; // TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY
    win: boolean;
    kills: number;
    deaths: number;
    assists: number;
    item0: number;
    item1: number;
    item2: number;
    item3: number;
    item4: number;
    item5: number;
    item6: number; // trinket
    goldEarned: number;
    totalDamageDealtToChampions: number;
    gameDuration: number;
}

export interface MatchInfo {
    gameVersion: string;
    gameDuration: number;
    gameMode: string;
    queueId: number;
    participants: MatchParticipant[];
}

export interface MatchData {
    metadata: { matchId: string; participants: string[] };
    info: MatchInfo;
}

export interface SpectatorParticipant {
    puuid: string;
    championId: number;
    teamId: number; // 100 or 200
    summonerId: string;
    riotId: string;
}

export interface SpectatorData {
    gameId: number;
    gameMode: string;
    participants: SpectatorParticipant[];
}

// ─── Account-V1 ──────────────────────────────────────────────
export async function getAccountByRiotId(
    gameName: string, tagLine: string, platform: string, apiKey: string,
): Promise<RiotAccount> {
    const base = regionalBaseUrl(platform);
    const url = `${base}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
    return riotFetch<RiotAccount>(url, apiKey, 30 * 60 * 1000); // cache 30min
}

// ─── Summoner-V4 ─────────────────────────────────────────────
export async function getSummonerByPuuid(
    puuid: string, platform: string, apiKey: string,
): Promise<Summoner> {
    const base = platformBaseUrl(platform);
    const url = `${base}/lol/summoner/v4/summoners/by-puuid/${puuid}`;
    return riotFetch<Summoner>(url, apiKey, 30 * 60 * 1000);
}

// ─── Match-V5 ────────────────────────────────────────────────
export async function getMatchIds(
    puuid: string, platform: string, apiKey: string,
    count = 50, queue?: number,
): Promise<string[]> {
    const base = regionalBaseUrl(platform);
    let url = `${base}/lol/match/v5/matches/by-puuid/${puuid}/ids?count=${count}`;
    if (queue !== undefined) url += `&queue=${queue}`;
    return riotFetch<string[]>(url, apiKey, 10 * 60 * 1000); // cache 10min
}

export async function getMatch(
    matchId: string, platform: string, apiKey: string,
): Promise<MatchData> {
    const base = regionalBaseUrl(platform);
    const url = `${base}/lol/match/v5/matches/${matchId}`;
    return riotFetch<MatchData>(url, apiKey, 60 * 60 * 1000); // cache 1hr (matches don't change)
}

// ─── Spectator-V5 ────────────────────────────────────────────
export async function getActiveGame(
    puuid: string, platform: string, apiKey: string,
): Promise<SpectatorData | null> {
    const base = platformBaseUrl(platform);
    const url = `${base}/lol/spectator/v5/active-games/by-summoner/${puuid}`;
    try {
        return await riotFetch<SpectatorData>(url, apiKey, 60 * 1000); // cache 1min
    } catch (err) {
        const e = err as RiotApiError;
        if (e.status === 404) return null; // not in game
        throw err;
    }
}

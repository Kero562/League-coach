/**
 * Draft Scout — Type Definitions (Elite Final Edition)
 *
 * All interfaces for the standalone Draft Scout CLI tool.
 * Completely isolated from the main bot codebase.
 */

// ─── Champion Metadata ───────────────────────────────────────
export type DamageType = 'AD' | 'AP' | 'HYBRID';
export type Tempo = 'Early' | 'Mid' | 'Late';

export type ChampionClass =
    | 'Tank' | 'Fighter' | 'Assassin'
    | 'Mage' | 'Marksman' | 'Support' | 'Enchanter';

export interface ChampionMeta {
    name: string;
    damageType: DamageType;
    classes: ChampionClass[];
    tempo: Tempo;
}

// ─── [ELITE] Pool Tier ───────────────────────────────────────
/** WARM: last 10 games (1.2x) · COMFORT: last 100 games (1.0x) · RUSTY: mastery only (0.8x) */
export type PoolTier = 'WARM' | 'COMFORT' | 'RUSTY';

// ─── [ELITE] Lobby Mode ─────────────────────────────────────
/** HUNTER: enemy identity visible · TACTICIAN: enemy picked, anonymous · BLIND: no enemy pick */
export type LobbyMode = 'HUNTER' | 'TACTICIAN' | 'BLIND';

// ─── [ELITE] Enemy Archetype ─────────────────────────────────
export type EnemyArchetype = 'DIVE' | 'POKE' | 'SPLIT' | 'TEAMFIGHT' | 'UNKNOWN';

// ─── [ELITE] Mastery Entry (champion-mastery-v4) ─────────────
export interface MasteryEntry {
    championId: number;
    championName: string;
    championLevel: number;
    championPoints: number;
}

// ─── [ELITE] Stripped Match (RAM-optimized) ───────────────────
/** Only the fields we keep per participant — everything else discarded */
export interface StrippedParticipant {
    puuid: string;
    championName: string;
    teamPosition: string;
    win: boolean;
    kills: number;
    deaths: number;
    assists: number;
    totalDamageDealtToChampions: number;
    goldEarned: number;
    damageDealtToTurrets: number;
    totalMinionsKilled: number;
    neutralMinionsKilled: number;
    teamId: number;
    gameDuration: number;
}

// ─── [ELITE] Patch Metadata ─────────────────────────────────
export type PatchStatus = 'BUFFED' | 'NERFED' | 'UNCHANGED';

export interface PatchMeta {
    currentVersion: string;
    /** Map of championName → PatchStatus */
    champions: Map<string, PatchStatus>;
}

// ─── [ELITE] User Cache (zero API calls during draft) ────────
export interface UserCache {
    puuid: string;
    platform: string;
    /** Stripped participant data from last 100 games */
    matchData: StrippedParticipant[];
    /** Impact metrics computed from matchData */
    impactMetrics: ImpactMetrics[];
    /** Matchup records computed from matchData */
    matchupRecords: MatchupRecord[];
    /** Top 20 mastery champions */
    mastery: MasteryEntry[];
    /** Patch buff/nerf status */
    patch: PatchMeta;
    /** Champion ID → Name map */
    champIdMap: ChampionIdMap;
}

// ─── Impact Metrics (per champion) ───────────────────────────
export type ImpactGrade = 'S+' | 'S' | 'A' | 'B' | 'C' | 'D' | 'FRAUD';

export interface ImpactMetrics {
    championName: string;
    gamesPlayed: number;
    wins: number;
    losses: number;
    winRate: number;
    avgKDA: number;
    avgDGR: number;
    avgObjectiveEfficiency: number;
    avgKP: number;
    avgCSPerMin: number;
    avgTurretDamage: number;
    avgGoldEarned: number;
    avgDeaths: number;
    /** True if user's turret damage is in the top 10th percentile */
    isObjectiveCarry: boolean;
    isCarry: boolean;
    isFraud: boolean;
    /** Avg share of team deaths this user accounts for */
    deathShare: number;
    grade: ImpactGrade;
    /** Pool tier: WARM (last 10) / COMFORT (11-100) / RUSTY (mastery only) */
    poolTier: PoolTier;
    /** Mastery level from champion-mastery-v4 (0 if not in top 20) */
    masteryLevel: number;
    /** Patch status for this champion */
    patchStatus: PatchStatus;
}

// ─── Enemy Scout Report ─────────────────────────────────────
export interface EnemyScoutReport {
    enemyName: string;
    mainChampion: string;
    mainGames: number;
    mainPickRate: number;
    mainWinRate: number;
    isOneTrick: boolean;
    suggestedBan: string | null;
    champPool: Array<{ name: string; games: number; winRate: number }>;
}

// ─── Matchup Record ──────────────────────────────────────────
export interface MatchupRecord {
    enemyChampion: string;
    ourChampion: string;
    gamesPlayed: number;
    wins: number;
    winRate: number;
    avgDGR: number;
}

// ─── Draft State (from LCU) ─────────────────────────────────
export interface DraftPlayer {
    cellId: number;
    championId: number;
    championName: string;
    teamId: number;
    assignedPosition: string;
    summonerId: number;
    isLocalPlayer: boolean;
}

export interface DraftState {
    phase: string;
    allies: DraftPlayer[];
    enemies: DraftPlayer[];
    localPlayerPosition: string;
    bannedChampionIds: number[];
}

// ─── Team Comp Analysis ──────────────────────────────────────
export interface TeamCompAnalysis {
    adCount: number;
    apCount: number;
    hybridCount: number;
    tankCount: number;
    totalPicked: number;
    adRatio: number;
    isADHeavy: boolean;
    lacksTank: boolean;
    assassinCount: number;
    squishyCount: number;
}

// ─── Scored Pick (Elite output) ──────────────────────────────
export interface ScoredPick {
    rank: number;
    championName: string;
    compositeScore: number;
    impactGrade: ImpactGrade;
    poolTier: PoolTier;
    patchTag: string;          // "⬆BUFF" | "⬇NERF" | "😴RUST" | ""
    winCondition: string;
    reason: string;
}

// ─── Draft Quality ───────────────────────────────────────────
export interface DraftQuality {
    score: number;
    shouldDodge: boolean;
    warnings: string[];
}

// ─── LCU Credentials ────────────────────────────────────────
export interface LCUCredentials {
    port: number;
    password: string;
    pid: number;
    protocol: string;
}

// ─── Riot API Raw Match (full — gets stripped immediately) ───
export interface RiotMatchParticipant {
    puuid: string;
    championName: string;
    teamPosition: string;
    win: boolean;
    kills: number;
    deaths: number;
    assists: number;
    totalDamageDealtToChampions: number;
    goldEarned: number;
    damageDealtToTurrets: number;
    totalMinionsKilled: number;
    neutralMinionsKilled: number;
    teamId: number;
    timePlayed: number;
}

export interface RiotMatchInfo {
    queueId: number;
    gameDuration: number;
    participants: RiotMatchParticipant[];
}

export interface RiotMatchData {
    metadata: { matchId: string };
    info: RiotMatchInfo;
}

// ─── Champion ID → Name ─────────────────────────────────────
export type ChampionIdMap = Map<number, string>;

// ─── Position Mapping ────────────────────────────────────────
export function normalizePosition(pos: string): string {
    return pos?.toLowerCase()
        .replace('mid', 'middle')
        .replace('sup', 'utility')
        .replace('bot', 'bottom')
        .replace('jg', 'jungle') ?? '';
}

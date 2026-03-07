#!/usr/bin/env node
/**
 * Draft Scout — CLI Entry Point (Elite Final Edition v5.0)
 *
 * Standalone process:
 *  1. Loads .env for RIOT_API_KEY
 *  2. Prompts for Riot ID & platform
 *  3. [ELITE] Parallel init via buildUserCache() — 100 matches, mastery 20, patch
 *  4. [ELITE] Cache summary: WARM / COMFORT / RUSTY counts + patch + buff/nerf
 *  5. [ELITE] 3 Lobby Modes: Hunter / Tactician / Blind
 *  6. Connects to LCU WebSocket for live draft updates
 *
 * Run:  npm run scout
 */

import 'dotenv/config';
import { createInterface } from 'node:readline';
import {
    resolvePuuid,
    buildUserCache,
    readLockfile,
    connectToLCU,
    scorePicks,
    analyzeTeamComp,
    analyzeTeamTempo,
    calculateDraftQuality,
    printSuggestions,
    getComboBreakers,
} from './engine.js';
import type { DraftState, ScoredPick, DraftQuality, EnemyScoutReport, LobbyMode } from './types.js';

// ─── Helpers ─────────────────────────────────────────────────

function ask(prompt: string, fallback?: string): Promise<string> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => {
        rl.question(prompt, answer => { rl.close(); resolve(answer.trim() || fallback || ''); });
    });
}

function banner(): void {
    console.log();
    console.log('╔═══════════════════════════════════════════════════════════════════════════╗');
    console.log('║         ⚔️  DRAFT SCOUT ELITE — The Player Brain Engine                  ║');
    console.log('║  Deep Memory · Mastery 2.0 · Fraud Detector · 3 Lobby Modes   (v5.0)    ║');
    console.log('╚═══════════════════════════════════════════════════════════════════════════╝');
    console.log();
}

// ─── Main ────────────────────────────────────────────────────

async function main(): Promise<void> {
    banner();

    const apiKey = process.env.RIOT_API_KEY;
    if (!apiKey) { console.error('❌ RIOT_API_KEY is not set. Add it to your .env file.'); process.exit(1); }

    const riotIdRaw = await ask('  Enter your Riot ID (e.g. Player#EUW): ');
    if (!riotIdRaw.includes('#')) { console.error('❌ Invalid format. Use:  GameName#TagLine'); process.exit(1); }
    const [gameName, tagLine] = riotIdRaw.split('#') as [string, string];
    const platform = await ask('  Platform (default: euw1): ', 'euw1');

    console.log();
    console.log('━'.repeat(75));

    // Resolve PUUID
    console.log('🔍 Resolving account…');
    let puuid: string;
    try {
        puuid = await resolvePuuid(gameName, tagLine, platform, apiKey);
        console.log(`  ✅ PUUID: ${puuid.slice(0, 12)}…`);
    } catch (err) {
        console.error('❌ Failed to resolve Riot ID:', (err as Error).message);
        process.exit(1);
    }

    // [ELITE] Build the entire cache in parallel
    console.log();
    console.log('⚡ ELITE INIT — Building complete player brain…');
    console.log('  ┌ 100-match deep memory · Top 20 mastery · Patch stat diff');
    console.log('  └ All via Promise.all + batch-10 match loading');
    console.log();

    const cache = await buildUserCache(puuid, platform, apiKey);

    // Cache summary
    console.log();
    console.log('━'.repeat(75));
    console.log('🧠 PLAYER BRAIN BUILT — Zero API calls during draft');
    console.log();

    const warmCount = cache.impactMetrics.filter(m => m.poolTier === 'WARM').length;
    const comfortCount = cache.impactMetrics.filter(m => m.poolTier === 'COMFORT').length;
    const rustyCount = cache.impactMetrics.filter(m => m.poolTier === 'RUSTY').length;

    console.log(`  🔥 WARM pool:    ${warmCount} champion(s)  — last 10 games (1.2x boost)`);
    console.log(`  ✅ COMFORT pool: ${comfortCount} champion(s)  — last 100 games (1.0x)`);
    console.log(`  😴 RUSTY pool:   ${rustyCount} champion(s)  — mastery ≥5, no recent games (0.8x)`);
    console.log(`  📋 Patch:        ${cache.patch.currentVersion}`);

    const buffed = cache.impactMetrics.filter(m => m.patchStatus === 'BUFFED');
    const nerfed = cache.impactMetrics.filter(m => m.patchStatus === 'NERFED');
    const frauds = cache.impactMetrics.filter(m => m.isFraud);
    const objCarries = cache.impactMetrics.filter(m => m.isObjectiveCarry);

    if (buffed.length > 0) console.log(`  ⬆️  BUFFED:       ${buffed.map(m => m.championName).join(', ')} (1.1x)`);
    if (nerfed.length > 0) console.log(`  ⬇️  NERFED:       ${nerfed.map(m => m.championName).join(', ')} (0.9x)`);
    if (frauds.length > 0) console.log(`  ⚠️  FRAUD:        ${frauds.map(m => m.championName).join(', ')}`);
    if (objCarries.length > 0) console.log(`  🏗️  OBJ CARRY:   ${objCarries.map(m => m.championName).join(', ')}`);

    console.log();

    // Top impact
    if (cache.impactMetrics.length > 0) {
        console.log('  📊 Top Impact (WARM):');
        for (const s of cache.impactMetrics.filter(m => m.poolTier === 'WARM').slice(0, 5)) {
            const tags = [
                s.isFraud ? '⚠️FRAUD' : '',
                s.isCarry && !s.isFraud ? '🏆CARRY' : '',
                s.isObjectiveCarry ? '🏗️OBJ' : '',
                s.deathShare > 0.35 ? '💀DEATHS' : '',
                s.patchStatus !== 'UNCHANGED' ? s.patchStatus : '',
            ].filter(Boolean).join(' ');
            console.log(
                `     ${s.championName.padEnd(16)} ${s.gamesPlayed}G  ${Math.round(s.winRate * 100)}%WR  DGR:${s.avgDGR}  Grade:${s.grade}  M${s.masteryLevel}  ${tags}`,
            );
        }
        if (cache.impactMetrics.length > 5) console.log(`     … and ${cache.impactMetrics.length - 5} more`);
    }

    console.log();
    console.log(`  ✅ ${cache.matchupRecords.length} matchup records | ${cache.mastery.length} mastery entries`);
    console.log();
    console.log('━'.repeat(75));

    // Connect to LCU
    console.log('🔌 Looking for League Client lockfile…');
    const customLockfile = process.env.LEAGUE_LOCKFILE_PATH;
    const creds = readLockfile(customLockfile);
    const poolSummary = { warm: warmCount, comfort: comfortCount, rusty: rustyCount };

    if (creds) {
        console.log(`  ✅ Found LCU on port ${creds.port}`);
        console.log('  🔍 Lobby Modes: HUNTER (scouting) · TACTICIAN (archetype) · BLIND (safe picks)');
        console.log();

        connectToLCU(
            creds, cache, apiKey,
            (state: DraftState, picks: ScoredPick[], quality: DraftQuality, scout: EnemyScoutReport | null, combos: string[], lobbyMode: LobbyMode) => {
                printSuggestions(picks, state, quality, scout, combos, cache.patch.currentVersion, poolSummary, lobbyMode);
            },
            () => { console.log('\n  📋 Draft ended. Waiting for next champion select…\n'); },
        );
    } else {
        console.log('  ⚠️  League Client not found. Running in offline preview mode.');
        console.log('  💡 Set LEAGUE_LOCKFILE_PATH in .env if your install is non-standard.');
        console.log();

        const teamComp = analyzeTeamComp([]);
        const tempoAnalysis = analyzeTeamTempo([]);
        const picks = scorePicks(
            cache.impactMetrics, cache.matchupRecords, teamComp, tempoAnalysis,
            null, new Set(),
            { assassinCount: 0, squishyCount: 0, lacksWaveclear: false, isDiveHeavy: false },
            'BLIND',
        );
        const bestScore = picks.length > 0 ? picks[0]!.compositeScore : 0;
        const quality = calculateDraftQuality(teamComp, tempoAnalysis, bestScore, false);
        printSuggestions(picks, null, quality, null, [], cache.patch.currentVersion, poolSummary, 'BLIND');

        console.log('  ℹ️  Showing top pool picks (BLIND mode). Start the client for full scouting.');
        console.log();
    }
}

// ─── Run ─────────────────────────────────────────────────────
main().catch(err => { console.error('💥 Fatal error:', err); process.exit(1); });

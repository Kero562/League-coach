/**
 * Comp Inference Engine
 *
 * Analyzes enemy team composition traits and recommends item adjustments.
 * Uses champion trait data + item category knowledge.
 */

import { getChampionTraits, type CompTrait } from '../data/champions.js';
import { getChampionsByKey } from '../data/ddragon.js';
import type { SpectatorData } from '../api/endpoints.js';

// ─── Comp Profile ────────────────────────────────────────────
export interface CompProfile {
    healerCount: number;
    assassinCount: number;
    tankCount: number;
    apCount: number;
    adCount: number;
    shielderCount: number;
    hardCcCount: number;
    pokeCount: number;
    splitPushCount: number;
    enemyChampionNames: string[];
}

/**
 * Analyze enemy team composition from spectator data.
 * Unknown championIds (e.g., new champions not yet in Data Dragon)
 * get a fallback name like "Champion(123)" and zero traits — this
 * never crashes the pipeline.
 */
export async function analyzeEnemyComp(
    spectatorData: SpectatorData,
    playerPuuid: string,
): Promise<CompProfile> {
    const champsByKey = await getChampionsByKey();

    // Find the player's team
    const playerEntry = spectatorData.participants.find(p => p.puuid === playerPuuid);
    const playerTeam = playerEntry?.teamId ?? 100;
    const enemyTeam = playerTeam === 100 ? 200 : 100;

    // Get enemy champions
    const enemies = spectatorData.participants.filter(p => p.teamId === enemyTeam);
    const enemyNames: string[] = [];

    const profile: CompProfile = {
        healerCount: 0, assassinCount: 0, tankCount: 0,
        apCount: 0, adCount: 0, shielderCount: 0,
        hardCcCount: 0, pokeCount: 0, splitPushCount: 0,
        enemyChampionNames: [],
    };

    for (const enemy of enemies) {
        const champData = champsByKey.get(enemy.championId);
        const name = champData?.id ?? `Champion(${enemy.championId})`;
        enemyNames.push(name);

        const traits = getChampionTraits(name);
        for (const trait of traits) {
            switch (trait) {
                case 'healer': profile.healerCount++; break;
                case 'assassin': profile.assassinCount++; break;
                case 'tank': profile.tankCount++; break;
                case 'ap_carry': profile.apCount++; break;
                case 'ad_carry': profile.adCount++; break;
                case 'shielder': profile.shielderCount++; break;
                case 'hard_cc': profile.hardCcCount++; break;
                case 'poke': profile.pokeCount++; break;
                case 'split_push': profile.splitPushCount++; break;
            }
        }
    }

    profile.enemyChampionNames = enemyNames;
    return profile;
}

// ─── Adjustments ─────────────────────────────────────────────
export interface CompAdjustment {
    trigger: string;       // e.g., "2+ healers detected"
    recommendation: string; // e.g., "Build anti-heal (Morellonomicon / Mortal Reminder) by 2nd item"
    priority: 'high' | 'medium' | 'low';
}

export function inferAdjustments(comp: CompProfile, playerRole: string): CompAdjustment[] {
    const adjustments: CompAdjustment[] = [];

    // ── Anti-heal ──────────────────────────────────────────
    if (comp.healerCount >= 2) {
        adjustments.push({
            trigger: `${comp.healerCount} healing/sustain champions detected`,
            recommendation: '🩹 Build **Grievous Wounds** by 2nd item (Morellonomicon for AP, Mortal Reminder for AD, Thornmail if tank)',
            priority: 'high',
        });
    } else if (comp.healerCount === 1) {
        adjustments.push({
            trigger: '1 healing champion detected',
            recommendation: '🩹 Consider **Grievous Wounds** by 3rd item if they snowball',
            priority: 'medium',
        });
    }

    // ── Heavy AP ───────────────────────────────────────────
    if (comp.apCount >= 3) {
        adjustments.push({
            trigger: `${comp.apCount} AP champions — heavy magic damage`,
            recommendation: '🛡️ Prioritize **MR** (Spirit Visage, Force of Nature, Maw of Malmortius)',
            priority: 'high',
        });
    } else if (comp.apCount >= 2 && comp.adCount <= 1) {
        adjustments.push({
            trigger: 'AP-skewed comp',
            recommendation: '🛡️ Consider early **MR** boots or defensive MR item',
            priority: 'medium',
        });
    }

    // ── Heavy AD ───────────────────────────────────────────
    if (comp.adCount >= 3) {
        adjustments.push({
            trigger: `${comp.adCount} AD champions — heavy physical damage`,
            recommendation: '🛡️ Prioritize **Armor** (Plated Steelcaps, Randuin\'s, Frozen Heart)',
            priority: 'high',
        });
    }

    // ── Tank-heavy → %pen ──────────────────────────────────
    if (comp.tankCount >= 2) {
        adjustments.push({
            trigger: `${comp.tankCount} tanks/bruisers detected`,
            recommendation: '⚔️ Build **% penetration** early (Void Staff for AP, Lord Dominik\'s for AD, BOTRK for on-hit)',
            priority: 'high',
        });
    }

    // ── Assassins → defensive ──────────────────────────────
    if (comp.assassinCount >= 2) {
        adjustments.push({
            trigger: `${comp.assassinCount} assassins on enemy team`,
            recommendation: '🛡️ Consider **Stopwatch / Zhonya\'s / Guardian Angel** early for survival',
            priority: 'high',
        });
    } else if (comp.assassinCount === 1 && (playerRole === 'bot' || playerRole === 'mid')) {
        adjustments.push({
            trigger: '1 assassin threat (you\'re a priority target)',
            recommendation: '🛡️ Keep **Stopwatch** timing in mind; consider defensive boots',
            priority: 'medium',
        });
    }

    // ── Shields → anti-shield ──────────────────────────────
    if (comp.shielderCount >= 2) {
        adjustments.push({
            trigger: `${comp.shielderCount} shielding champions`,
            recommendation: '💥 Consider **Serpent\'s Fang** (AD) or anti-shield options to cut through shields',
            priority: 'medium',
        });
    }

    // ── Hard CC → tenacity ─────────────────────────────────
    if (comp.hardCcCount >= 3) {
        adjustments.push({
            trigger: `${comp.hardCcCount} hard CC champions`,
            recommendation: '🏃 Prioritize **Mercury\'s Treads** + **Legend: Tenacity**; consider QSS if needed',
            priority: 'high',
        });
    } else if (comp.hardCcCount >= 2) {
        adjustments.push({
            trigger: `${comp.hardCcCount} CC-heavy champions`,
            recommendation: '🏃 Consider **Mercury\'s Treads** for tenacity',
            priority: 'medium',
        });
    }

    // Sort by priority
    const order = { high: 0, medium: 1, low: 2 };
    adjustments.sort((a, b) => order[a.priority] - order[b.priority]);

    return adjustments;
}

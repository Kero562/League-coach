/**
 * Build Merger
 *
 * Merges player history (core items) with enemy comp adjustments
 * into a single ordered build path for the current match.
 *
 * Rules:
 * - At most 2 forced pivots + boots recommendation
 * - Prioritizes: anti-heal > defensive survival > %pen
 * - Outputs explicit ordered steps: start → recall → core 1–3 → situational
 */

import type { CompProfile, CompAdjustment } from '../live/compInference.js';
import type { CoreStats, LiveMatchBuild, BuildStep, PivotRule } from './types.js';

// ─── Starter Items by Role ───────────────────────────────────
const ROLE_STARTERS: Record<string, { item: string; reason: string }> = {
    top: { item: "Doran's Blade / Doran's Shield", reason: 'Standard top lane start' },
    jg: { item: 'Gustwalker / Scorchclaw / Mosstomper', reason: 'Jungle pet start' },
    mid: { item: "Doran's Ring / Doran's Blade", reason: 'Standard mid lane start' },
    bot: { item: "Doran's Blade", reason: 'Standard ADC start' },
    sup: { item: "Spellthief's / Relic Shield / Steel Shoulderguards", reason: 'Support item start' },
};

// ─── Boots Logic ─────────────────────────────────────────────
interface BootsChoice { name: string; reason: string }

function selectBoots(comp: CompProfile | null, role: string): BootsChoice {
    if (!comp) {
        // Default boots by role
        if (role === 'bot') return { name: "Berserker's Greaves", reason: 'Standard ADC attack speed boots' };
        if (role === 'sup') return { name: "Boots of Swiftness / Ionian Boots", reason: 'Utility boots for support' };
        return { name: "Ionian Boots / Sorcerer's Shoes", reason: 'Default boots choice' };
    }

    // Heavy CC → Mercury's Treads
    if (comp.hardCcCount >= 3) {
        return { name: "Mercury's Treads", reason: `${comp.hardCcCount} hard CC champions — tenacity is critical` };
    }

    // Heavy AD → Plated Steelcaps
    if (comp.adCount >= 3) {
        return { name: 'Plated Steelcaps', reason: `${comp.adCount} AD champions — armor reduces auto-attack damage` };
    }

    // AP-heavy (non-ADC roles)
    if (comp.apCount >= 3 && role !== 'bot') {
        return { name: "Mercury's Treads", reason: `${comp.apCount} AP champions — MR + tenacity` };
    }

    // Role defaults
    if (role === 'bot') return { name: "Berserker's Greaves", reason: 'Standard ADC attack speed' };
    if (role === 'jg') return { name: "Ionian Boots / Boots of Swiftness", reason: 'CDR/mobility for jungler' };

    return { name: "Sorcerer's Shoes / Ionian Boots", reason: 'Best general-purpose boots for carry role' };
}

// ─── Pivot Rules ─────────────────────────────────────────────

interface RankedPivot extends PivotRule {
    priority: number; // lower = higher priority
}

function generatePivots(comp: CompProfile): PivotRule[] {
    const candidates: RankedPivot[] = [];

    // Priority 1: Anti-heal
    if (comp.healerCount >= 2) {
        candidates.push({
            priority: 1,
            condition: `${comp.healerCount} healing champions on enemy team`,
            action: 'Build Grievous Wounds by 2nd item (Morellonomicon for AP / Mortal Reminder for AD / Thornmail for tank)',
        });
    } else if (comp.healerCount === 1) {
        candidates.push({
            priority: 3,
            condition: '1 healing champion — consider if they snowball',
            action: 'Build Grievous Wounds by 3rd item if healer is fed',
        });
    }

    // Priority 2: Defensive survival vs primary threat
    if (comp.assassinCount >= 2) {
        candidates.push({
            priority: 2,
            condition: `${comp.assassinCount} assassins — you will be dove`,
            action: "Rush Stopwatch/Zhonya's or Guardian Angel by 2nd–3rd item",
        });
    }

    if (comp.apCount >= 3 && !candidates.some(c => c.action.includes('MR'))) {
        candidates.push({
            priority: 2,
            condition: `${comp.apCount} AP threats — heavy magic damage`,
            action: "Add MR item (Spirit Visage / Maw of Malmortius / Force of Nature) by 3rd slot",
        });
    }

    if (comp.adCount >= 3) {
        candidates.push({
            priority: 2,
            condition: `${comp.adCount} AD threats — heavy physical damage`,
            action: "Add Armor item (Randuin's / Frozen Heart / Deadman's) by 3rd slot",
        });
    }

    // Priority 3: %pen vs tanks
    if (comp.tankCount >= 2) {
        candidates.push({
            priority: 3,
            condition: `${comp.tankCount} tanks — need to cut through frontline`,
            action: "Build % pen by 2nd–3rd item (Void Staff for AP / Lord Dominik's for AD / BOTRK for on-hit)",
        });
    }

    // Priority 4: Anti-shield
    if (comp.shielderCount >= 2) {
        candidates.push({
            priority: 4,
            condition: `${comp.shielderCount} shielding champions`,
            action: "Consider Serpent's Fang (AD) to cut through shields",
        });
    }

    // Sort by priority, take top 2
    candidates.sort((a, b) => a.priority - b.priority);
    return candidates.slice(0, 2).map(({ condition, action }) => ({ condition, action }));
}

// ─── Main Merge ──────────────────────────────────────────────

export function mergeBuildPath(
    bestCore: CoreStats | null,
    altCore: CoreStats | null,
    comp: CompProfile | null,
    role: string,
    fallbackTier: 'A' | 'B' | 'C',
): LiveMatchBuild {
    const starter = ROLE_STARTERS[role] ?? ROLE_STARTERS.mid!;
    const boots = selectBoots(comp, role);
    const pivots = comp ? generatePivots(comp) : [];

    const steps: BuildStep[] = [];

    // Step 1: Start
    steps.push({ slot: 'Start', itemName: starter.item, reason: starter.reason });

    // Step 2: First recall — usually component of core 1
    if (bestCore && bestCore.core.itemNames.length > 0) {
        steps.push({ slot: 'First recall', itemName: `${boots.name} + component of ${bestCore.core.itemNames[0]}`, reason: 'Boots + core item component' });
    } else {
        steps.push({ slot: 'First recall', itemName: `${boots.name} + Long Sword / Amp Tome`, reason: 'Boots + stat component' });
    }

    // Steps 3–5: Core items
    if (bestCore) {
        for (let i = 0; i < bestCore.core.itemNames.length; i++) {
            const wr = (bestCore.smoothedWinrate * 100).toFixed(0);
            steps.push({
                slot: `Core ${i + 1}`,
                itemName: bestCore.core.itemNames[i]!,
                reason: i === 0
                    ? `${wr}% smoothed WR over ${bestCore.games} games (Tier ${fallbackTier})`
                    : undefined,
            });
        }
    } else {
        steps.push({ slot: 'Core 1', itemName: 'Build recommended items for your champion', reason: 'Insufficient match data' });
    }

    // Situational slot
    if (pivots.length > 0) {
        steps.push({ slot: 'Situational', itemName: 'See pivot rules below', reason: 'Adapt based on game state' });
    }

    // Alternate path (only if low confidence)
    let alternatePath: string[] | null = null;
    if (altCore && (fallbackTier !== 'A' || (bestCore && bestCore.games < 8))) {
        alternatePath = altCore.core.itemNames;
    }

    return { steps, boots, pivots, alternatePath };
}

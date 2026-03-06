/**
 * Coach — Build Critique, Situational Alternatives, & Game Plan
 *
 * Reasoning-first approach: uses champion archetype + enemy comp traits
 * to generate constructive feedback. Uses match data as a tiebreaker,
 * not the final authority.
 *
 * Off-meta builds are framed positively ("can work when…"),
 * never banned outright.
 */

import { getChampionTraits, CHAMPION_TRAITS, type CompTrait } from '../data/champions.js';
import type { CompProfile } from '../live/compInference.js';
import type { CoreStats } from './types.js';
import { getItems } from '../data/ddragon.js';

// ─── Item Validation ─────────────────────────────────────────

/** Normalize an item name for comparison: lowercase, strip punctuation and whitespace */
function normalizeItemName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Validate item names against the current Data Dragon item catalog.
 * Returns only names that exist in the catalog (matched via normalized form).
 */
export async function validateItemNames(names: string[]): Promise<string[]> {
    const items = await getItems();
    const knownNormalized = new Set(
        [...items.values()].map(i => normalizeItemName(i.name)),
    );
    return names.filter(n => knownNormalized.has(normalizeItemName(n)));
}

/**
 * Check if a champion has classified traits in our trait map.
 * Used to add disclaimers when coaching unmapped champions.
 */
function isChampionMapped(champion: string): boolean {
    const key = champion.toLowerCase().replace(/['\s.]/g, '');
    return key in CHAMPION_TRAITS;
}

// ─── Config ──────────────────────────────────────────────────
export const DATA_WEIGHT = 0.4;
export const INTUITION_WEIGHT = 0.6;

// ─── Output Types ────────────────────────────────────────────
export interface CoachingOutput {
    critiqueBullets: string[];
    pivotSuggestions: PivotSuggestion[];
    gamePlan: string;
    confidenceNote: string;
}

export interface PivotSuggestion {
    label: string;     // e.g., "🛡️ Defensive pivot"
    suggestion: string;
}

// ─── Last-Match Snapshot ─────────────────────────────────────
export interface LastMatchSnapshot {
    builtItems: string[];   // item names in slot order
    win: boolean;
    gameDuration: number;
    enemyChampions: string[];
}

// ─── Champion Archetype ──────────────────────────────────────
type Archetype = 'burst_mage' | 'dps_carry' | 'bruiser' | 'tank' | 'assassin' | 'enchanter' | 'utility' | 'general';

const ROLE_ARCHETYPES: Record<string, Archetype> = {
    top: 'bruiser', jg: 'bruiser', mid: 'burst_mage', bot: 'dps_carry', sup: 'enchanter',
};

function inferArchetype(champion: string, role: string): Archetype {
    const traits = getChampionTraits(champion);
    if (traits.includes('assassin')) return 'assassin';
    if (traits.includes('tank')) return 'tank';
    if (traits.includes('ad_carry') && role === 'bot') return 'dps_carry';
    if (traits.includes('ap_carry') && (role === 'mid' || role === 'sup')) return 'burst_mage';
    if (traits.includes('shielder') || traits.includes('healer')) return 'enchanter';
    return ROLE_ARCHETYPES[role] ?? 'general';
}

// ─── Win Condition Templates ─────────────────────────────────
const WIN_CONDITIONS: Record<Archetype, string> = {
    burst_mage: 'Land burst combos in teamfights; zone objectives with threat range; punish mis-positioned carries.',
    dps_carry: 'Farm safely to 2-item spike; play front-to-back teamfights; position behind frontline and focus closest target.',
    bruiser: 'Win lane, splitpush for pressure; join teamfights when you have advantage; look for flanks or TP plays.',
    tank: 'Engage teamfights; peel for carries; absorb cooldowns; front-to-back teamfighting.',
    assassin: 'Roam for kills; pick isolated targets; flank in teamfights; snowball early leads.',
    enchanter: 'Keep your carry alive; shield/heal through burst; position safely; ward aggressively.',
    utility: 'Enable your team; set up vision control; peel or engage based on team needs.',
    general: 'Play to your champion\'s strengths; adapt build to game state.',
};

// ─── Power Spike Templates ──────────────────────────────────
const POWER_SPIKES: Record<Archetype, string> = {
    burst_mage: 'Spike at 1st completed item (Lost Chapter mythic). Second spike at Deathcap/Void.',
    dps_carry: 'First real spike at 2 items. Third item is where you take over teamfights.',
    bruiser: 'Spike at 1st item completion. Strongest at 2 items before carries scale.',
    tank: 'You scale with levels and base stats; strong at L6 and L11. Sunfire cape spike is reliable.',
    assassin: 'Spike on 1st lethality/AP item. Strongest mid-game before defensive items go up.',
    enchanter: 'Spike when support item quest completes + first completed item. Strong in mid-game skirmishes.',
    utility: 'Power comes from team coordination and item actives, not raw stats.',
    general: 'Adapt to your champion\'s specific power spike timing.',
};

// ─── Build Comp Profile from Champion Names ──────────────────
/**
 * Build a lightweight CompProfile from a list of champion names using trait data.
 * Used for last-match critique when we have enemy champ names but no spectator data.
 */
export function buildCompFromNames(enemyChampionNames: string[]): CompProfile {
    const profile: CompProfile = {
        healerCount: 0, assassinCount: 0, tankCount: 0,
        apCount: 0, adCount: 0, shielderCount: 0,
        hardCcCount: 0, pokeCount: 0, splitPushCount: 0,
        enemyChampionNames,
    };

    for (const name of enemyChampionNames) {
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

    return profile;
}

// ─── Core Critique Generator ─────────────────────────────────

function generateCritique(
    champion: string,
    role: string,
    archetype: Archetype,
    core: CoreStats | null,
    comp: CompProfile | null,
    sampleSize: number,
    fallbackTier: 'A' | 'B' | 'C',
): string[] {
    const bullets: string[] = [];
    const coreNames = core?.core.itemNames ?? [];
    const coreNamesLower = coreNames.map(n => n.toLowerCase());

    // What the core accomplishes
    if (coreNames.length > 0) {
        const wr = core ? (core.smoothedWinrate * 100).toFixed(0) : '?';
        bullets.push(`Your core (${coreNames.join(' → ')}) has ${wr}% smoothed WR over ${core?.games ?? 0} games — ${core && core.games >= 8 ? 'solid sample' : 'small sample, lean on intuition'}.`);

        // Detect what the build provides
        const hasDefensive = coreNamesLower.some(n =>
            n.includes('zhonya') || n.includes('guardian') || n.includes('sterak') ||
            n.includes('spirit') || n.includes('randuin') || n.includes('dead man') ||
            n.includes('maw') || n.includes('shieldbow'));
        const hasAntiHeal = coreNamesLower.some(n =>
            n.includes('morello') || n.includes('mortal') || n.includes('thornmail') || n.includes('chempunk'));
        const hasPen = coreNamesLower.some(n =>
            n.includes('void') || n.includes('dominik') || n.includes('serylda') || n.includes('blade of'));

        if (!hasDefensive) {
            bullets.push('⚠️ No defensive item in core — you\'re betting on killing before being killed. Consider a survival option by 3rd item if behind or vs burst.');
        }
        if (!hasAntiHeal && comp && comp.healerCount >= 1) {
            const urgency = comp.healerCount >= 2 ? 'ASAP (1st–2nd item)' : 'by 3rd–4th item';
            bullets.push(`⚠️ No anti-heal in core, but enemy has ${comp.healerCount} healing source(s). Build Grievous Wounds ${urgency}.`);
        }
        if (!hasPen && comp && comp.tankCount >= 2) {
            bullets.push(`⚠️ No %penetration in core, but ${comp.tankCount} tanks on enemy team — you'll struggle to shred frontline without it.`);
        }
        if (hasDefensive) {
            bullets.push('✅ Defensive item in core — good survivability, but ensure you still hit damage spikes on time.');
        }
    } else {
        bullets.push('No item core data available — recommendations are based on champion archetype and enemy comp reasoning.');
    }

    // Comp-aware coaching (if comp available)
    if (comp) {
        if (comp.hardCcCount >= 3) {
            bullets.push(`Into ${comp.hardCcCount} CC-heavy champions, Tenacity is essential. Mercury's Treads + Legend: Tenacity rune. Consider QSS if a specific ult locks you down (Malz R, Skarner R).`);
        } else if (comp.hardCcCount >= 2) {
            bullets.push(`${comp.hardCcCount} CC threats — Mercury's Treads is worth considering even if you lose some offensive stats.`);
        }

        if (comp.assassinCount >= 2 && (role === 'bot' || role === 'mid')) {
            bullets.push(`${comp.assassinCount} assassins will target you. Position defensively in teamfights; Stopwatch timing is crucial. Buy it early even if Zhonya's/GA is your 3rd item.`);
        }

        if (comp.apCount >= 3 && role !== 'sup') {
            bullets.push(`Heavy AP team (${comp.apCount} AP threats) — an early MR component on 1st recall can win trades. Don't wait until 3rd item to address this.`);
        }

        if (comp.adCount >= 4) {
            bullets.push(`Full AD enemy team — Plated Steelcaps + early Seeker's/Chain Vest gives massive value. Armor stacking is very efficient here.`);
        }

        if (comp.shielderCount >= 2) {
            bullets.push(`${comp.shielderCount} shielding champs — Serpent's Fang (if AD) nullifies their peel. Time it before teamfight phase.`);
        }

        // Poke comp awareness
        if (comp.pokeCount >= 2) {
            bullets.push(`⚠️ ${comp.pokeCount} poke champions — you'll get whittled down before fights. Consider sustain (Doran's Shield, Second Wind) or hard engage to force fights on your terms.`);
        }

        // Splitpush threat awareness
        if (comp.splitPushCount >= 2) {
            bullets.push(`⚠️ ${comp.splitPushCount} splitpush threats on enemy team — ensure your build includes waveclear so you can match sidelane pressure. TP is valuable.`);
        }

        // Specific champion callouts
        for (const enemy of comp.enemyChampionNames) {
            const lc = enemy.toLowerCase().replace(/['\s.]/g, '');
            if (lc === 'malzahar') {
                bullets.push(`⚡ Malzahar on enemy team — QSS by 2nd–3rd item if his R decides fights. Don't delay it.`);
            }
            if (lc === 'vayne') {
                bullets.push(`⚡ Vayne deals %max HP true damage — stacking HP/armor won't help. Burst her before she kites you, or build mobility to reach her.`);
            }
            if (lc === 'fiora') {
                bullets.push(`⚡ Fiora shreds tanks with %max HP true damage — raw armor/HP stacking is less effective. Bramble Vest early can help; burst or CC-lock her.`);
            }
            if (lc === 'kayn' || lc === 'rhaast') {
                bullets.push(`⚡ Kayn can choose form — check if Red (Rhaast/bruiser → anti-heal) or Blue (assassin → defensive timing).`);
            }
            if (lc === 'skarner') {
                bullets.push(`⚡ Skarner R suppresses — QSS is a potential game-changer if he's targeting you. Evaluate after seeing his threat level.`);
            }
        }
    }

    // Archetype-specific coaching + power spikes
    switch (archetype) {
        case 'dps_carry':
            bullets.push(`🎯 ${POWER_SPIKES.dps_carry} Don't force fights before your first completed item unless you have a clear advantage.`);
            break;
        case 'assassin':
            bullets.push(`🎯 ${POWER_SPIKES.assassin} If the game goes late, find solo picks — don't teamfight front-to-back.`);
            break;
        case 'tank':
            bullets.push(`🎯 ${POWER_SPIKES.tank} Your job is to absorb key cooldowns and peel. Build for the biggest enemy threat first.`);
            break;
        case 'bruiser':
            bullets.push(`🎯 ${POWER_SPIKES.bruiser} Look for splitpush pressure or TP flanks. Build depends on whether you need to 1v1 or teamfight.`);
            break;
        case 'enchanter':
            bullets.push(`🎯 ${POWER_SPIKES.enchanter} Redemption/Mikael's timing wins fights. Position where you can't be caught.`);
            break;
        case 'burst_mage':
            bullets.push(`🎯 ${POWER_SPIKES.burst_mage} Look for picks on squishy targets and zone objectives with your threat range.`);
            break;
        case 'utility':
            bullets.push(`🎯 ${POWER_SPIKES.utility} Set up vision control and enable your team.`);
            break;
        case 'general':
            bullets.push(`🎯 ${POWER_SPIKES.general}`);
            break;
    }

    return bullets;
}

// ─── Situational Pivots Generator ────────────────────────────

function generatePivots(
    archetype: Archetype,
    role: string,
    comp: CompProfile | null,
): PivotSuggestion[] {
    const pivots: PivotSuggestion[] = [];

    // Boots rationale
    const bootsNote = comp && comp.hardCcCount >= 3
        ? "Mercury's Treads — tenacity is non-negotiable vs this much CC"
        : comp && comp.adCount >= 3
            ? "Plated Steelcaps — massive value vs full AD"
            : role === 'bot' ? "Berserker's Greaves (standard) or Defensive boots if being dove"
                : "Match-dependent: Sorcerer's/Ionian for aggression, Mercs/Steelcaps for defense";
    pivots.push({ label: '👢 Boots', suggestion: bootsNote });

    // Defensive pivot
    const defPivot = archetype === 'dps_carry'
        ? "Guardian Angel or Shieldbow — buy when assassin threat becomes real, not reactively after dying"
        : archetype === 'burst_mage' || archetype === 'assassin'
            ? "Zhonya's Hourglass — essential vs dive/burst; build Stopwatch early even if full item is 3rd"
            : "Spirit Visage (vs AP) or Randuin's (vs crit) — choose based on primary threat, not generic 'tank stats'";
    pivots.push({ label: '🛡️ Defensive pivot', suggestion: defPivot });

    // Damage/pen pivot
    const penPivot = comp && comp.tankCount >= 2
        ? `% pen is mandatory vs ${comp.tankCount} tanks — Void Staff (AP) or Lord Dominik's (AD) by 2nd–3rd item`
        : "If enemy builds heavy resistances, pivot to % penetration. Don't complete your luxury item before addressing their armor/MR stack.";
    pivots.push({ label: '⚔️ Penetration pivot', suggestion: penPivot });

    // Utility pivot
    if (comp) {
        if (comp.healerCount >= 1) {
            const item = archetype === 'dps_carry' || archetype === 'bruiser'
                ? 'Mortal Reminder / Executioner\'s Calling'
                : archetype === 'tank' ? 'Thornmail' : 'Morellonomicon / Oblivion Orb';
            pivots.push({
                label: '🩹 Anti-heal',
                suggestion: `Build ${item}. ${comp.healerCount >= 2 ? 'Priority: early (1st–2nd item). Multiple heal sources make this non-optional.' : 'Can delay to 3rd if healer isn\'t fed.'}`,
            });
        }
        if (comp.hardCcCount >= 2) {
            pivots.push({
                label: '🏃 Tenacity / QSS',
                suggestion: `Mercury's Treads + Tenacity rune. ${comp.hardCcCount >= 3 ? 'Consider QSS if a specific ult locks you down.' : 'Merc Treads alone may suffice.'}`,
            });
        }
        if (comp.shielderCount >= 2) {
            pivots.push({
                label: '💥 Anti-shield',
                suggestion: "Serpent's Fang (AD) to cut through shield stacking. Time before teamfight phase begins.",
            });
        }
        // Poke pivot
        if (comp.pokeCount >= 2) {
            pivots.push({
                label: '🏥 Sustain vs poke',
                suggestion: "Start Doran's Shield + Second Wind. Consider early sustain item or engage tool to force fights instead of getting poked out.",
            });
        }
        // Splitpush pivot
        if (comp.splitPushCount >= 2) {
            pivots.push({
                label: '🏰 Anti-splitpush',
                suggestion: "Ensure waveclear in build. If you're the sidelane answer, consider Hullbreaker to match. If you're the teamfighter, force 5v4 when they split.",
            });
        }
    } else {
        pivots.push({
            label: '🔧 Utility',
            suggestion: 'Build anti-heal if enemy has sustain; build QSS if a specific CC ult decides fights; consider Serpent\'s Fang vs heavy shields.',
        });
    }

    return pivots.slice(0, 6); // max 6
}

// ─── Last-Match Critique ─────────────────────────────────────

function generateLastMatchCritique(
    snapshot: LastMatchSnapshot,
    recommended: string[],
    champion: string,
    role: string,
    archetype: Archetype,
): string[] {
    const critique: string[] = [];

    if (snapshot.builtItems.length === 0) return ['Could not parse last match items.'];

    const resultEmoji = snapshot.win ? '✅ Win' : '❌ Loss';
    const minutes = Math.floor(snapshot.gameDuration / 60);
    critique.push(`${resultEmoji} (${minutes} min) — you built: ${snapshot.builtItems.join(' → ')}`);

    // Build a comp profile from enemy champ names for comp-aware critique
    const comp = snapshot.enemyChampions.length > 0
        ? buildCompFromNames(snapshot.enemyChampions)
        : null;

    // Compare with recommended — order-aware
    if (recommended.length > 0) {
        const builtLower = snapshot.builtItems.map(n => n.toLowerCase());
        const recLower = recommended.map(n => n.toLowerCase());

        // Find items in recommended but not built
        const missed = recommended.filter(r => !builtLower.includes(r.toLowerCase()));
        if (missed.length > 0) {
            critique.push(`Consider: ${missed.join(', ')} — ${missed.length === 1 ? 'this item' : 'these items'} could address gaps in your build.`);
        }

        // Order-aware comparison: if items match but order differs
        for (let i = 0; i < Math.min(builtLower.length, recLower.length); i++) {
            if (builtLower[i] !== recLower[i] && recLower.includes(builtLower[i]!)) {
                const builtItem = snapshot.builtItems[i]!;
                const recItem = recommended[i]!;
                const slot = i === 0 ? '1st' : i === 1 ? '2nd' : `${i + 1}th`;
                // Give comp-aware reasoning if available
                let reason = 'it may spike earlier or address threats sooner';
                if (comp) {
                    if (comp.healerCount >= 2 && recItem.toLowerCase().includes('mortal') || recItem.toLowerCase().includes('morello')) {
                        reason = `enemy had ${comp.healerCount} healing sources — anti-heal timing matters`;
                    } else if (comp.hardCcCount >= 2 && recItem.toLowerCase().includes('merc')) {
                        reason = `enemy had ${comp.hardCcCount} CC threats — tenacity helps survive fights`;
                    }
                }
                critique.push(`You built ${builtItem} ${slot}; consider ${recItem} ${slot} instead — ${reason}.`);
                break; // only one order suggestion
            }
        }

        // Find items built but not recommended — off-meta framing
        const extra = snapshot.builtItems.filter(b => !recLower.includes(b.toLowerCase()));
        if (extra.length > 0) {
            for (const item of extra.slice(0, 2)) {
                // Suggest pairing for off-meta choices
                const pairingNote = getOffMetaPairing(item, archetype);
                critique.push(`You built ${item} — this can work when you're ahead or need a specific answer.${pairingNote} It's riskier when behind or vs comps that punish the lack of standard stats.`);
            }
        }
    }

    // Comp-aware critique using inferred comp from enemy champs
    if (comp) {
        const builtLower = snapshot.builtItems.map(n => n.toLowerCase());
        const hasAntiHeal = builtLower.some(n =>
            n.includes('morello') || n.includes('mortal') || n.includes('thornmail') || n.includes('chempunk'));
        const hasPen = builtLower.some(n =>
            n.includes('void') || n.includes('dominik') || n.includes('serylda'));

        if (comp.healerCount >= 2 && !hasAntiHeal) {
            critique.push(`❗ Enemy had ${comp.healerCount} healing sources and you didn't build anti-heal. This likely let them out-sustain in fights.`);
        }
        if (comp.tankCount >= 2 && !hasPen) {
            critique.push(`❗ Enemy had ${comp.tankCount} tanks and you didn't build %pen. You may have struggled to cut through frontline.`);
        }
        if (comp.hardCcCount >= 3) {
            const hasQss = builtLower.some(n => n.includes('mercurial') || n.includes('silvermere'));
            const hasMercs = builtLower.some(n => n.includes('mercury'));
            if (!hasQss && !hasMercs) {
                critique.push(`❗ Enemy had ${comp.hardCcCount} hard CC sources — Tenacity (Mercury's Treads) or QSS could have helped you stay in fights.`);
            }
        }
    } else {
        critique.push('_Enemy comp unknown for this match — critique is based on general best practices._');
    }

    return critique;
}

/** Get off-meta pairing suggestion based on item type + archetype */
function getOffMetaPairing(item: string, archetype: Archetype): string {
    const il = item.toLowerCase();
    if (il.includes('lethality') || il.includes('duskblade') || il.includes('collector') || il.includes('youmuu')) {
        if (archetype === 'bruiser' || archetype === 'tank') {
            return ' If you commit to this style, pair it with at least one durability/tenacity item so you survive long enough to use the damage.';
        }
    }
    if (il.includes('crit') || il.includes('infinity') || il.includes('phantom')) {
        if (archetype === 'bruiser') {
            return ' If you commit to crit, pair it with attack speed and lifesteal so you can actually DPS in extended fights.';
        }
    }
    return '';
}

// ─── Confidence Note ─────────────────────────────────────────

function buildConfidenceNote(sampleSize: number, fallbackTier: 'A' | 'B' | 'C', champion: string): string {
    const tierLabel = fallbackTier === 'A' ? 'champ+role' : fallbackTier === 'B' ? 'champ (any role)' : 'role (any champ)';
    const dataBlend = sampleSize >= 8
        ? `${Math.round(DATA_WEIGHT * 100)}% data + ${Math.round(INTUITION_WEIGHT * 100)}% archetype reasoning`
        : sampleSize >= 3
            ? `~${Math.round(DATA_WEIGHT * 50)}% data + ~${Math.round(100 - DATA_WEIGHT * 50)}% archetype reasoning (low sample → leaning on intuition)`
            : 'Primarily archetype reasoning (very few games on record)';

    let note = `${sampleSize} games (${tierLabel}) · ${dataBlend}`;
    if (!isChampionMapped(champion)) {
        note += ' · ⚠️ Champion traits not yet classified — coaching based on role archetype only.';
    }
    return note;
}

// ─── Main Entry Point ────────────────────────────────────────

export function generateCoaching(input: {
    champion: string;
    role: string;
    primaryCore: CoreStats | null;
    altCore: CoreStats | null;
    sampleSize: number;
    fallbackTier: 'A' | 'B' | 'C';
    comp: CompProfile | null;
    lastMatchSnapshot: LastMatchSnapshot | null;
    recommendedItems: string[];
}): CoachingOutput {
    const archetype = inferArchetype(input.champion, input.role);

    // Critique bullets
    const critiqueBullets = generateCritique(
        input.champion, input.role, archetype,
        input.primaryCore, input.comp,
        input.sampleSize, input.fallbackTier,
    );

    // Last-match critique (append)
    if (input.lastMatchSnapshot) {
        const lastCritique = generateLastMatchCritique(
            input.lastMatchSnapshot,
            input.recommendedItems,
            input.champion,
            input.role,
            archetype,
        );
        if (lastCritique.length > 0) {
            critiqueBullets.push('', '**Last match review:**');
            critiqueBullets.push(...lastCritique);
        }
    }

    // Situational pivots
    const pivotSuggestions = generatePivots(archetype, input.role, input.comp);

    // Game plan
    const basePlan = WIN_CONDITIONS[archetype];
    let gamePlan = basePlan;
    if (input.comp) {
        if (input.comp.assassinCount >= 2 && (input.role === 'bot' || input.role === 'mid')) {
            gamePlan += ' Play safe until your defensive item is online — you\'re a priority target.';
        }
        if (input.comp.tankCount >= 3) {
            gamePlan += ' Front-to-back fights favored — don\'t try to dive past the frontline.';
        }
        if (input.comp.pokeCount >= 2) {
            gamePlan += ' They want to poke you out — force all-ins or look for flanks to avoid their poke range.';
        }
        if (input.comp.splitPushCount >= 2) {
            gamePlan += ' Enemy has splitpush pressure — group for objectives or match their split with a strong duelist.';
        }
    }

    // Confidence
    const confidenceNote = buildConfidenceNote(input.sampleSize, input.fallbackTier, input.champion);

    return { critiqueBullets, pivotSuggestions, gamePlan, confidenceNote };
}

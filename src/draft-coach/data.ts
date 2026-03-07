/**
 * Draft Scout — Champion Data Dictionary (Elite Final Edition)
 *
 * Maps champion names → damage type + class tags + tempo (Early/Mid/Late).
 * Includes synergy pairs, waveclear, dive/anti-dive, and archetype helpers.
 * Standalone — does NOT import from the main bot codebase.
 */

import type { ChampionMeta, DamageType, ChampionClass, Tempo, EnemyArchetype } from './types.js';

// ─── Compact Entry Format ────────────────────────────────────
type Entry = [DamageType, ChampionClass[], Tempo];

const RAW: Record<string, Entry> = {
    // ── Tanks ──────────────────────────────────────────────
    ornn: ['AD', ['Tank'], 'Late'],
    malphite: ['AP', ['Tank', 'Mage'], 'Mid'],
    sejuani: ['AP', ['Tank'], 'Mid'],
    leona: ['AD', ['Tank', 'Support'], 'Early'],
    nautilus: ['AP', ['Tank', 'Support'], 'Early'],
    alistar: ['AD', ['Tank', 'Support'], 'Early'],
    braum: ['AD', ['Tank', 'Support'], 'Mid'],
    tahmkench: ['AD', ['Tank'], 'Mid'],
    chogath: ['AP', ['Tank', 'Mage'], 'Late'],
    sion: ['AD', ['Tank'], 'Late'],
    rammus: ['AD', ['Tank'], 'Mid'],
    amumu: ['AP', ['Tank'], 'Mid'],
    zac: ['AP', ['Tank'], 'Mid'],
    rell: ['AD', ['Tank', 'Support'], 'Mid'],
    ksante: ['AD', ['Tank', 'Fighter'], 'Mid'],
    poppy: ['AD', ['Tank', 'Fighter'], 'Early'],
    skarner: ['AD', ['Tank'], 'Mid'],
    maokai: ['AP', ['Tank', 'Support'], 'Mid'],
    drmundo: ['AD', ['Tank', 'Fighter'], 'Late'],

    // ── Fighters / Bruisers ───────────────────────────────
    aatrox: ['AD', ['Fighter'], 'Mid'],
    darius: ['AD', ['Fighter'], 'Early'],
    garen: ['AD', ['Fighter', 'Tank'], 'Mid'],
    sett: ['AD', ['Fighter', 'Tank'], 'Early'],
    mordekaiser: ['AP', ['Fighter'], 'Mid'],
    illaoi: ['AD', ['Fighter'], 'Mid'],
    urgot: ['AD', ['Fighter', 'Marksman'], 'Mid'],
    renekton: ['AD', ['Fighter'], 'Early'],
    jax: ['HYBRID', ['Fighter'], 'Late'],
    irelia: ['AD', ['Fighter', 'Assassin'], 'Mid'],
    fiora: ['AD', ['Fighter'], 'Late'],
    camille: ['AD', ['Fighter'], 'Mid'],
    gwen: ['AP', ['Fighter'], 'Late'],
    riven: ['AD', ['Fighter', 'Assassin'], 'Mid'],
    warwick: ['HYBRID', ['Fighter', 'Tank'], 'Early'],
    volibear: ['HYBRID', ['Fighter', 'Tank'], 'Early'],
    trundle: ['AD', ['Fighter', 'Tank'], 'Early'],
    nasus: ['AD', ['Fighter', 'Tank'], 'Late'],
    yorick: ['AD', ['Fighter'], 'Mid'],
    olaf: ['AD', ['Fighter'], 'Early'],
    udyr: ['HYBRID', ['Fighter', 'Tank'], 'Early'],
    xinzhao: ['AD', ['Fighter'], 'Early'],
    wukong: ['AD', ['Fighter'], 'Mid'],
    tryndamere: ['AD', ['Fighter'], 'Late'],
    viego: ['AD', ['Fighter', 'Assassin'], 'Mid'],
    belveth: ['AD', ['Fighter'], 'Late'],
    ambessa: ['AD', ['Fighter'], 'Mid'],

    // ── Assassins ─────────────────────────────────────────
    zed: ['AD', ['Assassin'], 'Early'],
    talon: ['AD', ['Assassin'], 'Early'],
    qiyana: ['AD', ['Assassin'], 'Early'],
    khazix: ['AD', ['Assassin'], 'Early'],
    rengar: ['AD', ['Assassin'], 'Early'],
    naafiri: ['AD', ['Assassin'], 'Early'],
    pyke: ['AD', ['Assassin', 'Support'], 'Early'],
    shaco: ['AD', ['Assassin'], 'Early'],
    katarina: ['AP', ['Assassin', 'Mage'], 'Mid'],
    akali: ['AP', ['Assassin'], 'Mid'],
    leblanc: ['AP', ['Assassin', 'Mage'], 'Early'],
    fizz: ['AP', ['Assassin', 'Mage'], 'Mid'],
    evelynn: ['AP', ['Assassin'], 'Mid'],
    ekko: ['AP', ['Assassin', 'Mage'], 'Mid'],
    diana: ['AP', ['Assassin', 'Mage'], 'Mid'],
    kassadin: ['AP', ['Assassin', 'Mage'], 'Late'],
    kayn: ['AD', ['Assassin', 'Fighter'], 'Mid'],
    masteryi: ['AD', ['Assassin'], 'Late'],
    nocturne: ['AD', ['Assassin'], 'Mid'],
    briar: ['AD', ['Assassin', 'Fighter'], 'Early'],

    // ── Mages ─────────────────────────────────────────────
    ahri: ['AP', ['Mage', 'Assassin'], 'Mid'],
    syndra: ['AP', ['Mage'], 'Mid'],
    orianna: ['AP', ['Mage', 'Support'], 'Mid'],
    viktor: ['AP', ['Mage'], 'Late'],
    lux: ['AP', ['Mage', 'Enchanter'], 'Mid'],
    veigar: ['AP', ['Mage'], 'Late'],
    annie: ['AP', ['Mage'], 'Early'],
    brand: ['AP', ['Mage'], 'Mid'],
    zyra: ['AP', ['Mage'], 'Mid'],
    velkoz: ['AP', ['Mage'], 'Mid'],
    xerath: ['AP', ['Mage'], 'Mid'],
    ziggs: ['AP', ['Mage'], 'Late'],
    cassiopeia: ['AP', ['Mage'], 'Late'],
    azir: ['AP', ['Mage', 'Marksman'], 'Late'],
    ryze: ['AP', ['Mage'], 'Mid'],
    taliyah: ['AP', ['Mage'], 'Mid'],
    malzahar: ['AP', ['Mage'], 'Mid'],
    vladimir: ['AP', ['Mage'], 'Late'],
    swain: ['AP', ['Mage', 'Fighter'], 'Mid'],
    sylas: ['AP', ['Mage', 'Assassin'], 'Mid'],
    heimerdinger: ['AP', ['Mage'], 'Mid'],
    hwei: ['AP', ['Mage'], 'Mid'],
    aurora: ['AP', ['Mage', 'Assassin'], 'Mid'],
    vex: ['AP', ['Mage'], 'Mid'],
    lissandra: ['AP', ['Mage'], 'Mid'],
    twistedfate: ['HYBRID', ['Mage'], 'Mid'],
    rumble: ['AP', ['Mage', 'Fighter'], 'Mid'],
    kennen: ['AP', ['Mage', 'Marksman'], 'Mid'],
    anivia: ['AP', ['Mage'], 'Late'],
    neeko: ['AP', ['Mage'], 'Mid'],
    seraphine: ['AP', ['Mage', 'Enchanter'], 'Mid'],

    // ── Marksmen / ADC ────────────────────────────────────
    jinx: ['AD', ['Marksman'], 'Late'],
    kaisa: ['HYBRID', ['Marksman'], 'Mid'],
    vayne: ['AD', ['Marksman'], 'Late'],
    caitlyn: ['AD', ['Marksman'], 'Early'],
    ezreal: ['AD', ['Marksman'], 'Mid'],
    jhin: ['AD', ['Marksman'], 'Mid'],
    draven: ['AD', ['Marksman'], 'Early'],
    lucian: ['AD', ['Marksman'], 'Early'],
    aphelios: ['AD', ['Marksman'], 'Late'],
    varus: ['AD', ['Marksman'], 'Mid'],
    kogmaw: ['HYBRID', ['Marksman'], 'Late'],
    tristana: ['AD', ['Marksman'], 'Mid'],
    xayah: ['AD', ['Marksman'], 'Mid'],
    samira: ['AD', ['Marksman', 'Assassin'], 'Mid'],
    zeri: ['AD', ['Marksman'], 'Late'],
    smolder: ['AD', ['Marksman'], 'Late'],
    ashe: ['AD', ['Marksman', 'Support'], 'Mid'],
    missfortune: ['AD', ['Marksman'], 'Early'],
    sivir: ['AD', ['Marksman'], 'Mid'],
    twitch: ['AD', ['Marksman', 'Assassin'], 'Late'],
    kalista: ['AD', ['Marksman'], 'Early'],
    nilah: ['AD', ['Marksman', 'Fighter'], 'Mid'],
    kindred: ['AD', ['Marksman'], 'Mid'],
    graves: ['AD', ['Marksman'], 'Mid'],
    corki: ['HYBRID', ['Marksman', 'Mage'], 'Mid'],
    mel: ['AP', ['Mage'], 'Mid'],

    // ── Enchanters / Supports ─────────────────────────────
    soraka: ['AP', ['Enchanter'], 'Mid'],
    yuumi: ['AP', ['Enchanter'], 'Late'],
    nami: ['AP', ['Enchanter'], 'Early'],
    sona: ['AP', ['Enchanter'], 'Late'],
    lulu: ['AP', ['Enchanter'], 'Mid'],
    janna: ['AP', ['Enchanter'], 'Mid'],
    karma: ['AP', ['Enchanter', 'Mage'], 'Early'],
    ivern: ['AP', ['Enchanter'], 'Mid'],
    morgana: ['AP', ['Enchanter', 'Mage'], 'Mid'],
    rakan: ['AP', ['Enchanter', 'Support'], 'Mid'],
    renata: ['AP', ['Enchanter'], 'Mid'],
    milio: ['AP', ['Enchanter'], 'Mid'],
    thresh: ['AD', ['Support', 'Tank'], 'Mid'],
    blitzcrank: ['AP', ['Support', 'Tank'], 'Early'],
    shen: ['AD', ['Tank', 'Support'], 'Mid'],
    bard: ['AP', ['Support'], 'Mid'],
    zilean: ['AP', ['Support', 'Mage'], 'Late'],
    taric: ['AD', ['Support', 'Tank'], 'Late'],
    senna: ['AD', ['Marksman', 'Enchanter'], 'Late'],

    // ── Others / Hybrid ───────────────────────────────────
    teemo: ['AP', ['Marksman', 'Mage'], 'Mid'],
    singed: ['AP', ['Tank', 'Fighter'], 'Mid'],
    lillia: ['AP', ['Mage', 'Fighter'], 'Mid'],
    nidalee: ['AP', ['Assassin', 'Mage'], 'Early'],
    elise: ['AP', ['Mage', 'Fighter'], 'Early'],
    leesin: ['AD', ['Fighter', 'Assassin'], 'Early'],
    vi: ['AD', ['Fighter'], 'Early'],
    hecarim: ['AD', ['Fighter', 'Tank'], 'Mid'],
    jarvaniv: ['AD', ['Fighter', 'Tank'], 'Early'],
    pantheon: ['AD', ['Fighter', 'Assassin'], 'Early'],
    gragas: ['AP', ['Mage', 'Tank'], 'Mid'],
    nunu: ['AP', ['Tank'], 'Early'],
    fiddlesticks: ['AP', ['Mage'], 'Mid'],
    karthus: ['AP', ['Mage'], 'Late'],
    jayce: ['AD', ['Fighter', 'Marksman'], 'Early'],
    gnar: ['AD', ['Fighter', 'Tank'], 'Mid'],
    kayle: ['AP', ['Marksman', 'Fighter'], 'Late'],
};

// ─── [ELITE] Synergy Pairs ──────────────────────────────────
export const SYNERGY_PAIRS: [string, string][] = [
    ['yasuo', 'malphite'],
    ['yasuo', 'diana'],
    ['yasuo', 'gragas'],
    ['yasuo', 'rell'],
    ['lucian', 'nami'],
    ['lucian', 'braum'],
    ['kaisa', 'nautilus'],
    ['xayah', 'rakan'],
    ['jinx', 'lulu'],
    ['jinx', 'thresh'],
    ['kogmaw', 'lulu'],
    ['twitch', 'yuumi'],
    ['samira', 'nautilus'],
    ['samira', 'rell'],
    ['kalista', 'thresh'],
    ['vayne', 'lulu'],
    ['nilah', 'taric'],
    ['missfortune', 'amumu'],
    ['orianna', 'malphite'],
    ['jarvaniv', 'syndra'],
    ['sion', 'karthus'],
    ['kennen', 'jarvaniv'],
    ['rengar', 'ivern'],
    ['leesin', 'yasuo'],
];

export function getSynergyPartner(champName: string): string | null {
    const key = toKey(champName);
    for (const [a, b] of SYNERGY_PAIRS) {
        if (a === key) return b;
        if (b === key) return a;
    }
    return null;
}

export function getAllSynergyPartners(champName: string): string[] {
    const key = toKey(champName);
    const partners: string[] = [];
    for (const [a, b] of SYNERGY_PAIRS) {
        if (a === key) partners.push(b);
        if (b === key) partners.push(a);
    }
    return partners;
}

// ─── [ELITE] Waveclear Classification ───────────────────────
const LOW_WAVECLEAR = new Set([
    'thresh', 'blitzcrank', 'leona', 'nautilus', 'alistar',
    'braum', 'soraka', 'yuumi', 'nami', 'sona', 'lulu',
    'janna', 'milio', 'renata', 'bard', 'rakan', 'taric',
    'pyke', 'shen', 'rell', 'vayne', 'draven',
    'kalista', 'zed', 'talon', 'khazix', 'rengar',
    'evelynn', 'leesin', 'elise', 'nidalee',
]);

export function hasLowWaveclear(name: string): boolean {
    return LOW_WAVECLEAR.has(toKey(name));
}

// ─── [ELITE] Dive Champions ─────────────────────────────────
/** Champions that excel at hard-engaging / diving backline */
const DIVE_CHAMPIONS = new Set([
    'vi', 'nautilus', 'leona', 'diana', 'nocturne', 'camille',
    'jarvaniv', 'zac', 'rell', 'malphite', 'hecarim', 'xinzhao',
    'rakan', 'alistar', 'wukong', 'sett', 'amumu', 'sejuani',
    'skarner', 'briar', 'rengar', 'khazix',
]);

export function isDiveChamp(name: string): boolean {
    return DIVE_CHAMPIONS.has(toKey(name));
}

// ─── [ELITE] Anti-Dive Champions ────────────────────────────
/** Champions that excel at peeling and stopping dives */
const ANTI_DIVE_CHAMPIONS = new Set([
    'janna', 'alistar', 'poppy', 'lulu', 'thresh', 'braum',
    'morgana', 'taric', 'shen', 'zilean', 'renata', 'milio',
    'anivia', 'cassiopeia', 'vex', 'lissandra', 'soraka',
    'tahm kench', 'tahmkench', 'ivern',
]);

export function isAntiDiveChamp(name: string): boolean {
    return ANTI_DIVE_CHAMPIONS.has(toKey(name));
}

// ─── [ELITE] Archetype Detection ─────────────────────────────
/**
 * Detect enemy team archetype from their locked-in champions.
 * Returns the dominant archetype if ≥2 champions match.
 */
export function detectEnemyArchetype(enemyChampNames: string[]): EnemyArchetype {
    let diveCount = 0, pokeCount = 0, splitCount = 0;

    const POKE_CHAMPS = new Set([
        'xerath', 'ziggs', 'velkoz', 'lux', 'ezreal', 'jayce',
        'varus', 'nidalee', 'caitlyn', 'corki', 'hwei', 'seraphine',
    ]);
    const SPLIT_CHAMPS = new Set([
        'fiora', 'tryndamere', 'jax', 'yorick', 'camille', 'nasus',
        'trundle', 'shen', 'gwen', 'kayle',
    ]);

    for (const name of enemyChampNames) {
        const key = toKey(name);
        if (DIVE_CHAMPIONS.has(key)) diveCount++;
        if (POKE_CHAMPS.has(key)) pokeCount++;
        if (SPLIT_CHAMPS.has(key)) splitCount++;
    }

    if (diveCount >= 2) return 'DIVE';
    if (pokeCount >= 2) return 'POKE';
    if (splitCount >= 2) return 'SPLIT';
    if (enemyChampNames.length >= 3) return 'TEAMFIGHT';
    return 'UNKNOWN';
}

// ─── Healer / Burst Champion Sets ────────────────────────────
export const HEALER_CHAMPIONS = new Set([
    'soraka', 'yuumi', 'nami', 'sona', 'drmundo', 'warwick',
    'aatrox', 'vladimir', 'swain', 'sylas', 'fiora', 'illaoi',
    'maokai', 'zac', 'briar', 'belveth', 'irelia',
]);

export const BURST_CHAMPIONS = new Set([
    'zed', 'talon', 'qiyana', 'khazix', 'rengar', 'syndra',
    'leblanc', 'fizz', 'akali', 'katarina', 'vex', 'annie',
    'naafiri', 'evelynn', 'ekko', 'diana', 'pyke', 'briar',
]);

// ─── Lookup Helpers ──────────────────────────────────────────

function toKey(name: string): string {
    return name.toLowerCase().replace(/['.\s]/g, '');
}

export function getChampionMeta(name: string): ChampionMeta {
    const key = toKey(name);
    const entry = RAW[key];
    if (entry) {
        return { name, damageType: entry[0], classes: entry[1], tempo: entry[2] };
    }
    return { name, damageType: 'AD', classes: ['Fighter'], tempo: 'Mid' };
}

export function getAllChampionNames(): string[] {
    return Object.keys(RAW);
}

export function getTempo(name: string): Tempo {
    return getChampionMeta(name).tempo;
}

export function isTank(name: string): boolean {
    return getChampionMeta(name).classes.includes('Tank');
}

export function isAP(name: string): boolean {
    return getChampionMeta(name).damageType === 'AP';
}

export function isAD(name: string): boolean {
    return getChampionMeta(name).damageType === 'AD';
}

export function isSquishy(name: string): boolean {
    const meta = getChampionMeta(name);
    return !meta.classes.includes('Tank') && !meta.classes.includes('Fighter');
}

/** Export the toKey utility for other modules */
export { toKey as champKey };

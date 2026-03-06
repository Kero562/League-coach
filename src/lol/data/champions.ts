/**
 * Champion Trait Classification for Comp Inference
 *
 * Maps champions to gameplay traits used for counter-build logic.
 * Not exhaustive — covers the most impactful traits.
 */

export type CompTrait =
    | 'healer'       // High sustain/healing (anti-heal target)
    | 'assassin'     // Burst damage dealer
    | 'tank'         // High durability / frontline
    | 'ap_carry'     // Primary AP damage
    | 'ad_carry'     // Primary AD damage
    | 'shielder'     // Shield-heavy support/enchanter
    | 'hard_cc'      // Strong crowd control
    | 'poke'         // Long-range poke
    | 'split_push';  // Split push threat

/** Champion name (lowercase) → set of traits */
export const CHAMPION_TRAITS: Record<string, CompTrait[]> = {
    // ── Healers ────────────────────────────────────────────
    soraka: ['healer', 'shielder'],
    yuumi: ['healer', 'shielder'],
    nami: ['healer', 'hard_cc'],
    sona: ['healer', 'shielder'],
    aatrox: ['healer', 'ad_carry'],
    vladimir: ['healer', 'ap_carry'],
    drmundo: ['healer', 'tank'],
    warwick: ['healer', 'tank'],
    swain: ['healer', 'ap_carry'],
    illaoi: ['healer', 'ad_carry'],
    fiora: ['healer', 'ad_carry', 'split_push'],
    irelia: ['healer', 'ad_carry'],
    sylas: ['healer', 'ap_carry'],
    rhaast: ['healer', 'ad_carry'],
    briar: ['healer', 'assassin'],
    belveth: ['healer', 'ad_carry'],
    maokai: ['healer', 'tank', 'hard_cc'],

    // ── Assassins ──────────────────────────────────────────
    zed: ['assassin', 'ad_carry'],
    talon: ['assassin', 'ad_carry'],
    katarina: ['assassin', 'ap_carry'],
    akali: ['assassin', 'ap_carry'],
    leblanc: ['assassin', 'ap_carry'],
    fizz: ['assassin', 'ap_carry'],
    khazix: ['assassin', 'ad_carry'],
    rengar: ['assassin', 'ad_carry'],
    evelynn: ['assassin', 'ap_carry'],
    qiyana: ['assassin', 'ad_carry'],
    ekko: ['assassin', 'ap_carry'],
    diana: ['assassin', 'ap_carry'],
    naafiri: ['assassin', 'ad_carry'],
    pyke: ['assassin', 'ad_carry', 'hard_cc'],
    shaco: ['assassin', 'ad_carry'],

    // ── Tanks ──────────────────────────────────────────────
    ornn: ['tank', 'hard_cc'],
    malphite: ['tank', 'hard_cc', 'ap_carry'],
    sejuani: ['tank', 'hard_cc'],
    leona: ['tank', 'hard_cc'],
    nautilus: ['tank', 'hard_cc'],
    alistar: ['tank', 'hard_cc'],
    braum: ['tank', 'shielder', 'hard_cc'],
    tahmkench: ['tank'],
    chogath: ['tank', 'hard_cc', 'ap_carry'],
    sion: ['tank', 'hard_cc', 'ad_carry'],
    rammus: ['tank'],
    amumu: ['tank', 'hard_cc', 'ap_carry'],
    zac: ['tank', 'hard_cc', 'healer'],
    rell: ['tank', 'hard_cc', 'shielder'],
    ksante: ['tank', 'hard_cc'],
    poppy: ['tank', 'hard_cc'],

    // ── Shielders ──────────────────────────────────────────
    lulu: ['shielder', 'hard_cc'],
    janna: ['shielder', 'healer'],
    karma: ['shielder', 'ap_carry'],
    ivern: ['shielder', 'hard_cc'],
    shen: ['shielder', 'tank'],
    morgana: ['shielder', 'hard_cc', 'ap_carry'],
    rakan: ['shielder', 'hard_cc'],
    renata: ['shielder', 'hard_cc'],
    milio: ['shielder', 'healer'],
    seraphine: ['shielder', 'healer', 'ap_carry'],

    // ── Heavy CC ───────────────────────────────────────────
    thresh: ['hard_cc', 'shielder'],
    blitzcrank: ['hard_cc', 'tank'],
    lux: ['hard_cc', 'ap_carry', 'shielder'],
    ahri: ['hard_cc', 'ap_carry'],
    veigar: ['hard_cc', 'ap_carry'],
    syndra: ['hard_cc', 'ap_carry'],
    annie: ['hard_cc', 'ap_carry'],
    ashe: ['hard_cc', 'ad_carry'],
    malzahar: ['hard_cc', 'ap_carry'],
    kayn: ['assassin', 'ad_carry'],
    skarner: ['hard_cc', 'tank'],

    // ── AP Carries ─────────────────────────────────────────
    viktor: ['ap_carry', 'poke'],
    orianna: ['ap_carry', 'shielder'],
    cassiopeia: ['ap_carry', 'hard_cc'],
    azir: ['ap_carry'],
    ryze: ['ap_carry'],
    taliyah: ['ap_carry', 'hard_cc'],
    brand: ['ap_carry'],
    zyra: ['ap_carry'],
    velkoz: ['ap_carry', 'poke'],
    xerath: ['ap_carry', 'poke'],
    ziggs: ['ap_carry', 'poke'],
    heimerdinger: ['ap_carry'],
    hwei: ['ap_carry', 'poke'],
    aurora: ['ap_carry'],
    vex: ['ap_carry', 'assassin'],

    // ── AD Carries ─────────────────────────────────────────
    jinx: ['ad_carry'],
    kaisa: ['ad_carry'],
    vayne: ['ad_carry'],
    caitlyn: ['ad_carry', 'poke'],
    ezreal: ['ad_carry', 'poke'],
    jhin: ['ad_carry', 'poke'],
    draven: ['ad_carry'],
    lucian: ['ad_carry'],
    aphelios: ['ad_carry'],
    varus: ['ad_carry', 'poke', 'hard_cc'],
    kogmaw: ['ad_carry'],
    tristana: ['ad_carry'],
    xayah: ['ad_carry'],
    samira: ['ad_carry', 'assassin'],
    zeri: ['ad_carry'],
    smolder: ['ad_carry', 'poke'],

    // ── Split Pushers ──────────────────────────────────────
    tryndamere: ['split_push', 'ad_carry'],
    jax: ['split_push', 'ad_carry'],
    yorick: ['split_push', 'ad_carry'],
    sett: ['split_push', 'ad_carry', 'hard_cc'],
    garen: ['ad_carry', 'tank'],
    darius: ['ad_carry', 'hard_cc'],
    camille: ['split_push', 'ad_carry'],
    nasus: ['split_push', 'tank'],
};

/**
 * Get traits for a champion (by name, case-insensitive).
 * Returns an empty array for unknown/new champions — callers treat them
 * as having no classified traits, which is safe for comp inference.
 */
export function getChampionTraits(name: string): CompTrait[] {
    return CHAMPION_TRAITS[name.toLowerCase().replace(/['\s.]/g, '')] ?? [];
}

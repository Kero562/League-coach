/**
 * /build Slash Command — LIVE-MATCH-FIRST
 *
 * Options: riotId (required), region (required), champion (optional),
 * role (optional, default auto), patch (optional), liveComp (optional, default true)
 */

import { SlashCommandBuilder } from 'discord.js';
import type { ChatInputCommandInteraction } from 'discord.js';
import { generateBuildRecommendation } from '../build/recommend.js';
import { buildResultEmbed, errorEmbed } from '../embed.js';

export const buildCommandData = new SlashCommandBuilder()
    .setName('build')
    .setDescription('Get the best item build — auto-detects your current match')
    .addStringOption(opt =>
        opt.setName('riotid')
            .setDescription('Riot ID in "GameName#TAG" format (e.g., Doublelift#NA1)')
            .setRequired(true),
    )
    .addStringOption(opt =>
        opt.setName('region')
            .setDescription('Server region (e.g., na1, euw1, kr)')
            .setRequired(true)
            .addChoices(
                { name: 'NA (na1)', value: 'na1' },
                { name: 'EUW (euw1)', value: 'euw1' },
                { name: 'EUN (eun1)', value: 'eun1' },
                { name: 'KR (kr)', value: 'kr' },
                { name: 'JP (jp1)', value: 'jp1' },
                { name: 'BR (br1)', value: 'br1' },
                { name: 'LAN (la1)', value: 'la1' },
                { name: 'LAS (la2)', value: 'la2' },
                { name: 'OCE (oc1)', value: 'oc1' },
                { name: 'TR (tr1)', value: 'tr1' },
                { name: 'RU (ru)', value: 'ru' },
                { name: 'PH (ph2)', value: 'ph2' },
                { name: 'SG (sg2)', value: 'sg2' },
                { name: 'TH (th2)', value: 'th2' },
                { name: 'TW (tw2)', value: 'tw2' },
                { name: 'VN (vn2)', value: 'vn2' },
            ),
    )
    .addStringOption(opt =>
        opt.setName('champion')
            .setDescription('Champion (optional — auto-detected from live/last match)')
            .setRequired(false),
    )
    .addStringOption(opt =>
        opt.setName('role')
            .setDescription('Role (default: auto-detect)')
            .setRequired(false)
            .addChoices(
                { name: 'Auto-detect', value: 'auto' },
                { name: 'Top', value: 'top' },
                { name: 'Jungle', value: 'jg' },
                { name: 'Mid', value: 'mid' },
                { name: 'Bot / ADC', value: 'bot' },
                { name: 'Support', value: 'sup' },
            ),
    )
    .addStringOption(opt =>
        opt.setName('patch')
            .setDescription('Patch version (default: latest)')
            .setRequired(false),
    )
    .addBooleanOption(opt =>
        opt.setName('livecomp')
            .setDescription('Analyze enemy team for live match (default: true)')
            .setRequired(false),
    );

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply();

    const riotId = interaction.options.getString('riotid', true);
    const region = interaction.options.getString('region', true);
    const champion = interaction.options.getString('champion') ?? undefined;
    const role = interaction.options.getString('role') ?? 'auto';
    const patch = interaction.options.getString('patch') ?? undefined;
    const liveComp = interaction.options.getBoolean('livecomp') ?? true;

    try {
        const result = await generateBuildRecommendation({
            riotId, region, champion,
            role: role === 'auto' ? undefined : role,
            patch, liveComp,
        });

        const embed = buildResultEmbed(result);
        await interaction.editReply({ embeds: [embed] });
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        let title = 'Build Lookup Failed';
        let body = message;

        if (message.includes('RIOT_API_KEY')) {
            title = 'Configuration Error';
            body = 'The bot is missing a Riot API key. The bot owner needs to add `RIOT_API_KEY` to the environment.';
        } else if (message.includes('Unknown champion')) {
            title = 'Unknown Champion';
        } else if (message.includes('Invalid Riot ID')) {
            title = 'Invalid Riot ID';
            body = 'Use the format `GameName#TAG` (e.g., `Doublelift#NA1`).';
        } else if (message.includes('No recent matches')) {
            title = 'No Matches Found';
        } else if (typeof err === 'object' && err !== null && 'status' in err) {
            const status = (err as { status: number }).status;
            if (status === 404) {
                title = 'Player Not Found';
                body = `Could not find a player with Riot ID \`${riotId}\` on \`${region}\`. Check the name and region.`;
            } else if (status === 403) {
                title = 'API Key Invalid';
                body = 'The Riot API key is expired or invalid. Dev keys expire every 24 hours — regenerate at https://developer.riotgames.com';
            } else if (status === 429) {
                title = 'Rate Limited';
                body = 'Too many requests to the Riot API. Try again in a minute.';
            }
        }

        const embed = errorEmbed(title, body);
        await interaction.editReply({ embeds: [embed] });
    }
}

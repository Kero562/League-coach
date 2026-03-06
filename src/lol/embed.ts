/**
 * Build Embed — Rich Discord Embed for /build responses
 *
 * Live-match-first with coaching:
 * - In game: ordered build path + critique + pivots + game plan
 * - Not in game: last match critique + build recommendation + coaching
 * - Single embed with emoji section headers
 * - Truncates to stay within Discord's 6000-char embed limit
 */

import { EmbedBuilder } from 'discord.js';
import type { BuildResult } from './build/types.js';

const COLORS = {
    live: 0x2ECC71,
    lastMatch: 0x3498DB,
    error: 0xE74C3C,
};

const ROLE_EMOJI: Record<string, string> = {
    top: '🗡️', jg: '🌿', mid: '⚡', bot: '🏹', sup: '🛡️',
};

const MAX_FIELD_LEN = 1024;

function truncate(text: string, max = MAX_FIELD_LEN): string {
    if (text.length <= max) return text;
    return text.slice(0, max - 20) + '\n…_and more_';
}

export function buildResultEmbed(result: BuildResult): EmbedBuilder {
    const roleEmoji = ROLE_EMOJI[result.role] ?? '🎮';
    const detectedTag = result.autoDetected ? ' *(auto-detected)*' : '';

    const embed = new EmbedBuilder()
        .setColor(result.isLive ? COLORS.live : COLORS.lastMatch)
        .setTitle(result.isLive
            ? '⚔️ Build for your current match'
            : '📋 Not in a match — last match build',
        )
        .setThumbnail(result.championIcon)
        .setTimestamp();

    // Champion + role line
    embed.setDescription(
        `**${result.championName}** ${roleEmoji} ${result.role.toUpperCase()}${detectedTag}`,
    );

    // ── LIVE MATCH ───────────────────────────────────────────
    if (result.isLive && result.liveBuild) {
        // Enemy team
        if (result.enemyTeam) {
            embed.addFields({
                name: '👥 Enemy Team',
                value: result.enemyTeam.champions.join(', '),
            });
        }

        // Ordered build path
        const stepsText = result.liveBuild.steps.map(s => {
            const reason = s.reason ? ` — _${s.reason}_` : '';
            return `**${s.slot}:** ${s.itemName}${reason}`;
        }).join('\n');

        embed.addFields({
            name: '🟨 Recommended Build Path',
            value: truncate(stepsText),
        });

        // Boots
        embed.addFields({
            name: '👢 Boots',
            value: `**${result.liveBuild.boots.name}** — _${result.liveBuild.boots.reason}_`,
            inline: true,
        });

        // Pivot rules
        if (result.liveBuild.pivots.length > 0) {
            const pivotText = result.liveBuild.pivots.map((p, i) =>
                `**${i + 1}.** If ${p.condition}\n→ ${p.action}`,
            ).join('\n\n');

            embed.addFields({
                name: '🔄 Pivot Rules',
                value: truncate(pivotText),
            });
        }

        // Alternate path
        if (result.liveBuild.alternatePath) {
            embed.addFields({
                name: '🟦 Alt Path (low confidence)',
                value: result.liveBuild.alternatePath.join(' → '),
                inline: true,
            });
        }
    }

    // ── NOT IN GAME ──────────────────────────────────────────
    if (!result.isLive) {
        // Show what they built last game
        if (result.lastMatchItems && result.lastMatchItems.length > 0) {
            embed.addFields({
                name: '📦 Your Last Build',
                value: result.lastMatchItems.join(' → '),
            });
        }

        // Player-fit section
        if (result.playerFit) {
            embed.addFields({
                name: result.playerFit.title,
                value: truncate(`${result.playerFit.statsLine}\n\n_${result.playerFit.note}_`),
            });
        }

        // Fallback section
        embed.addFields({
            name: result.fallback.title,
            value: truncate(`${result.fallback.statsLine}\n\n_${result.fallback.note}_`),
        });
    }

    // ── COACHING (always shown) ──────────────────────────────
    if (result.coaching) {
        // Build critique
        if (result.coaching.critiqueBullets.length > 0) {
            const bullets = result.coaching.critiqueBullets
                .filter(b => b.length > 0)
                .map(b => b.startsWith('**') || b.startsWith('✅') || b.startsWith('⚠️') || b.startsWith('❗') || b.startsWith('⚡') || b.startsWith('🎯')
                    ? `• ${b}` : `• ${b}`)
                .join('\n');

            embed.addFields({
                name: '🧠 Build Critique & Coaching',
                value: truncate(bullets),
            });
        }

        // Situational alternatives
        if (result.coaching.pivotSuggestions.length > 0) {
            const pivotText = result.coaching.pivotSuggestions
                .map(p => `${p.label}\n${p.suggestion}`)
                .join('\n\n');

            embed.addFields({
                name: '🔁 Situational Alternatives',
                value: truncate(pivotText),
            });
        }

        // Game plan
        if (result.coaching.gamePlan) {
            embed.addFields({
                name: '🎯 Game Plan',
                value: truncate(result.coaching.gamePlan),
            });
        }

        // Confidence
        let footerText = `🧾 ${result.coaching.confidenceNote} · Patch ${result.patch}`;
        if (result.patchChangeNote) footerText += `\n${result.patchChangeNote}`;
        embed.setFooter({ text: footerText });
    } else {
        let footerText = `Patch ${result.patch} · ${result.sampleSize} games · Tier ${result.fallbackTier}`;
        if (result.patchChangeNote) footerText += `\n${result.patchChangeNote}`;
        embed.setFooter({ text: footerText });
    }

    return embed;
}

export function errorEmbed(title: string, message: string): EmbedBuilder {
    return new EmbedBuilder()
        .setColor(COLORS.error)
        .setTitle(`❌ ${title}`)
        .setDescription(message)
        .setTimestamp();
}

import type { ButtonInteraction } from 'discord.js';
import { makeC4Move } from '../engine.js';
import { renderC4BoardEmbed, renderC4Buttons } from '../renderer.js';
import { C4Result, C4Status } from '../types.js';
import type { C4Game } from '../types.js';
import * as store from '../store.js';

export async function handleC4BoardButton(interaction: ButtonInteraction): Promise<void> {
    const id = interaction.customId;

    // ── Cancel button ──────────────────────────────────────
    if (id.startsWith('c4_cancel_')) {
        const gameId = id.split('_')[2]!;
        const game = store.getGame(gameId);
        if (!game) {
            await interaction.reply({ content: '❌ Game no longer exists.', ephemeral: true });
            return;
        }
        const userId = interaction.user.id;
        if (userId !== game.playerRedId && userId !== game.playerYellowId) {
            await interaction.reply({ content: '❌ You are not a player in this game.', ephemeral: true });
            return;
        }

        game.status = C4Status.Finished;
        await interaction.update({
            content: `🚫 <@${userId}> cancelled the game.`,
            embeds: [renderC4BoardEmbed(game, C4Result.Cancelled)],
            components: renderC4Buttons(game, true),
        });
        store.deleteGame(game.gameId);
        return;
    }

    // ── Column button ──────────────────────────────────────
    const parts = id.split('_');
    const gameId = parts[2]!;
    const col = parseInt(parts[3]!, 10);

    const game = store.getGame(gameId);
    if (!game) {
        await interaction.reply({ content: '❌ Game no longer exists.', ephemeral: true });
        return;
    }

    const userId = interaction.user.id;
    if (userId !== game.playerRedId && userId !== game.playerYellowId) {
        await interaction.reply({ content: '❌ You are not a player in this game.', ephemeral: true });
        return;
    }

    if (!store.acquireLock(gameId)) {
        await interaction.reply({ content: '⏳ Processing, try again.', ephemeral: true });
        return;
    }

    try {
        const outcome = makeC4Move(game, col, userId);
        if (!outcome.ok) {
            await interaction.reply({ content: `❌ ${outcome.reason}`, ephemeral: true });
            return;
        }

        if (outcome.result !== null) {
            await interaction.update({
                content: renderResultAnnouncement(game, outcome.result),
                embeds: [renderC4BoardEmbed(game, outcome.result)],
                components: renderC4Buttons(game, true),
            });
            store.deleteGame(game.gameId);
        } else {
            await interaction.update({
                content: `<@${game.currentTurnUserId}>, it's your turn!`,
                embeds: [renderC4BoardEmbed(game)],
                components: renderC4Buttons(game),
            });
        }
    } finally {
        store.releaseLock(gameId);
    }
}

function renderResultAnnouncement(game: C4Game, result: C4Result): string {
    switch (result) {
        case C4Result.RedWins: return `🏆 <@${game.playerRedId}> (🔴) wins against <@${game.playerYellowId}> (🟡)!`;
        case C4Result.YellowWins: return `🏆 <@${game.playerYellowId}> (🟡) wins against <@${game.playerRedId}> (🔴)!`;
        case C4Result.Draw: return `🤝 Draw between <@${game.playerRedId}> and <@${game.playerYellowId}>!`;
        default: return 'Game ended.';
    }
}

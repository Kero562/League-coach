import { type ChatInputCommandInteraction } from 'discord.js';
import { makeC4Move } from '../engine.js';
import { renderC4BoardEmbed, renderC4Buttons } from '../renderer.js';
import { C4Result } from '../types.js';
import type { C4Game } from '../types.js';
import * as store from '../store.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const colInput = interaction.options.getInteger('column', true);
    const col = colInput - 1; // Convert 1-based to 0-based

    const game = store.getGameByUser(guildId, userId);
    if (!game) {
        await interaction.reply({ content: '❌ You don\'t have an active Connect Four game.', ephemeral: true });
        return;
    }
    if (game.channelId !== interaction.channelId) {
        await interaction.reply({ content: `❌ Your game is in <#${game.channelId}>.`, ephemeral: true });
        return;
    }

    if (!store.acquireLock(game.gameId)) {
        await interaction.reply({ content: '⏳ Processing another move, try again.', ephemeral: true });
        return;
    }

    try {
        const outcome = makeC4Move(game, col, userId);
        if (!outcome.ok) {
            await interaction.reply({ content: `❌ ${outcome.reason}`, ephemeral: true });
            return;
        }

        const channel = interaction.channel!;
        const msg = await channel.messages.fetch(game.messageId);

        if (outcome.result !== null) {
            await msg.edit({
                content: renderResultAnnouncement(game, outcome.result),
                embeds: [renderC4BoardEmbed(game, outcome.result)],
                components: renderC4Buttons(game, true),
            });
            await interaction.reply({ content: '✅ Move placed! Game over.', ephemeral: true });
            store.deleteGame(game.gameId);
        } else {
            await msg.edit({
                content: `<@${game.currentTurnUserId}>, it's your turn!`,
                embeds: [renderC4BoardEmbed(game)],
                components: renderC4Buttons(game),
            });
            await interaction.reply({ content: '✅ Move placed!', ephemeral: true });
        }
    } finally {
        store.releaseLock(game.gameId);
    }
}

function renderResultAnnouncement(game: C4Game, result: C4Result): string {
    switch (result) {
        case C4Result.RedWins: return `🏆 <@${game.playerRedId}> (🔴) wins against <@${game.playerYellowId}> (🟡)!`;
        case C4Result.YellowWins: return `🏆 <@${game.playerYellowId}> (🟡) wins against <@${game.playerRedId}> (🔴)!`;
        case C4Result.Draw: return `🤝 It's a draw between <@${game.playerRedId}> and <@${game.playerYellowId}>!`;
        default: return 'Game ended.';
    }
}

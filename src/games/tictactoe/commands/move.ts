import { type ChatInputCommandInteraction } from 'discord.js';
import { makeMove } from '../engine.js';
import { cellNameToIndex } from '../types.js';
import { renderBoardEmbed, renderBoardButtons } from '../renderer.js';
import { GameResult } from '../types.js';
import type { Game } from '../types.js';
import * as store from '../store.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const cellStr = interaction.options.getString('cell', true);

    const game = store.getGameByUser(guildId, userId);
    if (!game) {
        await interaction.reply({ content: '❌ You don\'t have an active game.', ephemeral: true });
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
        const cellIndex = cellNameToIndex(cellStr);
        if (cellIndex === null) {
            await interaction.reply({ content: '❌ Invalid cell. Use A1–C3.', ephemeral: true });
            return;
        }

        const outcome = makeMove(game, cellIndex, userId);
        if (!outcome.ok) {
            await interaction.reply({ content: `❌ ${outcome.reason}`, ephemeral: true });
            return;
        }

        const channel = interaction.channel!;
        const msg = await channel.messages.fetch(game.messageId);

        if (outcome.result !== null) {
            await msg.edit({
                content: '',
                embeds: [renderBoardEmbed(game, outcome.result)],
                components: renderBoardButtons(game, true),
            });
            await interaction.reply({ content: renderResultAnnouncement(game, outcome.result) });
            store.deleteGame(game.gameId);
        } else {
            await msg.edit({
                content: `<@${game.currentTurnUserId}>, it's your turn!`,
                embeds: [renderBoardEmbed(game)],
                components: renderBoardButtons(game),
            });
            await interaction.reply({ content: '✅ Move placed!', ephemeral: true });
        }
    } finally {
        store.releaseLock(game.gameId);
    }
}

function renderResultAnnouncement(game: Game, result: GameResult): string {
    switch (result) {
        case GameResult.XWins: return `🏆 <@${game.playerXId}> (❌) wins against <@${game.playerOId}> (⭕)!`;
        case GameResult.OWins: return `🏆 <@${game.playerOId}> (⭕) wins against <@${game.playerXId}> (❌)!`;
        case GameResult.Draw: return `🤝 It's a draw between <@${game.playerXId}> and <@${game.playerOId}>!`;
        default: return 'Game ended.';
    }
}

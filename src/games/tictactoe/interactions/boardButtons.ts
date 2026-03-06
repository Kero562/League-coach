import type { ButtonInteraction } from 'discord.js';
import { makeMove } from '../engine.js';
import { renderBoardEmbed, renderBoardButtons } from '../renderer.js';
import { GameResult } from '../types.js';
import type { Game } from '../types.js';
import * as store from '../store.js';

export async function handleBoardButton(interaction: ButtonInteraction): Promise<void> {
    const parts = interaction.customId.split('_');
    const gameId = parts[2]!;
    const cellIndex = parseInt(parts[3]!, 10);

    const game = store.getGame(gameId);
    if (!game) {
        await interaction.reply({ content: '❌ This game no longer exists.', ephemeral: true });
        return;
    }

    const userId = interaction.user.id;

    if (userId !== game.playerXId && userId !== game.playerOId) {
        await interaction.reply({ content: '❌ You are not a player in this game.', ephemeral: true });
        return;
    }

    if (!store.acquireLock(gameId)) {
        await interaction.reply({ content: '⏳ Processing another move, try again.', ephemeral: true });
        return;
    }

    try {
        const outcome = makeMove(game, cellIndex, userId);

        if (!outcome.ok) {
            await interaction.reply({ content: `❌ ${outcome.reason}`, ephemeral: true });
            return;
        }

        if (outcome.result !== null) {
            await interaction.update({
                content: renderResultAnnouncement(game, outcome.result),
                embeds: [renderBoardEmbed(game, outcome.result)],
                components: renderBoardButtons(game, true),
            });
            store.deleteGame(game.gameId);
        } else {
            await interaction.update({
                content: `<@${game.currentTurnUserId}>, it's your turn!`,
                embeds: [renderBoardEmbed(game)],
                components: renderBoardButtons(game),
            });
        }
    } finally {
        store.releaseLock(gameId);
    }
}

function renderResultAnnouncement(game: Game, result: GameResult): string {
    switch (result) {
        case GameResult.XWins:
            return `🏆 <@${game.playerXId}> (❌) wins against <@${game.playerOId}> (⭕)!`;
        case GameResult.OWins:
            return `🏆 <@${game.playerOId}> (⭕) wins against <@${game.playerXId}> (❌)!`;
        case GameResult.Draw:
            return `🤝 It's a draw between <@${game.playerXId}> and <@${game.playerOId}>!`;
        default:
            return 'Game ended.';
    }
}

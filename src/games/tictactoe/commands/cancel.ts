import { type ChatInputCommandInteraction } from 'discord.js';
import { GameResult, GameStatus } from '../types.js';
import { renderBoardEmbed, renderBoardButtons } from '../renderer.js';
import * as store from '../store.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;

    const game = store.getGameByUser(guildId, userId);
    if (!game) {
        await interaction.reply({ content: '❌ You don\'t have an active game to cancel.', ephemeral: true });
        return;
    }

    game.status = GameStatus.Finished;

    try {
        const channel = interaction.channel!;
        const msg = await channel.messages.fetch(game.messageId);
        await msg.edit({
            content: '',
            embeds: [renderBoardEmbed(game, GameResult.Cancelled)],
            components: renderBoardButtons(game, true),
        });
    } catch { /* message deleted */ }

    await interaction.reply({
        content: `🚫 <@${userId}> cancelled the game between <@${game.playerXId}> and <@${game.playerOId}>.`,
    });

    store.deleteGame(game.gameId);
}

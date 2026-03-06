import { type ChatInputCommandInteraction } from 'discord.js';
import { C4Result, C4Status } from '../types.js';
import { renderC4BoardEmbed, renderC4Buttons } from '../renderer.js';
import * as store from '../store.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;

    const game = store.getGameByUser(guildId, userId);
    if (!game) {
        await interaction.reply({ content: '❌ You don\'t have an active Connect Four game to cancel.', ephemeral: true });
        return;
    }

    game.status = C4Status.Finished;

    try {
        const channel = interaction.channel!;
        const msg = await channel.messages.fetch(game.messageId);
        await msg.edit({
            content: '',
            embeds: [renderC4BoardEmbed(game, C4Result.Cancelled)],
            components: renderC4Buttons(game, true),
        });
    } catch { /* message deleted */ }

    await interaction.reply({
        content: `🚫 <@${userId}> cancelled the Connect Four game between <@${game.playerRedId}> and <@${game.playerYellowId}>.`,
    });

    store.deleteGame(game.gameId);
}

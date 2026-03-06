import type { ButtonInteraction } from 'discord.js';
import { renderBoardEmbed, renderBoardButtons } from '../renderer.js';
import * as store from '../store.js';

export async function handleInviteButton(interaction: ButtonInteraction): Promise<void> {
    const parts = interaction.customId.split('_');
    const action = parts[1]!;
    const inviterId = parts[2]!;
    const guildId = parts[3]!;

    const invite = store.getInvite(guildId, inviterId);
    if (!invite) {
        await interaction.reply({ content: '❌ This invitation has expired or was already answered.', ephemeral: true });
        return;
    }

    if (interaction.user.id !== invite.inviteeId) {
        await interaction.reply({ content: '❌ Only the challenged player can respond to this invite.', ephemeral: true });
        return;
    }

    if (action === 'decline') {
        store.deleteInvite(guildId, inviterId);
        await interaction.update({
            content: `❌ <@${invite.inviteeId}> declined the challenge from <@${inviterId}>.`,
            embeds: [], components: [],
        });
        return;
    }

    if (action === 'accept') {
        if (store.hasActiveGame(guildId, inviterId)) {
            store.deleteInvite(guildId, inviterId);
            await interaction.update({ content: `⚠️ <@${inviterId}> started another game. Invite cancelled.`, embeds: [], components: [] });
            return;
        }
        if (store.hasActiveGame(guildId, invite.inviteeId)) {
            store.deleteInvite(guildId, inviterId);
            await interaction.update({ content: `⚠️ <@${invite.inviteeId}> already has an active game. Invite cancelled.`, embeds: [], components: [] });
            return;
        }

        store.deleteInvite(guildId, inviterId);

        const game = store.createGame({
            guildId, channelId: invite.channelId,
            playerXId: inviterId, playerOId: invite.inviteeId,
            messageId: interaction.message.id,
        });

        await interaction.update({
            content: `<@${game.currentTurnUserId}>, it's your turn!`,
            embeds: [renderBoardEmbed(game)],
            components: renderBoardButtons(game),
        });
    }
}

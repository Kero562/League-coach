import type { ButtonInteraction } from 'discord.js';
import { renderC4BoardEmbed, renderC4Buttons } from '../renderer.js';
import * as store from '../store.js';

export async function handleC4InviteButton(interaction: ButtonInteraction): Promise<void> {
    const parts = interaction.customId.split('_');
    const action = parts[1]!;   // 'accept' or 'decline'
    const inviterId = parts[2]!;
    const guildId = parts[3]!;

    const invite = store.getInvite(guildId, inviterId);
    if (!invite) {
        await interaction.reply({ content: '❌ This invitation has expired or was answered.', ephemeral: true });
        return;
    }
    if (interaction.user.id !== invite.inviteeId) {
        await interaction.reply({ content: '❌ Only the challenged player can respond.', ephemeral: true });
        return;
    }

    if (action === 'decline') {
        store.deleteInvite(guildId, inviterId);
        await interaction.update({
            content: `❌ <@${invite.inviteeId}> declined the Connect Four challenge from <@${inviterId}>.`,
            embeds: [], components: [],
        });
        return;
    }

    if (action === 'accept') {
        if (store.hasActiveGame(guildId, inviterId)) {
            store.deleteInvite(guildId, inviterId);
            await interaction.update({ content: `⚠️ <@${inviterId}> started another game.`, embeds: [], components: [] });
            return;
        }
        if (store.hasActiveGame(guildId, invite.inviteeId)) {
            store.deleteInvite(guildId, inviterId);
            await interaction.update({ content: `⚠️ <@${invite.inviteeId}> already has an active game.`, embeds: [], components: [] });
            return;
        }

        store.deleteInvite(guildId, inviterId);

        const game = store.createGame({
            guildId, channelId: invite.channelId,
            playerRedId: inviterId, playerYellowId: invite.inviteeId,
            messageId: interaction.message.id,
        });

        await interaction.update({
            content: `<@${game.currentTurnUserId}>, it's your turn!`,
            embeds: [renderC4BoardEmbed(game)],
            components: renderC4Buttons(game),
        });
    }
}

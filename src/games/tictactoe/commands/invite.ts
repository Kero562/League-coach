import { type ChatInputCommandInteraction } from 'discord.js';
import { renderInviteEmbed, renderInviteButtons } from '../renderer.js';
import * as store from '../store.js';
import type { PendingInvite } from '../types.js';

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const opponent = interaction.options.getUser('opponent', true);
    const inviterId = interaction.user.id;
    const guildId = interaction.guildId!;
    const channelId = interaction.channelId;

    if (opponent.bot) {
        await interaction.reply({ content: '🤖 You can\'t challenge a bot!', ephemeral: true });
        return;
    }
    if (opponent.id === inviterId) {
        await interaction.reply({ content: '🪞 You can\'t challenge yourself!', ephemeral: true });
        return;
    }
    if (store.hasActiveGame(guildId, inviterId)) {
        await interaction.reply({ content: '⚠️ You already have an active game in this server. Finish or cancel it first.', ephemeral: true });
        return;
    }
    if (store.hasActiveGame(guildId, opponent.id)) {
        await interaction.reply({ content: `⚠️ <@${opponent.id}> already has an active game.`, ephemeral: true });
        return;
    }
    if (store.getInvite(guildId, inviterId)) {
        await interaction.reply({ content: '⚠️ You already have a pending invite. Wait for it to expire or be answered.', ephemeral: true });
        return;
    }

    const embed = renderInviteEmbed(inviterId, opponent.id);
    const buttons = renderInviteButtons(inviterId, guildId);

    const reply = await interaction.reply({
        content: `<@${opponent.id}>, you've been challenged!`,
        embeds: [embed],
        components: [buttons],
        fetchReply: true,
    });

    const timeoutHandle = setTimeout(async () => {
        const invite = store.getInvite(guildId, inviterId);
        if (!invite) return;
        store.deleteInvite(guildId, inviterId);
        try {
            const msg = await interaction.channel?.messages.fetch(invite.messageId);
            if (msg) {
                await msg.edit({
                    content: `⏰ Invitation from <@${inviterId}> to <@${opponent.id}> expired.`,
                    embeds: [], components: [],
                });
            }
        } catch { /* message deleted */ }
    }, 60_000);

    const invite: PendingInvite = {
        inviterId, inviteeId: opponent.id, guildId, channelId,
        messageId: reply.id, expiresAt: Date.now() + 60_000, timeoutHandle,
    };
    store.createInvite(invite);
}

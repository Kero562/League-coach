/**
 * Connect Four game module.
 *
 * Exports commandData, handleCommand, handleButton, ownsButton, onReady —
 * the same interface as the tictactoe module, so the root bot can
 * register it identically.
 */

import { SlashCommandBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, ButtonInteraction, Client } from 'discord.js';

import { execute as inviteExecute } from './commands/invite.js';
import { execute as dropExecute } from './commands/drop.js';
import { execute as cancelExecute } from './commands/cancel.js';
import { handleC4InviteButton } from './interactions/inviteButtons.js';
import { handleC4BoardButton } from './interactions/boardButtons.js';
import { startC4InactivityChecker } from './timeout.js';

// ─── Command Definition ──────────────────────────────────────
export const commandData = new SlashCommandBuilder()
    .setName('c4')
    .setDescription('Connect Four game commands')
    .addSubcommand(sub =>
        sub.setName('invite').setDescription('Challenge another user to Connect Four')
            .addUserOption(opt => opt.setName('opponent').setDescription('The user to challenge').setRequired(true))
    )
    .addSubcommand(sub =>
        sub.setName('drop').setDescription('Drop a piece in a column')
            .addIntegerOption(opt =>
                opt.setName('column').setDescription('Column number (1–7)').setRequired(true)
                    .setMinValue(1).setMaxValue(7)
            )
    )
    .addSubcommand(sub =>
        sub.setName('cancel').setDescription('Cancel your active Connect Four game')
    );

// ─── Subcommand Router ───────────────────────────────────────
const subcommands: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
    invite: inviteExecute,
    drop: dropExecute,
    cancel: cancelExecute,
};

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    const sub = interaction.options.getSubcommand();
    const handler = subcommands[sub];
    if (handler) await handler(interaction);
}

// ─── Button Router ───────────────────────────────────────────
export async function handleButton(interaction: ButtonInteraction): Promise<void> {
    const id = interaction.customId;

    if (id.startsWith('c4_accept_') || id.startsWith('c4_decline_')) {
        await handleC4InviteButton(interaction);
        return;
    }

    if (id.startsWith('c4_col_') || id.startsWith('c4_cancel_')) {
        await handleC4BoardButton(interaction);
        return;
    }
}

export function ownsButton(customId: string): boolean {
    return customId.startsWith('c4_');
}

// ─── Lifecycle ───────────────────────────────────────────────
export function onReady(client: Client): void {
    startC4InactivityChecker(client);
}

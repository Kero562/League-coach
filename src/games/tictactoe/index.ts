/**
 * Tic-Tac-Toe game module.
 *
 * Exports everything the root bot needs to wire up this game:
 * - subcommand handlers (invite, move, cancel)
 * - button interaction handlers
 * - inactivity timeout starter
 * - the SlashCommandBuilder definition for /ttt
 */

import { SlashCommandBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, ButtonInteraction, Client } from 'discord.js';

import { execute as inviteExecute } from './commands/invite.js';
import { execute as moveExecute } from './commands/move.js';
import { execute as cancelExecute } from './commands/cancel.js';
import { handleInviteButton } from './interactions/inviteButtons.js';
import { handleBoardButton } from './interactions/boardButtons.js';
import { startInactivityChecker } from './timeout.js';

// ─── Command Definition ──────────────────────────────────────
export const commandData = new SlashCommandBuilder()
    .setName('ttt')
    .setDescription('Tic-Tac-Toe game commands')
    .addSubcommand(sub =>
        sub.setName('invite').setDescription('Challenge another user to Tic-Tac-Toe')
            .addUserOption(opt => opt.setName('opponent').setDescription('The user to challenge').setRequired(true))
    )
    .addSubcommand(sub =>
        sub.setName('move').setDescription('Make a move in your active game')
            .addStringOption(opt =>
                opt.setName('cell').setDescription('Cell to play (A1–C3)').setRequired(true)
                    .addChoices(
                        { name: 'A1', value: 'A1' }, { name: 'A2', value: 'A2' }, { name: 'A3', value: 'A3' },
                        { name: 'B1', value: 'B1' }, { name: 'B2', value: 'B2' }, { name: 'B3', value: 'B3' },
                        { name: 'C1', value: 'C1' }, { name: 'C2', value: 'C2' }, { name: 'C3', value: 'C3' },
                    )
            )
    )
    .addSubcommand(sub =>
        sub.setName('cancel').setDescription('Cancel your active game')
    );

// ─── Subcommand Router ───────────────────────────────────────
const subcommands: Record<string, (i: ChatInputCommandInteraction) => Promise<void>> = {
    invite: inviteExecute,
    move: moveExecute,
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

    if (id.startsWith('ttt_accept_') || id.startsWith('ttt_decline_')) {
        await handleInviteButton(interaction);
        return;
    }

    if (id.startsWith('ttt_cell_')) {
        await handleBoardButton(interaction);
        return;
    }
}

/** Returns true if the given customId belongs to this game module */
export function ownsButton(customId: string): boolean {
    return customId.startsWith('ttt_');
}

// ─── Lifecycle ───────────────────────────────────────────────
export function onReady(client: Client): void {
    startInactivityChecker(client);
}

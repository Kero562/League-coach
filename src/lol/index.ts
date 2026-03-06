/**
 * LoL Build Module — Module facade
 *
 * Exports the same interface as game modules (commandData, handleCommand,
 * handleButton, ownsButton, onReady) so the root bot can register it
 * identically alongside tictactoe and connectfour.
 */

import type { ChatInputCommandInteraction, ButtonInteraction, Client } from 'discord.js';
import { buildCommandData, execute } from './commands/build.js';

export const commandData = buildCommandData;

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    await execute(interaction);
}

// /build has no button interactions
export async function handleButton(_interaction: ButtonInteraction): Promise<void> { }
export function ownsButton(_customId: string): boolean { return false; }
export function onReady(_client: Client): void { }

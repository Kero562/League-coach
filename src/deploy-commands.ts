import { REST, Routes } from 'discord.js';
import 'dotenv/config';

// ─── Import command modules ──────────────────────────────────
import { commandData as tttCommand } from './games/tictactoe/index.js';
import { commandData as c4Command } from './games/connectfour/index.js';
import { commandData as buildCommand } from './lol/index.js';

// Add all commands here
const allCommands = [
    tttCommand.toJSON(),
    c4Command.toJSON(),
    buildCommand.toJSON(),
];

// ─── Register ────────────────────────────────────────────────
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

if (!token || !clientId) {
    console.error('❌ DISCORD_TOKEN and CLIENT_ID must be set in .env');
    process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

(async () => {
    try {
        console.log(`🔄 Registering ${allCommands.length} slash command(s)…`);

        await rest.put(
            Routes.applicationCommands(clientId),
            { body: allCommands },
        );

        console.log('✅ Slash commands registered globally.');
        console.log('ℹ️  Global commands can take up to 1 hour to appear.');
    } catch (err) {
        console.error('❌ Failed to register commands:', err);
        process.exit(1);
    }
})();

import {
    Client,
    GatewayIntentBits,
    Events,
    type Interaction,
} from 'discord.js';
import 'dotenv/config';

// ─── Import game modules ─────────────────────────────────────
// Each module exports: handleCommand, handleButton, ownsButton, onReady, commandData
import * as tictactoe from './games/tictactoe/index.js';
import * as connectfour from './games/connectfour/index.js';
import * as lolBuild from './lol/index.js';

// Register all command modules here. To add a new module, import it
// and add it to this array.
const gameModules = [
    { name: 'ttt', module: tictactoe },
    { name: 'c4', module: connectfour },
    { name: 'build', module: lolBuild },
];

// ─── Validate env ────────────────────────────────────────────
if (!process.env.DISCORD_TOKEN) {
    console.error('❌ DISCORD_TOKEN is not set. Copy .env.example to .env and fill in your token.');
    process.exit(1);
}

// ─── Create client ───────────────────────────────────────────
const client = new Client({
    intents: [GatewayIntentBits.Guilds],
});

// ─── Interaction handler ─────────────────────────────────────
client.on(Events.InteractionCreate, async (interaction: Interaction) => {
    try {
        // ── Slash commands ──────────────────────────────────
        if (interaction.isChatInputCommand()) {
            const gm = gameModules.find(g => g.name === interaction.commandName);
            if (gm) {
                await gm.module.handleCommand(interaction);
            }
            return;
        }

        // ── Button interactions ─────────────────────────────
        if (interaction.isButton()) {
            for (const gm of gameModules) {
                if (gm.module.ownsButton(interaction.customId)) {
                    await gm.module.handleButton(interaction);
                    return;
                }
            }
        }
    } catch (err) {
        console.error('Interaction error:', err);
        try {
            if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
                await interaction.reply({ content: '💥 Something went wrong.', ephemeral: true });
            }
        } catch { /* expired */ }
    }
});

// ─── Ready ───────────────────────────────────────────────────
client.once(Events.ClientReady, (c) => {
    console.log(`✅ Logged in as ${c.user.tag}`);
    // Initialize each game module
    for (const gm of gameModules) {
        gm.module.onReady(c);
    }
});

// ─── Login ───────────────────────────────────────────────────
client.login(process.env.DISCORD_TOKEN);

import { REST, Routes } from 'discord.js';
import 'dotenv/config';
import { commandData as tttCommand } from './games/tictactoe/index.js';
import { commandData as c4Command } from './games/connectfour/index.js';
import { commandData as buildCommand } from './lol/index.js';

const GUILD_ID = '1076311775827460097';

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN!);

rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID!, GUILD_ID),
    { body: [tttCommand.toJSON(), c4Command.toJSON(), buildCommand.toJSON()] },
).then((r) => {
    console.log(`✅ Registered ${Array.isArray(r) ? r.length : 0} guild commands instantly.`);
    process.exit(0);
}).catch((e) => {
    console.error('❌ Failed:', e);
    process.exit(1);
});

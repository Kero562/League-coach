import type { Client } from 'discord.js';
import { C4Result, C4Status } from './types.js';
import { renderC4BoardEmbed, renderC4Buttons } from './renderer.js';
import * as store from './store.js';

const INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000;
const CHECK_INTERVAL_MS = 15_000;

export function startC4InactivityChecker(client: Client): void {
    setInterval(async () => {
        const timedOut = store.getTimedOutGames(INACTIVITY_TIMEOUT_MS);
        for (const game of timedOut) {
            game.status = C4Status.Finished;
            try {
                const channel = await client.channels.fetch(game.channelId);
                if (channel && channel.isTextBased() && 'messages' in channel) {
                    const msg = await channel.messages.fetch(game.messageId);
                    await msg.edit({
                        content: `⏰ Connect Four game between <@${game.playerRedId}> and <@${game.playerYellowId}> ended due to inactivity.`,
                        embeds: [renderC4BoardEmbed(game, C4Result.Timeout)],
                        components: renderC4Buttons(game, true),
                    });
                }
            } catch { /* channel/message gone */ }
            store.deleteGame(game.gameId);
        }
    }, CHECK_INTERVAL_MS);
}

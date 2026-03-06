import type { Client } from 'discord.js';
import { GameResult, GameStatus } from './types.js';
import { renderBoardEmbed, renderBoardButtons } from './renderer.js';
import * as store from './store.js';

const INACTIVITY_TIMEOUT_MS = 2 * 60 * 1000;
const CHECK_INTERVAL_MS = 15_000;

export function startInactivityChecker(client: Client): void {
    setInterval(async () => {
        const timedOut = store.getTimedOutGames(INACTIVITY_TIMEOUT_MS);
        for (const game of timedOut) {
            game.status = GameStatus.Finished;
            try {
                const channel = await client.channels.fetch(game.channelId);
                if (channel && channel.isTextBased() && 'messages' in channel) {
                    const msg = await channel.messages.fetch(game.messageId);
                    await msg.edit({
                        content: `⏰ Game between <@${game.playerXId}> and <@${game.playerOId}> ended due to inactivity.`,
                        embeds: [renderBoardEmbed(game, GameResult.Timeout)],
                        components: renderBoardButtons(game, true),
                    });
                }
            } catch { /* channel/message gone */ }
            store.deleteGame(game.gameId);
        }
    }, CHECK_INTERVAL_MS);
}

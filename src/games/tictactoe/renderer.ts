import {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} from 'discord.js';
import { type Game, type Board, CellState, GameResult, GameStatus, indexToCellName } from './types.js';

const CELL_EMOJI: Record<CellState, string> = {
    [CellState.Empty]: '⬜',
    [CellState.X]: '❌',
    [CellState.O]: '⭕',
};

function renderBoardText(board: Board): string {
    const header = '⬛ 1️⃣ 2️⃣ 3️⃣';
    const rows = [0, 1, 2].map(r => {
        const label = ['🇦', '🇧', '🇨'][r];
        const cells = [0, 1, 2].map(c => CELL_EMOJI[board[r * 3 + c]!]).join(' ');
        return `${label} ${cells}`;
    });
    return [header, ...rows].join('\n');
}

function resultText(game: Game, result: GameResult): string {
    switch (result) {
        case GameResult.XWins: return `🏆 <@${game.playerXId}> (❌) wins!`;
        case GameResult.OWins: return `🏆 <@${game.playerOId}> (⭕) wins!`;
        case GameResult.Draw: return `🤝 It's a draw!`;
        case GameResult.Timeout: return `⏰ Game ended — inactivity timeout.`;
        case GameResult.Cancelled: return `🚫 Game cancelled.`;
    }
}

export function renderBoardEmbed(game: Game, result?: GameResult): EmbedBuilder {
    const embed = new EmbedBuilder()
        .setTitle('🎮 Tic-Tac-Toe')
        .setColor(result ? 0x2b2d31 : 0x5865f2)
        .addFields(
            { name: 'Players', value: `❌ <@${game.playerXId}>  vs  ⭕ <@${game.playerOId}>`, inline: false },
            { name: 'Board', value: renderBoardText(game.board), inline: false },
        );

    if (result) {
        embed.addFields({ name: 'Result', value: resultText(game, result), inline: false });
    } else {
        const symbol = game.currentTurnUserId === game.playerXId ? '❌' : '⭕';
        embed.addFields({ name: 'Turn', value: `${symbol} <@${game.currentTurnUserId}>'s turn`, inline: false });
    }

    embed.setFooter({ text: 'Cells: A1–C3 | Use buttons or /ttt move' });
    return embed;
}

export function renderBoardButtons(game: Game, disabled = false): ActionRowBuilder<ButtonBuilder>[] {
    const isFinished = game.status === GameStatus.Finished || disabled;

    return [0, 1, 2].map(row => {
        const actionRow = new ActionRowBuilder<ButtonBuilder>();
        for (let col = 0; col < 3; col++) {
            const idx = row * 3 + col;
            const cell = game.board[idx]!;
            const cellName = indexToCellName(idx);

            const btn = new ButtonBuilder()
                .setCustomId(`ttt_cell_${game.gameId}_${idx}`)
                .setStyle(
                    cell === CellState.X ? ButtonStyle.Danger
                        : cell === CellState.O ? ButtonStyle.Success
                            : ButtonStyle.Secondary
                )
                .setDisabled(isFinished || cell !== CellState.Empty);

            btn.setLabel(cell === CellState.Empty ? cellName : cell === CellState.X ? '❌' : '⭕');
            actionRow.addComponents(btn);
        }
        return actionRow;
    });
}

export function renderInviteEmbed(inviterId: string, inviteeId: string): EmbedBuilder {
    return new EmbedBuilder()
        .setTitle('🎮 Tic-Tac-Toe Invitation')
        .setDescription(`<@${inviterId}> has challenged <@${inviteeId}> to a game!`)
        .setColor(0xfee75c)
        .setFooter({ text: 'You have 60 seconds to respond.' });
}

export function renderInviteButtons(inviterId: string, guildId: string): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(`ttt_accept_${inviterId}_${guildId}`)
            .setLabel('Accept').setStyle(ButtonStyle.Success).setEmoji('✅'),
        new ButtonBuilder()
            .setCustomId(`ttt_decline_${inviterId}_${guildId}`)
            .setLabel('Decline').setStyle(ButtonStyle.Danger).setEmoji('❌'),
    );
}

import {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} from 'discord.js';
import {
    type C4Game,
    type C4Board,
    C4Cell,
    C4Result,
    C4Status,
    ROWS,
    COLS,
    idx,
} from './types.js';
import { isColumnAvailable } from './engine.js';

// ─── Emoji Mapping ───────────────────────────────────────────
const CELL_EMOJI: Record<C4Cell, string> = {
    [C4Cell.Empty]: '⚫',
    [C4Cell.Red]: '🔴',
    [C4Cell.Yellow]: '🟡',
};

const WIN_EMOJI: Record<C4Cell.Red | C4Cell.Yellow, string> = {
    [C4Cell.Red]: '🟥',
    [C4Cell.Yellow]: '🟨',
};

// ─── Board Grid (text) ──────────────────────────────────────
function renderBoardText(board: C4Board, winLine: number[] | null): string {
    const header = '1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣';
    const winSet = new Set(winLine ?? []);

    const rows: string[] = [];
    for (let r = 0; r < ROWS; r++) {
        let line = '';
        for (let c = 0; c < COLS; c++) {
            const i = idx(r, c);
            const cell = board[i]!;
            if (winSet.has(i) && cell !== C4Cell.Empty) {
                line += WIN_EMOJI[cell as C4Cell.Red | C4Cell.Yellow];
            } else {
                line += CELL_EMOJI[cell];
            }
        }
        rows.push(line);
    }
    return [header, ...rows].join('\n');
}

// ─── Result Text ─────────────────────────────────────────────
function resultText(game: C4Game, result: C4Result): string {
    switch (result) {
        case C4Result.RedWins: return `🏆 <@${game.playerRedId}> (🔴) wins!`;
        case C4Result.YellowWins: return `🏆 <@${game.playerYellowId}> (🟡) wins!`;
        case C4Result.Draw: return `🤝 It's a draw!`;
        case C4Result.Timeout: return `⏰ Game ended — inactivity timeout.`;
        case C4Result.Cancelled: return `🚫 Game cancelled.`;
    }
}

// ─── Board Embed ─────────────────────────────────────────────
export function renderC4BoardEmbed(game: C4Game, result?: C4Result): EmbedBuilder {
    const embed = new EmbedBuilder()
        .setTitle('🔵 Connect Four')
        .setColor(result ? 0x2b2d31 : 0xed4245)
        .addFields(
            { name: 'Players', value: `🔴 <@${game.playerRedId}>  vs  🟡 <@${game.playerYellowId}>`, inline: false },
            { name: 'Board', value: renderBoardText(game.board, result ? game.winLine : null), inline: false },
        );

    if (game.lastMove) {
        const symbol = game.lastMove.userId === game.playerRedId ? '🔴' : '🟡';
        embed.addFields({
            name: 'Last Move',
            value: `${symbol} <@${game.lastMove.userId}> dropped in column **${game.lastMove.col + 1}**`,
            inline: false,
        });
    }

    if (result) {
        embed.addFields({ name: 'Result', value: resultText(game, result), inline: false });
    } else {
        const symbol = game.currentTurnUserId === game.playerRedId ? '🔴' : '🟡';
        embed.addFields({ name: 'Turn', value: `${symbol} <@${game.currentTurnUserId}>'s turn`, inline: false });
    }

    embed.setFooter({ text: 'Columns 1–7 | Use buttons or /c4 drop' });
    return embed;
}

// ─── Column Buttons ──────────────────────────────────────────
export function renderC4Buttons(game: C4Game, disabled = false): ActionRowBuilder<ButtonBuilder>[] {
    const isFinished = game.status === C4Status.Finished || disabled;

    // Row 1: columns 1–4
    const row1 = new ActionRowBuilder<ButtonBuilder>();
    for (let col = 0; col < 4; col++) {
        row1.addComponents(
            new ButtonBuilder()
                .setCustomId(`c4_col_${game.gameId}_${col}`)
                .setLabel(`${col + 1}`)
                .setStyle(ButtonStyle.Primary)
                .setDisabled(isFinished || !isColumnAvailable(game.board, col))
        );
    }

    // Row 2: columns 5–7 + Cancel
    const row2 = new ActionRowBuilder<ButtonBuilder>();
    for (let col = 4; col < 7; col++) {
        row2.addComponents(
            new ButtonBuilder()
                .setCustomId(`c4_col_${game.gameId}_${col}`)
                .setLabel(`${col + 1}`)
                .setStyle(ButtonStyle.Primary)
                .setDisabled(isFinished || !isColumnAvailable(game.board, col))
        );
    }
    row2.addComponents(
        new ButtonBuilder()
            .setCustomId(`c4_cancel_${game.gameId}`)
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Danger)
            .setEmoji('🚫')
            .setDisabled(isFinished)
    );

    return [row1, row2];
}

// ─── Invite Embed + Buttons ─────────────────────────────────
export function renderC4InviteEmbed(inviterId: string, inviteeId: string): EmbedBuilder {
    return new EmbedBuilder()
        .setTitle('🔵 Connect Four Invitation')
        .setDescription(`<@${inviterId}> has challenged <@${inviteeId}> to Connect Four!`)
        .setColor(0xfee75c)
        .setFooter({ text: 'You have 60 seconds to respond.' });
}

export function renderC4InviteButtons(inviterId: string, guildId: string): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(`c4_accept_${inviterId}_${guildId}`)
            .setLabel('Accept').setStyle(ButtonStyle.Success).setEmoji('✅'),
        new ButtonBuilder()
            .setCustomId(`c4_decline_${inviterId}_${guildId}`)
            .setLabel('Decline').setStyle(ButtonStyle.Danger).setEmoji('❌'),
    );
}

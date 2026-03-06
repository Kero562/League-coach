import {
    type C4Board,
    type C4Game,
    C4Cell,
    C4Result,
    C4Status,
    ROWS,
    COLS,
    idx,
} from './types.js';

// ─── Drop a piece (gravity) ─────────────────────────────────
/**
 * Drops a piece into the given column. Returns the row it landed in,
 * or -1 if the column is full.
 */
export function dropPiece(board: C4Board, col: number, cell: C4Cell): number {
    for (let row = ROWS - 1; row >= 0; row--) {
        if (board[idx(row, col)] === C4Cell.Empty) {
            board[idx(row, col)] = cell;
            return row;
        }
    }
    return -1; // column full
}

/** Returns true if the column has at least one empty cell */
export function isColumnAvailable(board: C4Board, col: number): boolean {
    return board[idx(0, col)] === C4Cell.Empty;
}

// ─── Win Detection ───────────────────────────────────────────
const DIRECTIONS: [number, number][] = [
    [0, 1],  // horizontal →
    [1, 0],  // vertical ↓
    [1, 1],  // diagonal ↘
    [1, -1], // diagonal ↙
];

/**
 * Checks if the last placed piece at (row, col) creates a 4-in-a-row.
 * Returns the array of 4 winning cell indices, or null.
 */
export function checkWinAt(board: C4Board, row: number, col: number): number[] | null {
    const cell = board[idx(row, col)]!;
    if (cell === C4Cell.Empty) return null;

    for (const [dr, dc] of DIRECTIONS) {
        const line = collectLine(board, row, col, dr, dc, cell);
        if (line.length >= 4) return line.slice(0, 4);
    }
    return null;
}

function collectLine(
    board: C4Board, row: number, col: number,
    dr: number, dc: number, cell: C4Cell,
): number[] {
    const indices: number[] = [];

    // Backward
    let r = row - dr, c = col - dc;
    const backward: number[] = [];
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[idx(r, c)] === cell) {
        backward.push(idx(r, c));
        r -= dr;
        c -= dc;
    }
    backward.reverse();
    indices.push(...backward);

    // Center
    indices.push(idx(row, col));

    // Forward
    r = row + dr;
    c = col + dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[idx(r, c)] === cell) {
        indices.push(idx(r, c));
        r += dr;
        c += dc;
    }

    return indices;
}

/**
 * Checks the entire board for any 4-in-a-row. Returns the winning cell
 * type and line, or null. Used for validation/testing.
 */
export function checkWinFull(board: C4Board): { winner: C4Cell.Red | C4Cell.Yellow; line: number[] } | null {
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            if (board[idx(row, col)] === C4Cell.Empty) continue;
            const line = checkWinAt(board, row, col);
            if (line) return { winner: board[idx(row, col)] as C4Cell.Red | C4Cell.Yellow, line };
        }
    }
    return null;
}

/** Returns true if every cell is filled and there's no winner */
export function checkDraw(board: C4Board): boolean {
    return board.every(c => c !== C4Cell.Empty) && checkWinFull(board) === null;
}

// ─── Make Move ───────────────────────────────────────────────
export interface C4MoveError { ok: false; reason: string; }
export interface C4MoveSuccess { ok: true; row: number; result: C4Result | null; winLine: number[] | null; }
export type C4MoveOutcome = C4MoveError | C4MoveSuccess;

export function makeC4Move(game: C4Game, col: number, userId: string): C4MoveOutcome {
    if (game.status !== C4Status.Active) {
        return { ok: false, reason: 'This game has already ended.' };
    }
    if (game.currentTurnUserId !== userId) {
        return { ok: false, reason: 'Not your turn.' };
    }
    if (col < 0 || col > 6) {
        return { ok: false, reason: 'Invalid column. Use 1–7.' };
    }
    if (!isColumnAvailable(game.board, col)) {
        return { ok: false, reason: 'That column is full.' };
    }

    const cell = userId === game.playerRedId ? C4Cell.Red : C4Cell.Yellow;
    const row = dropPiece(game.board, col, cell);

    game.lastMove = { userId, col, row, ts: Date.now() };
    game.lastMoveAt = Date.now();

    // Check win at the drop position
    const winLine = checkWinAt(game.board, row, col);
    if (winLine) {
        game.status = C4Status.Finished;
        game.winLine = winLine;
        const result = cell === C4Cell.Red ? C4Result.RedWins : C4Result.YellowWins;
        return { ok: true, row, result, winLine };
    }

    // Check draw
    if (checkDraw(game.board)) {
        game.status = C4Status.Finished;
        return { ok: true, row, result: C4Result.Draw, winLine: null };
    }

    // Toggle turn
    game.currentTurnUserId =
        game.currentTurnUserId === game.playerRedId
            ? game.playerYellowId
            : game.playerRedId;

    return { ok: true, row, result: null, winLine: null };
}

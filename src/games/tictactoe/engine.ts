import {
    type Board,
    type Game,
    CellState,
    GameResult,
    GameStatus,
} from './types.js';

// ─── Winning Lines ───────────────────────────────────────────
const WIN_LINES: readonly [number, number, number][] = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
    [0, 4, 8], [2, 4, 6],             // Diagonals
];

export function checkWin(board: Board): CellState.X | CellState.O | null {
    for (const [a, b, c] of WIN_LINES) {
        const cell = board[a]!;
        if (cell !== CellState.Empty && cell === board[b] && cell === board[c]) {
            return cell;
        }
    }
    return null;
}

export function checkDraw(board: Board): boolean {
    return board.every(c => c !== CellState.Empty) && checkWin(board) === null;
}

export function getGameResult(game: Game): GameResult | null {
    const winner = checkWin(game.board);
    if (winner === CellState.X) return GameResult.XWins;
    if (winner === CellState.O) return GameResult.OWins;
    if (checkDraw(game.board)) return GameResult.Draw;
    return null;
}

// ─── Make Move ───────────────────────────────────────────────
export interface MoveError { ok: false; reason: string; }
export interface MoveSuccess { ok: true; result: GameResult | null; }
export type MoveOutcome = MoveError | MoveSuccess;

export function makeMove(game: Game, cellIndex: number, userId: string): MoveOutcome {
    if (game.status !== GameStatus.Active) {
        return { ok: false, reason: 'This game has already ended.' };
    }
    if (game.currentTurnUserId !== userId) {
        return { ok: false, reason: 'Not your turn.' };
    }
    if (cellIndex < 0 || cellIndex > 8) {
        return { ok: false, reason: 'Invalid cell. Use A1–C3.' };
    }
    if (game.board[cellIndex] !== CellState.Empty) {
        return { ok: false, reason: 'That cell is already taken.' };
    }

    const symbol = userId === game.playerXId ? CellState.X : CellState.O;
    game.board[cellIndex] = symbol;
    game.lastMoveAt = Date.now();

    const result = getGameResult(game);
    if (result !== null) {
        game.status = GameStatus.Finished;
    } else {
        game.currentTurnUserId =
            game.currentTurnUserId === game.playerXId ? game.playerOId : game.playerXId;
    }

    return { ok: true, result };
}

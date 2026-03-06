import { describe, it, expect } from 'vitest';
import {
    checkWin,
    checkDraw,
    getGameResult,
    makeMove,
} from '../../src/games/tictactoe/engine.js';
import {
    CellState,
    GameResult,
    GameStatus,
    emptyBoard,
    cellNameToIndex,
    indexToCellName,
    CELL_NAMES,
} from '../../src/games/tictactoe/types.js';
import type { Game, Board } from '../../src/games/tictactoe/types.js';

// ─── Helpers ─────────────────────────────────────────────────
const E = CellState.Empty;
const X = CellState.X;
const O = CellState.O;

function board(...cells: CellState[]): Board {
    if (cells.length !== 9) throw new Error('Board must have 9 cells');
    return cells as unknown as Board;
}

function makeGame(b: Board, currentTurn: 'X' | 'O' = 'X'): Game {
    return {
        gameId: 'test-game', guildId: 'test-guild', channelId: 'test-channel',
        playerXId: 'player-x', playerOId: 'player-o',
        currentTurnUserId: currentTurn === 'X' ? 'player-x' : 'player-o',
        board: b, messageId: 'test-message', status: GameStatus.Active,
        createdAt: Date.now(), lastMoveAt: Date.now(),
    };
}

// ─── Cell Name Mapping ───────────────────────────────────────
describe('Cell Name Mapping', () => {
    it('maps A1 to 0', () => { expect(cellNameToIndex('A1')).toBe(0); });
    it('maps C3 to 8', () => { expect(cellNameToIndex('C3')).toBe(8); });
    it('maps B2 to 4 (center)', () => { expect(cellNameToIndex('B2')).toBe(4); });
    it('is case-insensitive', () => {
        expect(cellNameToIndex('a1')).toBe(0);
        expect(cellNameToIndex('b3')).toBe(5);
    });
    it('returns null for invalid names', () => {
        expect(cellNameToIndex('D1')).toBeNull();
        expect(cellNameToIndex('A4')).toBeNull();
        expect(cellNameToIndex('')).toBeNull();
        expect(cellNameToIndex('ZZ')).toBeNull();
    });
    it('round-trips all cells', () => {
        for (let i = 0; i < 9; i++) {
            expect(cellNameToIndex(indexToCellName(i))).toBe(i);
        }
    });
    it('has exactly 9 cell names', () => { expect(CELL_NAMES.length).toBe(9); });
});

// ─── Win Detection ───────────────────────────────────────────
describe('checkWin', () => {
    it('detects top row X win', () => { expect(checkWin(board(X, X, X, E, O, O, E, E, E))).toBe(X); });
    it('detects middle row O win', () => { expect(checkWin(board(X, E, X, O, O, O, X, E, E))).toBe(O); });
    it('detects bottom row X win', () => { expect(checkWin(board(O, O, E, E, E, E, X, X, X))).toBe(X); });
    it('detects left column X win', () => { expect(checkWin(board(X, O, E, X, O, E, X, E, E))).toBe(X); });
    it('detects center column O win', () => { expect(checkWin(board(X, O, E, E, O, X, E, O, E))).toBe(O); });
    it('detects right column X win', () => { expect(checkWin(board(O, E, X, E, O, X, E, E, X))).toBe(X); });
    it('detects main diagonal X win', () => { expect(checkWin(board(X, O, E, E, X, O, E, E, X))).toBe(X); });
    it('detects anti-diagonal O win', () => { expect(checkWin(board(X, E, O, X, O, E, O, E, X))).toBe(O); });
    it('returns null when no winner', () => { expect(checkWin(board(X, O, X, O, X, O, O, X, E))).toBeNull(); });
    it('returns null on empty board', () => { expect(checkWin(emptyBoard())).toBeNull(); });
});

// ─── Draw Detection ──────────────────────────────────────────
describe('checkDraw', () => {
    it('detects a draw', () => { expect(checkDraw(board(X, O, X, X, O, O, O, X, X))).toBe(true); });
    it('returns false when winner exists', () => { expect(checkDraw(board(X, X, X, O, O, X, O, X, O))).toBe(false); });
    it('returns false on non-full board', () => { expect(checkDraw(board(X, O, E, E, E, E, E, E, E))).toBe(false); });
});

// ─── getGameResult ───────────────────────────────────────────
describe('getGameResult', () => {
    it('returns XWins', () => { expect(getGameResult(makeGame(board(X, X, X, O, O, E, E, E, E)))).toBe(GameResult.XWins); });
    it('returns OWins', () => { expect(getGameResult(makeGame(board(X, E, X, O, O, O, X, E, E)))).toBe(GameResult.OWins); });
    it('returns Draw', () => { expect(getGameResult(makeGame(board(X, O, X, X, O, O, O, X, X)))).toBe(GameResult.Draw); });
    it('returns null in progress', () => { expect(getGameResult(makeGame(board(X, O, E, E, E, E, E, E, E)))).toBeNull(); });
});

// ─── makeMove ────────────────────────────────────────────────
describe('makeMove', () => {
    it('places X on valid move', () => {
        const game = makeGame(emptyBoard(), 'X');
        const result = makeMove(game, 0, 'player-x');
        expect(result.ok).toBe(true);
        expect(game.board[0]).toBe(X);
        expect(game.currentTurnUserId).toBe('player-o');
    });
    it('rejects wrong turn', () => {
        const result = makeMove(makeGame(emptyBoard(), 'X'), 0, 'player-o');
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.reason).toContain('Not your turn');
    });
    it('rejects occupied cell', () => {
        const b = emptyBoard(); b[4] = X;
        const result = makeMove(makeGame(b, 'O'), 4, 'player-o');
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.reason).toContain('already taken');
    });
    it('rejects finished game', () => {
        const game = makeGame(emptyBoard(), 'X'); game.status = GameStatus.Finished;
        const result = makeMove(game, 0, 'player-x');
        expect(result.ok).toBe(false);
    });
    it('returns XWins on winning move', () => {
        const result = makeMove(makeGame(board(X, X, E, O, O, E, E, E, E), 'X'), 2, 'player-x');
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.result).toBe(GameResult.XWins);
    });
    it('returns Draw on final move', () => {
        const result = makeMove(makeGame(board(X, O, X, X, O, O, O, X, E), 'X'), 8, 'player-x');
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.result).toBe(GameResult.Draw);
    });
    it('returns null result when game continues', () => {
        const result = makeMove(makeGame(emptyBoard(), 'X'), 4, 'player-x');
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.result).toBeNull();
    });
});

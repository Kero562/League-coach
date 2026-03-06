// ─── Cell State ───────────────────────────────────────────────
export enum C4Cell {
    Empty = 0,
    Red = 1,
    Yellow = 2,
}

// ─── Board Constants ─────────────────────────────────────────
export const ROWS = 6;
export const COLS = 7;
export const BOARD_SIZE = ROWS * COLS; // 42

export type C4Board = C4Cell[];

export function emptyC4Board(): C4Board {
    return new Array(BOARD_SIZE).fill(C4Cell.Empty);
}

/** Convert (row, col) to flat index. Row 0 = top. */
export function idx(row: number, col: number): number {
    return row * COLS + col;
}

// ─── Game Result ─────────────────────────────────────────────
export enum C4Result {
    RedWins = 'RED_WINS',
    YellowWins = 'YELLOW_WINS',
    Draw = 'DRAW',
    Timeout = 'TIMEOUT',
    Cancelled = 'CANCELLED',
}

export enum C4Status {
    Active = 'ACTIVE',
    Finished = 'FINISHED',
}

// ─── Last Move ───────────────────────────────────────────────
export interface LastMove {
    userId: string;
    col: number;
    row: number;
    ts: number;
}

// ─── Game Model ──────────────────────────────────────────────
export interface C4Game {
    gameId: string;
    gameType: 'c4';
    guildId: string;
    channelId: string;
    messageId: string;
    playerRedId: string;
    playerYellowId: string;
    currentTurnUserId: string;
    board: C4Board;
    lastMove: LastMove | null;
    status: C4Status;
    createdAt: number;
    lastMoveAt: number;
    /** Indices of the 4 winning cells (set on win) */
    winLine: number[] | null;
}

// ─── Pending Invite ──────────────────────────────────────────
export interface C4PendingInvite {
    inviterId: string;
    inviteeId: string;
    guildId: string;
    channelId: string;
    messageId: string;
    expiresAt: number;
    timeoutHandle: ReturnType<typeof setTimeout>;
}

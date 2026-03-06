// ─── Cell State ───────────────────────────────────────────────
export enum CellState {
    Empty = 0,
    X = 1,
    O = 2,
}

// ─── Cell Naming (A1–C3) ─────────────────────────────────────
export const CELL_NAMES = [
    'A1', 'A2', 'A3',
    'B1', 'B2', 'B3',
    'C1', 'C2', 'C3',
] as const;

export type CellName = (typeof CELL_NAMES)[number];

const CELL_NAME_TO_INDEX: Record<CellName, number> = {
    A1: 0, A2: 1, A3: 2,
    B1: 3, B2: 4, B3: 5,
    C1: 6, C2: 7, C3: 8,
};

export function cellNameToIndex(name: string): number | null {
    const upper = name.toUpperCase() as CellName;
    return CELL_NAME_TO_INDEX[upper] ?? null;
}

export function indexToCellName(index: number): CellName {
    return CELL_NAMES[index]!;
}

// ─── Game Result ─────────────────────────────────────────────
export enum GameResult {
    XWins = 'X_WINS',
    OWins = 'O_WINS',
    Draw = 'DRAW',
    Timeout = 'TIMEOUT',
    Cancelled = 'CANCELLED',
}

// ─── Game Status ─────────────────────────────────────────────
export enum GameStatus {
    Active = 'ACTIVE',
    Finished = 'FINISHED',
}

// ─── Board Type ──────────────────────────────────────────────
export type Board = [
    CellState, CellState, CellState,
    CellState, CellState, CellState,
    CellState, CellState, CellState,
];

export function emptyBoard(): Board {
    return [
        CellState.Empty, CellState.Empty, CellState.Empty,
        CellState.Empty, CellState.Empty, CellState.Empty,
        CellState.Empty, CellState.Empty, CellState.Empty,
    ];
}

// ─── Game Model ──────────────────────────────────────────────
export interface Game {
    gameId: string;
    guildId: string;
    channelId: string;
    playerXId: string;
    playerOId: string;
    currentTurnUserId: string;
    board: Board;
    messageId: string;
    status: GameStatus;
    createdAt: number;
    lastMoveAt: number;
}

// ─── Pending Invite ──────────────────────────────────────────
export interface PendingInvite {
    inviterId: string;
    inviteeId: string;
    guildId: string;
    channelId: string;
    messageId: string;
    expiresAt: number;
    timeoutHandle: ReturnType<typeof setTimeout>;
}

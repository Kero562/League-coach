import { type Game, type PendingInvite, GameStatus, emptyBoard } from './types.js';
import * as registry from '../../shared/gameRegistry.js';
import { randomUUID } from 'node:crypto';

// ─── In-Memory Stores ────────────────────────────────────────
const games = new Map<string, Game>();
const invites = new Map<string, PendingInvite>();

// ─── Locking (delegate to shared) ────────────────────────────
export const acquireLock = registry.acquireLock;
export const releaseLock = registry.releaseLock;

// ─── Active game check (delegate to shared) ──────────────────
export const hasActiveGame = registry.hasActiveGame;

// ─── Invite Operations ──────────────────────────────────────
function inviteKey(guildId: string, inviterId: string): string {
    return `ttt:${guildId}:${inviterId}`;
}

export function createInvite(invite: PendingInvite): void {
    invites.set(inviteKey(invite.guildId, invite.inviterId), invite);
}

export function getInvite(guildId: string, inviterId: string): PendingInvite | undefined {
    return invites.get(inviteKey(guildId, inviterId));
}

export function deleteInvite(guildId: string, inviterId: string): boolean {
    const invite = invites.get(inviteKey(guildId, inviterId));
    if (invite) clearTimeout(invite.timeoutHandle);
    return invites.delete(inviteKey(guildId, inviterId));
}

// ─── Game Operations ─────────────────────────────────────────
export interface CreateGameParams {
    guildId: string;
    channelId: string;
    playerXId: string;
    playerOId: string;
    messageId: string;
}

export function createGame(params: CreateGameParams): Game {
    const now = Date.now();
    const game: Game = {
        gameId: randomUUID(),
        guildId: params.guildId,
        channelId: params.channelId,
        playerXId: params.playerXId,
        playerOId: params.playerOId,
        currentTurnUserId: params.playerXId,
        board: emptyBoard(),
        messageId: params.messageId,
        status: GameStatus.Active,
        createdAt: now,
        lastMoveAt: now,
    };

    games.set(game.gameId, game);
    registry.registerUser(game.guildId, game.playerXId, 'ttt', game.gameId);
    registry.registerUser(game.guildId, game.playerOId, 'ttt', game.gameId);
    return game;
}

export function getGame(gameId: string): Game | undefined {
    return games.get(gameId);
}

export function getGameByUser(guildId: string, userId: string): Game | undefined {
    const info = registry.getActiveGameInfo(guildId, userId);
    if (!info || info.gameType !== 'ttt') return undefined;
    return games.get(info.gameId);
}

export function deleteGame(gameId: string): void {
    const game = games.get(gameId);
    if (!game) return;
    registry.unregisterUser(game.guildId, game.playerXId);
    registry.unregisterUser(game.guildId, game.playerOId);
    games.delete(gameId);
}

export function getTimedOutGames(timeoutMs: number): Game[] {
    const now = Date.now();
    const timedOut: Game[] = [];
    for (const game of games.values()) {
        if (game.status === GameStatus.Active && now - game.lastMoveAt > timeoutMs) {
            timedOut.push(game);
        }
    }
    return timedOut;
}

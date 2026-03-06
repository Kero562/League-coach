import { type C4Game, type C4PendingInvite, C4Status, emptyC4Board } from './types.js';
import * as registry from '../../shared/gameRegistry.js';
import { randomUUID } from 'node:crypto';

// ─── In-Memory Stores ────────────────────────────────────────
const games = new Map<string, C4Game>();
const invites = new Map<string, C4PendingInvite>();

// ─── Locking (delegate to shared) ────────────────────────────
export const acquireLock = registry.acquireLock;
export const releaseLock = registry.releaseLock;
export const hasActiveGame = registry.hasActiveGame;

// ─── Invite Operations ──────────────────────────────────────
function inviteKey(guildId: string, inviterId: string): string {
    return `c4:${guildId}:${inviterId}`;
}

export function createInvite(invite: C4PendingInvite): void {
    invites.set(inviteKey(invite.guildId, invite.inviterId), invite);
}

export function getInvite(guildId: string, inviterId: string): C4PendingInvite | undefined {
    return invites.get(inviteKey(guildId, inviterId));
}

export function deleteInvite(guildId: string, inviterId: string): boolean {
    const inv = invites.get(inviteKey(guildId, inviterId));
    if (inv) clearTimeout(inv.timeoutHandle);
    return invites.delete(inviteKey(guildId, inviterId));
}

// ─── Game Operations ─────────────────────────────────────────
export interface CreateC4GameParams {
    guildId: string;
    channelId: string;
    playerRedId: string;
    playerYellowId: string;
    messageId: string;
}

export function createGame(params: CreateC4GameParams): C4Game {
    const now = Date.now();
    const game: C4Game = {
        gameId: randomUUID(),
        gameType: 'c4',
        guildId: params.guildId,
        channelId: params.channelId,
        messageId: params.messageId,
        playerRedId: params.playerRedId,
        playerYellowId: params.playerYellowId,
        currentTurnUserId: params.playerRedId, // Red starts
        board: emptyC4Board(),
        lastMove: null,
        status: C4Status.Active,
        createdAt: now,
        lastMoveAt: now,
        winLine: null,
    };

    games.set(game.gameId, game);
    registry.registerUser(game.guildId, game.playerRedId, 'c4', game.gameId);
    registry.registerUser(game.guildId, game.playerYellowId, 'c4', game.gameId);
    return game;
}

export function getGame(gameId: string): C4Game | undefined {
    return games.get(gameId);
}

export function getGameByUser(guildId: string, userId: string): C4Game | undefined {
    const info = registry.getActiveGameInfo(guildId, userId);
    if (!info || info.gameType !== 'c4') return undefined;
    return games.get(info.gameId);
}

export function deleteGame(gameId: string): void {
    const game = games.get(gameId);
    if (!game) return;
    registry.unregisterUser(game.guildId, game.playerRedId);
    registry.unregisterUser(game.guildId, game.playerYellowId);
    games.delete(gameId);
}

export function getTimedOutGames(timeoutMs: number): C4Game[] {
    const now = Date.now();
    const timedOut: C4Game[] = [];
    for (const game of games.values()) {
        if (game.status === C4Status.Active && now - game.lastMoveAt > timeoutMs) {
            timedOut.push(game);
        }
    }
    return timedOut;
}

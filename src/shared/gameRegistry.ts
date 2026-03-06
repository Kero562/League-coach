/**
 * Shared Game Registry
 *
 * Tracks which users are in active games across ALL game types (ttt, c4, etc.).
 * Each game's store calls register/unregister when creating/deleting games.
 * This enables cross-game enforcement of "one active game per user per guild".
 */

// Maps `${guildId}:${userId}` → `${gameType}:${gameId}`
const userGames = new Map<string, string>();

// Per-game lock set
const locks = new Set<string>();

function userKey(guildId: string, userId: string): string {
    return `${guildId}:${userId}`;
}

/** Returns true if the user has any active game (any type) in the guild */
export function hasActiveGame(guildId: string, userId: string): boolean {
    return userGames.has(userKey(guildId, userId));
}

/** Returns the active game info for a user, or undefined */
export function getActiveGameInfo(guildId: string, userId: string): { gameType: string; gameId: string } | undefined {
    const val = userGames.get(userKey(guildId, userId));
    if (!val) return undefined;
    const [gameType, gameId] = val.split(':');
    return { gameType: gameType!, gameId: gameId! };
}

/** Register a user as being in an active game */
export function registerUser(guildId: string, userId: string, gameType: string, gameId: string): void {
    userGames.set(userKey(guildId, userId), `${gameType}:${gameId}`);
}

/** Unregister a user from their active game */
export function unregisterUser(guildId: string, userId: string): void {
    userGames.delete(userKey(guildId, userId));
}

// ─── Locking ─────────────────────────────────────────────────

export function acquireLock(gameId: string): boolean {
    if (locks.has(gameId)) return false;
    locks.add(gameId);
    return true;
}

export function releaseLock(gameId: string): void {
    locks.delete(gameId);
}

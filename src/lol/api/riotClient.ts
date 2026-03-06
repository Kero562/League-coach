/**
 * Riot API HTTP Client
 *
 * Features:
 * - Rate limiting: 20 req/s, 100 req/2min (free dev key limits)
 * - Retry on 429 with Retry-After header
 * - Exponential backoff on 5xx errors
 * - Region/platform routing
 */

// ─── Region Routing ──────────────────────────────────────────
const PLATFORM_TO_REGION: Record<string, string> = {
    na1: 'americas', br1: 'americas', la1: 'americas', la2: 'americas',
    euw1: 'europe', eun1: 'europe', tr1: 'europe', ru: 'europe',
    kr: 'asia', jp1: 'asia',
    oc1: 'sea', ph2: 'sea', sg2: 'sea', th2: 'sea', tw2: 'sea', vn2: 'sea',
};

export function platformToRegion(platform: string): string {
    return PLATFORM_TO_REGION[platform.toLowerCase()] ?? 'americas';
}

export function platformBaseUrl(platform: string): string {
    return `https://${platform.toLowerCase()}.api.riotgames.com`;
}

export function regionalBaseUrl(platform: string): string {
    const region = platformToRegion(platform);
    return `https://${region}.api.riotgames.com`;
}

// ─── Rate Limiter (token bucket) ─────────────────────────────
class RateLimiter {
    private queue: Array<{ resolve: () => void }> = [];
    private shortWindow: number[] = [];  // timestamps for 1s window
    private longWindow: number[] = [];   // timestamps for 2min window
    private processing = false;

    constructor(
        private shortLimit = 20,
        private shortMs = 1000,
        private longLimit = 100,
        private longMs = 120_000,
    ) { }

    async acquire(): Promise<void> {
        return new Promise<void>(resolve => {
            this.queue.push({ resolve });
            this.process();
        });
    }

    private process(): void {
        if (this.processing) return;
        this.processing = true;

        const tryNext = () => {
            if (this.queue.length === 0) {
                this.processing = false;
                return;
            }

            const now = Date.now();
            this.shortWindow = this.shortWindow.filter(t => now - t < this.shortMs);
            this.longWindow = this.longWindow.filter(t => now - t < this.longMs);

            if (this.shortWindow.length >= this.shortLimit) {
                const waitMs = this.shortMs - (now - this.shortWindow[0]!) + 50;
                setTimeout(tryNext, waitMs);
                return;
            }

            if (this.longWindow.length >= this.longLimit) {
                const waitMs = this.longMs - (now - this.longWindow[0]!) + 100;
                setTimeout(tryNext, waitMs);
                return;
            }

            this.shortWindow.push(now);
            this.longWindow.push(now);

            const item = this.queue.shift()!;
            item.resolve();

            // Process next immediately if queue not empty
            if (this.queue.length > 0) {
                setImmediate(tryNext);
            } else {
                this.processing = false;
            }
        };

        tryNext();
    }
}

const limiter = new RateLimiter();

// ─── Response Cache ──────────────────────────────────────────
interface CacheEntry {
    data: unknown;
    expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const DEFAULT_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

function getCached(key: string): unknown | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        cache.delete(key);
        return null;
    }
    return entry.data;
}

function setCache(key: string, data: unknown, ttl = DEFAULT_CACHE_TTL): void {
    cache.set(key, { data, expiresAt: Date.now() + ttl });
}

// ─── HTTP Fetch with Rate Limiting ───────────────────────────
export interface RiotApiError {
    status: number;
    message: string;
}

const MAX_RETRIES = 3;

export async function riotFetch<T>(url: string, apiKey: string, cacheTtl?: number): Promise<T> {
    const cached = getCached(url);
    if (cached !== null) return cached as T;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        await limiter.acquire();

        const res = await fetch(url, {
            headers: { 'X-Riot-Token': apiKey },
        });

        if (res.ok) {
            const data = await res.json() as T;
            setCache(url, data, cacheTtl);
            return data;
        }

        // Rate limited
        if (res.status === 429) {
            const retryAfter = parseInt(res.headers.get('Retry-After') ?? '2', 10);
            await sleep((retryAfter + 1) * 1000);
            continue;
        }

        // Server error — backoff
        if (res.status >= 500) {
            await sleep(Math.pow(2, attempt) * 1000);
            continue;
        }

        // Client error — don't retry
        const errBody = await res.text().catch(() => '');
        throw { status: res.status, message: errBody || res.statusText } as RiotApiError;
    }

    throw { status: 429, message: 'Rate limit exceeded after retries' } as RiotApiError;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

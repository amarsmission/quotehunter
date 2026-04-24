/**
 * Redis Cloud — quote cache.
 * TLS connection string: rediss://default:<password>@<host>:<port>
 *
 * Cache keys: lookup:<material>:<region>:<volume>
 * TTL: 6h default (hackathon demos are short; also short-window commodity pricing matters)
 */

import { Redis } from "ioredis";

let _client: Redis | null = null;
let _warned = false;

function client(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) {
    if (!_warned) {
      console.warn("[redis] no REDIS_URL — cache disabled, always fresh fetch");
      _warned = true;
    }
    return null;
  }
  if (!_client) {
    _client = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    _client.on("error", (e) => console.error("[redis] error:", e.message));
  }
  return _client;
}

export async function cacheGet<T = any>(key: string): Promise<T | null> {
  const c = client();
  if (!c) return null;
  try {
    const raw = await c.get(`qh:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (e: any) {
    console.error("[redis] get failed:", e.message);
    return null;
  }
}

export async function cacheSet(key: string, value: any, ttlSeconds = 6 * 3600): Promise<void> {
  const c = client();
  if (!c) return;
  try {
    await c.set(`qh:${key}`, JSON.stringify(value), "EX", ttlSeconds);
  } catch (e: any) {
    console.error("[redis] set failed:", e.message);
  }
}

export async function closeRedis(): Promise<void> {
  if (_client) {
    try { await _client.quit(); } catch {}
    _client = null;
  }
}

export async function cacheStats(): Promise<{ connected: boolean; keys: number }> {
  const c = client();
  if (!c) return { connected: false, keys: 0 };
  try {
    const keys = await c.keys("qh:*");
    return { connected: true, keys: keys.length };
  } catch {
    return { connected: false, keys: 0 };
  }
}

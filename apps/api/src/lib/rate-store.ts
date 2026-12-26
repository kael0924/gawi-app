import { Redis } from "@upstash/redis";
import type { Env } from "hono";
import { type HonoConfigType, MemoryStore, RedisStore, type Store } from "hono-rate-limiter";

/**
 * Where rate-limit counts live. With UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and
 * KV_REST_API_TOKEN) set (production on
 * Vercel, where many function instances serve requests) every instance shares one count in Redis. Without them
 * each process counts in memory, which is right for one local server and for tests.
 *
 * If Redis can't be reached the limiter falls back to memory instead of failing the request: limits then apply
 * per instance until Redis answers again. Sign-in limits are Better Auth's and live in Postgres either way.
 */
let redis: Redis | null | undefined;
// The Vercel Upstash integration names them KV_REST_API_URL / KV_REST_API_TOKEN; Redis.fromEnv() reads either pair.
const hasRedisEnv = () =>
  Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN),
  );
function client() {
  if (redis === undefined) redis = hasRedisEnv() && process.env.NODE_ENV !== "test" ? Redis.fromEnv() : null;
  return redis;
}

class SharedStore<E extends Env> implements Store<E> {
  private memory = new MemoryStore<E>();
  private warned = false;
  constructor(private shared: Store<E>) {}

  init(options: HonoConfigType<E>) {
    this.memory.init(options);
    this.shared.init?.(options);
  }
  private fallback(e: unknown) {
    // Only the error's kind: Upstash messages can quote the command, and with it the limiter key.
    if (!this.warned)
      console.error(
        `[rate-limit] Redis unavailable, counting in memory (${e instanceof Error ? e.name : "unknown error"})`,
      );
    this.warned = true;
  }
  async increment(key: string) {
    try {
      const r = await this.shared.increment(key);
      this.warned = false;
      return r;
    } catch (e) {
      this.fallback(e);
      return this.memory.increment(key);
    }
  }
  async decrement(key: string) {
    try {
      await this.shared.decrement?.(key);
    } catch (e) {
      this.fallback(e);
      this.memory.decrement(key);
    }
  }
  async get(key: string) {
    try {
      return await this.shared.get?.(key);
    } catch (e) {
      this.fallback(e);
      return this.memory.get(key);
    }
  }
  async resetKey(key: string) {
    try {
      await this.shared.resetKey?.(key);
    } catch (e) {
      this.fallback(e);
      this.memory.resetKey(key);
    }
  }
}

/** A store for one limiter; `undefined` means the limiter's own in-memory default. */
export function limitStore<E extends Env = Env>(name: string): Store<E> | undefined {
  const c = client();
  if (!c) return undefined;
  // @upstash/redis has the scriptLoad / evalsha / decr / del calls RedisStore needs.
  const shared = new RedisStore<E>({ client: c as never, prefix: `gawi:rl:${name}:` });
  return new SharedStore<E>(shared);
}

/**
 * A count per key for one calendar day (the caller puts the date in the key). Shares the limiter's Redis when
 * configured, so every function instance sees the same count; memory otherwise.
 */
export function dailyCounter(name: string) {
  const store: Store = limitStore(name) ?? new MemoryStore();
  // Keys carry their date, so a window a little over a day only cleans them up.
  store.init?.({ windowMs: 26 * 60 * 60 * 1000 } as HonoConfigType<Env>);
  return {
    hit: async (key: string) => (await store.increment(key)).totalHits,
    undo: async (key: string) => {
      await store.decrement(key);
    },
    peek: async (key: string) => (await store.get?.(key))?.totalHits ?? 0,
  };
}

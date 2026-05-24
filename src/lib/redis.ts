import { Redis } from '@upstash/redis';

interface IRedisClient {
  get<T>(key: string): Promise<T | null>;
  set(
    key: string,
    value: any,
    options?: { ex?: number; nx?: boolean }
  ): Promise<'OK' | number | null>;
  del(key: string): Promise<number>;
}

// In-Memory fallback for local testing when Upstash variables are not provided
class InMemoryRedisMock implements IRedisClient {
  private store = new Map<string, { value: any; expiresAt?: number }>();

  async get<T>(key: string): Promise<T | null> {
    const item = this.store.get(key);
    if (!item) return null;

    if (item.expiresAt && item.expiresAt < Date.now()) {
      this.store.delete(key);
      return null;
    }
    return item.value as T;
  }

  async set(
    key: string,
    value: any,
    options?: { ex?: number; nx?: boolean }
  ): Promise<'OK' | number | null> {
    const hasKey = this.store.has(key);
    const item = this.store.get(key);
    const isExpired = item && item.expiresAt && item.expiresAt < Date.now();

    if (options?.nx && hasKey && !isExpired) {
      return null; // SETNX behavior: returns null if key already exists
    }

    if (isExpired) {
      this.store.delete(key);
    }

    const expiresAt = options?.ex ? Date.now() + options.ex * 1000 : undefined;
    this.store.set(key, { value, expiresAt });
    
    // For NX, if succeeded, return 1 (standard Redis SETNX output) or "OK"
    return options?.nx ? 1 : 'OK';
  }

  async del(key: string): Promise<number> {
    const existed = this.store.has(key);
    this.store.delete(key);
    return existed ? 1 : 0;
  }
}

let redis: IRedisClient;

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

if (url && token) {
  console.log('⚡ Redis Client: Initialized using Upstash Redis Cloud.');
  redis = new Redis({
    url,
    token,
  }) as unknown as IRedisClient;
} else {
  console.warn(
    '⚠️ Redis Client: Credentials missing. Falling back to InMemoryRedisMock for local execution.'
  );
  if (!globalThis.inMemoryRedisGlobal) {
    globalThis.inMemoryRedisGlobal = new InMemoryRedisMock();
  }
  redis = globalThis.inMemoryRedisGlobal;
}

declare global {
  var inMemoryRedisGlobal: InMemoryRedisMock | undefined;
}

export { redis };

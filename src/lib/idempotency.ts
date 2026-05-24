import { redis } from './redis';

export interface IdempotentResponse {
  status: number;
  body: any;
}

/**
 * Retrieves a cached API response for an idempotency key from Redis.
 */
export async function getIdempotentResponse(
  key: string
): Promise<IdempotentResponse | null> {
  if (!key) return null;
  
  const data = await redis.get<any>(`idempotency:${key}`);
  if (!data) return null;

  try {
    // Upstash client parses json automatically sometimes, handle both string and object
    if (typeof data === 'string') {
      return JSON.parse(data);
    }
    return data as IdempotentResponse;
  } catch (err) {
    console.error('Error parsing cached idempotency response:', err);
    return null;
  }
}

/**
 * Saves an API response against an idempotency key in Redis with a standard 24-hour expiration (86400s).
 */
export async function saveIdempotentResponse(
  key: string,
  response: IdempotentResponse,
  ttlSeconds = 86400
): Promise<void> {
  if (!key) return;
  
  await redis.set(`idempotency:${key}`, JSON.stringify(response), {
    ex: ttlSeconds,
  });
}

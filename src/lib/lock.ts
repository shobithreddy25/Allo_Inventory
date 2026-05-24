import { redis } from './redis';

/**
 * Acquires a distributed lock in Redis for a specific product SKU inside a warehouse.
 * Prevents race conditions during stock check and reservation processes.
 * @param productId Product Identifier
 * @param warehouseId Warehouse Identifier
 * @param ttlSeconds Lock expiry time (default 5 seconds) to prevent permanent deadlocks
 * @returns boolean indicating if the lock was successfully acquired
 */
export async function acquireLock(
  productId: string,
  warehouseId: string,
  ttlSeconds = 5
): Promise<boolean> {
  const key = `lock:stock:${productId}:${warehouseId}`;
  
  // Try to set key only if it does not exist (nx: true) with a Time-To-Live (ex: ttlSeconds)
  const result = await redis.set(key, '1', { nx: true, ex: ttlSeconds });
  
  // Upstash Redis returns null if key already exists (SETNX failed)
  return result !== null;
}

/**
 * Releases the distributed lock in Redis, allowing other operations on this product stock.
 */
export async function releaseLock(
  productId: string,
  warehouseId: string
): Promise<void> {
  const key = `lock:stock:${productId}:${warehouseId}`;
  await redis.del(key);
}

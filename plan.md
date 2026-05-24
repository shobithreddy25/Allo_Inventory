# Allo Engineering Take-Home Exercise - Project Plan

This document outlines the design, architecture, and step-by-step implementation guide for the inventory and reservation system.

---

## Technical Stack
- **Framework**: Next.js 14 (App Router) + TypeScript
- **Database**: PostgreSQL (Prisma ORM)
- **Locking/Idempotency**: Upstash Redis (Serverless-optimized Redis client)
- **Styling**: Tailwind CSS + shadcn/ui components (Premium Glassmorphism Dark Mode)
- **Validation**: Zod (shared schemas)
- **Cron/Expiry**: Vercel Cron-compatible API endpoint + Lazy cleanup on read

---

## Architecture & Concurrency Control

### Concurrency Strategy
1. **Redis Key Lock (`SETNX`)**:
   - Before executing stock checks or reservations, we acquire a distributed lock in Redis for the specific product and warehouse: `lock:stock:${productId}:${warehouseId}` with a short Time-To-Live (TTL) of 5 seconds to prevent deadlocks.
   - If lock is held, requests backoff and retry briefly before returning `409` or waiting.
2. **PostgreSQL Row Lock (`SELECT ... FOR UPDATE`)**:
   - Inside a database transaction, we query the exact `Stock` row with a raw `FOR UPDATE` modifier.
   - PostgreSQL queues concurrent updates on that row, ensuring perfectly isolated, serializable updates to `reservedUnits`.

### Idempotency Strategy
- **Header**: `Idempotency-Key` or `X-Idempotency-Key`.
- **Storage**: Keyed in Redis as `idempotency:${key}` storing `{ status: number, body: any }` with a 24-hour expiration (TTL).
- **Execution Flow**:
  - Request checks Redis for `idempotency:${key}`.
  - If hit: Return cached response immediately.
  - If miss: Acquire lock, execute transaction, cache response in Redis, release lock, return response.

### Expiry Strategy
- **Lazy Expiry Cleanup**:
  - Whenever products or stocks are read (`GET /api/products` or during a new reservation request), we run a fast database scan to find expired `PENDING` reservations (`expiresAt < now()`).
  - These are marked as `RELEASED` and the respective stock `reservedUnits` are decremented in a unified transaction.
- **Active Cron Job**:
  - Endpoint `/api/cron/release-expired` can be periodically pinged (e.g. every 1-5 minutes) to perform batch releases.

---

## Detailed Step-by-Step Implementation Roadmap

### Phase 1: Setup & Initialization
- Create Next.js project inside the workspace.
- Install dependencies: `prisma`, `@prisma/client`, `@upstash/redis`, `zod`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tailwindcss-animate`, `radix-ui` primitives, etc.
- Set up Tailwind CSS and global CSS styles for glassmorphism.
- Set up Prisma database schema and migration models.
- Create a seed script (`prisma/seed.ts`) with realistic products, warehouses, and starting stock.

### Phase 2: Core Database & API Services
- Establish Prisma client and Redis clients.
- Create concurrency utilities: Redis Lock helper.
- Create idempotency middleware/helpers.
- Implement endpoints:
  - `GET /api/products` (with lazy cleanup).
  - `GET /api/warehouses`.
  - `POST /api/reservations` (Zod validation, idempotency, Redis lock, Prisma transaction with row-level locks, automatic TTL set to 10 minutes).
  - `POST /api/reservations/[id]/confirm` (idempotency, lock, transition PENDING -> CONFIRMED, check if expired).
  - `POST /api/reservations/[id]/release` (idempotency, lock, transition PENDING -> RELEASED, decrement stock).
  - `POST /api/cron/release-expired` (clean up stale reservations).

### Phase 3: Premium UI Interface
- Add Google Font (Inter or Space Grotesk) for modern styling.
- Create glassmorphism dashboard:
  - Glowing grid cards representing products.
  - Interactive inventory status (showing Total vs Available stock in real-time).
  - Elegant modal/drawer for purchasing/reserving.
- Create Reservation & Checkout Details Page (`/reservations/[id]`):
  - Stunning countdown timer.
  - Glassmorphic card design.
  - Real-time confirmation and early cancellation.
  - Visual error states for 409 (out of stock) and 410 (expired).

### Phase 4: Verification & Stress Testing
- Create a concurrency script (`scripts/test-concurrency.ts`) that runs multiple concurrent requests using `Promise.all` to simulate race conditions on the last available stock.
- Verify idempotency using identical keys.
- Write instructions for full deployment on Vercel, Supabase/Neon, and Upstash.

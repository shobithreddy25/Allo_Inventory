# Allo Engineering Take-Home Exercise - Inventory Stock Hold System

A high-performance, concurrency-safe inventory reservation and checkout system built using **Next.js 14/15/16 (App Router)**, **Prisma ORM with PostgreSQL**, and **Upstash Redis** for distributed locking and request idempotency.

---

## ⚡ Concurrency & Architecture Design

### 1. Concurrency Control (Race-Condition Free)
To prevent double-selling stock when multiple customers check out the last unit of a SKU concurrently:
* **Redis Distributed Lock**: Before any stock evaluation takes place, the API attempts to acquire a lock for that specific SKU-warehouse pair: `lock:stock:${productId}:${warehouseId}` with a short Time-To-Live (8 seconds) to prevent deadlocks. Any concurrent requests backing up will wait (using exponential backoff and retry) or return a conflict code.
* **PostgreSQL Row Lock (`SELECT FOR UPDATE`)**: Inside an isolated database transaction, the stock level row is locked using raw `SELECT ... FOR UPDATE` query syntax. PostgreSQL serializes any transactions attempting to touch this row. Available stock is then calculated as `totalUnits - reservedUnits`. If stock is insufficient, the transaction immediately rollbacks and releases the row.

### 2. Expiry Mechanism (Double Safeguard)
Reservations are held for a **10-minute window**. If not confirmed, they expire. To clean these up dynamically and reliably:
* **Lazy Expiry Cleanup**: Whenever stocks are queried (on the Product Hub dashboard or when a new reservation request is evaluated), the system runs a fast transactional database scan. It releases all pending reservations where `expiresAt < now()` and decrements `reservedUnits` on respective stock items, ensuring real-time inventory accuracy.
* **Active Cron Job**: A dedicated endpoint `/api/cron/release-expired` is exposed to allow external triggers (e.g. Vercel Cron, QStash, or GitHub Actions) to run batch cleanups every 1-5 minutes in the background.

### 3. API Idempotency
All transactional endpoints (`POST /api/reservations`, `POST /api/reservations/:id/confirm`, and `POST /api/reservations/:id/release`) support absolute idempotency:
* When a client sends a request with an `Idempotency-Key` or `X-Idempotency-Key` header, the system checks Redis for a cached response.
* If a cache hit occurs, the exact HTTP status and JSON response body are returned instantly without running any side-effects.
* If a cache miss occurs, the transaction runs, and the resulting payload is saved in Redis under `idempotency:${key}` with a 24-hour expiration.

---

## 🛠️ Tech Stack & Visual Aesthetics
* **Frontend**: React 19 + Next.js App Router + TypeScript
* **Styling**: Tailwind CSS v4 + Futuristic Dark Theme featuring radial neon tech glows and premium glassmorphism layouts.
* **Backend**: Serverless Next.js API routes with robust error handling.
* **Database**: Hosted PostgreSQL (Supabase) + Prisma ORM.
* **Cache**: Hosted Redis (Upstash) for fast locking and idempotency.
* **Validation**: Zod schema validation.

---

## 🚀 Local Setup & Installation

### 1. Clone & Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the root directory and populate it with your database and Redis credentials (refer to `.env.example`):
```env
DATABASE_URL="postgresql://postgres.tuithnqfstmrnsbyyggi:Nanu%40250709@aws-1-ap-south-1.pooler.supabase.com:5432/postgres"
UPSTASH_REDIS_REST_URL="https://vocal-jaybird-105083.upstash.io"
UPSTASH_REDIS_REST_TOKEN="gQAAAAAAAZp7AAIgcDE2NjMzYThkZDkwY2Q0M2YyYjU5ZDE5M2FkNjVkZTA1ZQ"
```

### 3. Deploy Database Migrations
Run Prisma migrations to initialize the database schema on your Supabase instance:
```bash
npx prisma db push
```
*(Note: If you have migration tracking enabled, you can also run `npx prisma migrate dev --name init`)*

### 4. Seed the Database
Populate the database with initial products, warehouses, and starting stock levels:
```bash
node prisma/seed.js
```

### 5. Run the Local Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the premium dashboard.

---

## 🧪 Concurrency Stress Testing

We have built an automated concurrency testing script to simulate a high-traffic checkout race condition.

1. Ensure your local Next.js server is running: `npm run dev`
2. Open a separate terminal and run:
   ```bash
   node scripts/test-concurrency.js
   ```
3. The script will fetch active SKUs, select a warehouse with available stock, fire **10 concurrent HTTP requests simultaneously**, and generate an exact concurrency report validating that exactly 1 hold request succeeded while the remaining 9 were safely blocked with 409 Conflict.

---

## 📐 Trade-offs & Production Considerations
* **Prisma raw query for locks**: We used raw PostgreSQL syntax `SELECT ... FOR UPDATE` inside `prisma.$transaction`. While this locks rows perfectly at the database level, Prisma's client connection pool must be scaled sufficiently under extreme load to avoid pool exhaustion.
* **Redis Lock + DB Lock**: Using both Redis lock and DB row-lock creates a highly resilient multi-layered safety gate. In a hyper-scale deployment, a Redis lock helps block redundant requests *before* they ever hit the database, drastically reducing database load and CPU utilization.
* **Vercel Serverless Expiration**: On serverless hosting like Vercel, cron jobs are restricted to 1-minute intervals. If ultra-precise 10-minute expiry is needed, a background queue worker like Upstash QStash can be scheduled to ping `/api/reservations/:id/release` exactly 10 minutes after a hold is created.

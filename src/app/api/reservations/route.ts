import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { acquireLock, releaseLock } from '@/lib/lock';
import { getIdempotentResponse, saveIdempotentResponse } from '@/lib/idempotency';
import { releaseExpiredReservations } from '@/lib/db-utils';

export const dynamic = 'force-dynamic';

// 1. Define Request Validation Schema using Zod
const ReservationSchema = z.object({
  productId: z.string().cuid(),
  warehouseId: z.string().cuid(),
  units: z.number().int().positive('Quantity must be a positive integer'),
});

export async function POST(request: NextRequest) {
  let idempotencyKey: string | null = null;
  let productId = '';
  let warehouseId = '';
  let isLocked = false;

  try {
    // A. Read idempotency header (can be standard or customized lowercase)
    idempotencyKey =
      request.headers.get('x-idempotency-key') ||
      request.headers.get('idempotency-key');

    // B. Check Redis cache for duplicate submission if key is provided
    if (idempotencyKey) {
      const cached = await getIdempotentResponse(idempotencyKey);
      if (cached) {
        console.log(`♻️ Idempotency: Returned cached response for key ${idempotencyKey}`);
        return NextResponse.json(cached.body, { status: cached.status });
      }
    }

    // C. Parse and validate the request body
    const body = await request.json();
    const result = ReservationSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: 'Invalid request data', details: result.error.format() },
        { status: 400 }
      );
    }

    const { units } = result.data;
    productId = result.data.productId;
    warehouseId = result.data.warehouseId;

    // D. Run lazy cleanup of any expired reservations first to ensure inventory is accurate
    await releaseExpiredReservations();

    // E. Concurrency safety gateway: Try to acquire Redis lock with active retries
    let lockAcquired = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      lockAcquired = await acquireLock(productId, warehouseId, 8); // 8 seconds TTL
      if (lockAcquired) {
        lockAcquired = true;
        isLocked = true;
        break;
      }
      // Exponential backoff with small jitter to prevent thundering herd
      const delay = 100 + attempt * 50 + Math.random() * 50;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    if (!lockAcquired) {
      console.warn(`🔒 Redis Lock: Failed to lock product ${productId} at warehouse ${warehouseId} after 8 retries`);
      return NextResponse.json(
        { error: 'System busy processing stock updates. Please try again.' },
        { status: 409 }
      );
    }

    // F. Execute Database Reservation in an isolated transaction
    const responsePayload = await prisma.$transaction(
      async (tx) => {
        // Query current stock levels with a PostgreSQL row-level lock ("FOR UPDATE")
        // This blocks other database processes from modifying or reading this row for update
        const stocks: any[] = await tx.$queryRaw`
          SELECT * FROM "Stock"
          WHERE "productId" = ${productId} AND "warehouseId" = ${warehouseId}
          LIMIT 1
          FOR UPDATE
        `;

        if (!stocks || stocks.length === 0) {
          throw { status: 404, message: 'Stock entry not found for the selected SKU and Warehouse.' };
        }

        const stock = stocks[0];
        const available = stock.totalUnits - stock.reservedUnits;

        if (available < units) {
          throw {
            status: 409,
            message: `Insufficient stock! Only ${Math.max(0, available)} units available, but ${units} requested.`,
          };
        }

        // Increment reservedUnits
        await tx.stock.update({
          where: {
            id: stock.id,
          },
          data: {
            reservedUnits: {
              increment: units,
            },
          },
        });

        // Set expiresAt to 10 minutes in the future
        const expiresAt = new Date();
        expiresAt.setMinutes(expiresAt.getMinutes() + 10);

        // Create the reservation record
        const reservation = await tx.reservation.create({
          data: {
            productId,
            warehouseId,
            units,
            status: 'PENDING',
            expiresAt,
            idempotencyKey: idempotencyKey || undefined,
          },
          include: {
            product: true,
            warehouse: true,
          },
        });

        return {
          status: 201,
          body: {
            message: 'Reservation created successfully!',
            reservation: {
              id: reservation.id,
              productId: reservation.productId,
              productName: reservation.product.name,
              warehouseId: reservation.warehouseId,
              warehouseName: reservation.warehouse.name,
              units: reservation.units,
              status: reservation.status,
              expiresAt: reservation.expiresAt.toISOString(),
            },
          },
        };
      },
      {
        // 5 second timeout for transaction execution to avoid locking db connections
        timeout: 5000,
      }
    );

    // G. Release Redis distributed lock immediately
    await releaseLock(productId, warehouseId);
    isLocked = false;

    // H. Cache the successful result in Redis if an idempotency key was supplied
    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, responsePayload);
    }

    return NextResponse.json(responsePayload.body, {
      status: responsePayload.status,
    });
  } catch (err: any) {
    // Clean up: always release lock on error
    if (isLocked && productId && warehouseId) {
      await releaseLock(productId, warehouseId);
    }

    const errStatus = err.status || 500;
    const errMessage = err.message || 'Internal Server Error';

    console.error(`Reservation error (${errStatus}):`, errMessage, err);

    const errorResponse = {
      status: errStatus,
      body: { error: errMessage },
    };

    // Cache the error conflict/notFound response to enforce strict idempotency if key is present
    if (idempotencyKey && errStatus !== 500) {
      await saveIdempotentResponse(idempotencyKey, errorResponse);
    }

    return NextResponse.json(errorResponse.body, { status: errorResponse.status });
  }
}

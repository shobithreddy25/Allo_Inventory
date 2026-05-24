import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getIdempotentResponse, saveIdempotentResponse } from '@/lib/idempotency';
import { acquireLock, releaseLock } from '@/lib/lock';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params;
  let idempotencyKey: string | null = null;
  let productId = '';
  let warehouseId = '';
  let isLocked = false;

  try {
    // 1. Read idempotency header
    idempotencyKey =
      request.headers.get('x-idempotency-key') ||
      request.headers.get('idempotency-key');

    // 2. Check Redis cache for duplicate idempotency key
    if (idempotencyKey) {
      const cached = await getIdempotentResponse(idempotencyKey);
      if (cached) {
        console.log(`♻️ Idempotency: Returned cached response for release key ${idempotencyKey}`);
        return NextResponse.json(cached.body, { status: cached.status });
      }
    }

    // 3. Find the reservation in database
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: {
        product: true,
        warehouse: true,
      },
    });

    if (!reservation) {
      return NextResponse.json({ error: 'Reservation not found' }, { status: 404 });
    }

    productId = reservation.productId;
    warehouseId = reservation.warehouseId;

    // 4. Handle states where the reservation is already RELEASED
    if (reservation.status === 'RELEASED') {
      const payload = {
        status: 200,
        body: {
          message: 'Reservation has already been released.',
          reservation: {
            id: reservation.id,
            status: reservation.status,
            productName: reservation.product.name,
            units: reservation.units,
          },
        },
      };
      if (idempotencyKey) await saveIdempotentResponse(idempotencyKey, payload);
      return NextResponse.json(payload.body, { status: payload.status });
    }

    // 5. If the reservation is already CONFIRMED, it cannot be cancelled
    if (reservation.status === 'CONFIRMED') {
      return NextResponse.json(
        { error: 'Cannot cancel or release a confirmed purchase.' },
        { status: 400 }
      );
    }

    // 6. Concurrency lock to safely modify stock levels
    let lockAcquired = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      lockAcquired = await acquireLock(productId, warehouseId, 5);
      if (lockAcquired) {
        isLocked = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    if (!lockAcquired) {
      return NextResponse.json(
        { error: 'System busy processing stock. Please retry.' },
        { status: 409 }
      );
    }

    // 7. Execute transactional stock release
    const responsePayload = await prisma.$transaction(async (tx) => {
      const stock = await tx.stock.findUnique({
        where: {
          productId_warehouseId: { productId, warehouseId },
        },
      });

      if (stock) {
        // Prevent decrementing below zero
        const decAmount = Math.min(reservation.units, stock.reservedUnits);

        // Decrement reservedUnits to free up stock
        await tx.stock.update({
          where: { id: stock.id },
          data: {
            reservedUnits: {
              decrement: decAmount,
            },
          },
        });
      }

      // Update reservation status to RELEASED
      const updatedReservation = await tx.reservation.update({
        where: { id },
        data: {
          status: 'RELEASED',
        },
      });

      return {
        status: 200,
        body: {
          message: 'Reservation released and cancelled successfully.',
          reservation: {
            id: updatedReservation.id,
            productId: updatedReservation.productId,
            productName: reservation.product.name,
            units: updatedReservation.units,
            status: updatedReservation.status,
          },
        },
      };
    });

    // 8. Clean up lock
    await releaseLock(productId, warehouseId);
    isLocked = false;

    // 9. Save cached response for idempotency
    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, responsePayload);
    }

    return NextResponse.json(responsePayload.body, {
      status: responsePayload.status,
    });
  } catch (err: any) {
    if (isLocked && productId && warehouseId) {
      await releaseLock(productId, warehouseId);
    }
    console.error('Error releasing reservation:', err);
    return NextResponse.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}

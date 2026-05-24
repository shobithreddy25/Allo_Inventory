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

    // 2. Check Redis cached response for idempotency
    if (idempotencyKey) {
      const cached = await getIdempotentResponse(idempotencyKey);
      if (cached) {
        console.log(`♻️ Idempotency: Returned cached response for confirm key ${idempotencyKey}`);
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

    // 4. Handle states where the reservation is already CONFIRMED
    if (reservation.status === 'CONFIRMED') {
      const payload = {
        status: 200,
        body: {
          message: 'Reservation already confirmed.',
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

    // 5. Concurrency lock to safely modify stock levels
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

    const now = new Date();
    const isExpired = reservation.expiresAt < now || reservation.status === 'RELEASED';

    // 6. Handle EXPIRED status (410 Gone)
    if (isExpired) {
      // If it is currently still listed as PENDING, clean it up transactionally
      if (reservation.status === 'PENDING') {
        await prisma.$transaction(async (tx) => {
          // Decrement reserved units in Stock since it's now officially released
          const stock = await tx.stock.findUnique({
            where: {
              productId_warehouseId: { productId, warehouseId },
            },
          });

          if (stock) {
            const decAmount = Math.min(reservation.units, stock.reservedUnits);
            await tx.stock.update({
              where: { id: stock.id },
              data: {
                reservedUnits: { decrement: decAmount },
              },
            });
          }

          // Mark reservation status as RELEASED
          await tx.reservation.update({
            where: { id },
            data: { status: 'RELEASED' },
          });
        });
      }

      await releaseLock(productId, warehouseId);
      isLocked = false;

      const payload = {
        status: 410,
        body: { error: 'Reservation has expired and its stock has been released.' },
      };

      if (idempotencyKey) await saveIdempotentResponse(idempotencyKey, payload);
      return NextResponse.json(payload.body, { status: payload.status });
    }

    // 7. Execute Confirmation within a Transaction
    // Decrements both totalUnits (physical stock deduction) and reservedUnits (releases hold)
    const responsePayload = await prisma.$transaction(async (tx) => {
      const stock = await tx.stock.findUnique({
        where: {
          productId_warehouseId: { productId, warehouseId },
        },
      });

      if (!stock) {
        throw new Error('Stock registry not found.');
      }

      // Decrement both totalUnits and reservedUnits in Stock
      await tx.stock.update({
        where: { id: stock.id },
        data: {
          totalUnits: {
            decrement: reservation.units,
          },
          reservedUnits: {
            decrement: reservation.units,
          },
        },
      });

      // Update reservation status to CONFIRMED
      const updatedReservation = await tx.reservation.update({
        where: { id },
        data: {
          status: 'CONFIRMED',
        },
      });

      return {
        status: 200,
        body: {
          message: 'Reservation confirmed successfully! Inventory updated.',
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
    console.error('Error confirming reservation:', err);
    return NextResponse.json(
      { error: err.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}

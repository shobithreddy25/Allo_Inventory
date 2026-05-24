import prisma from './prisma';

/**
 * Scans for expired reservations with "PENDING" status that have passed their expiresAt timestamp.
 * Automatically releases the reserved stock and marks the reservation as RELEASED.
 * Performs all updates in a unified transaction for maximum safety.
 * @returns number of reservations successfully released
 */
export async function releaseExpiredReservations(): Promise<number> {
  const now = new Date();

  // Find all pending reservations that have expired
  const expiredReservations = await prisma.reservation.findMany({
    where: {
      status: 'PENDING',
      expiresAt: {
        lt: now,
      },
    },
  });

  if (expiredReservations.length === 0) {
    return 0;
  }

  let releasedCount = 0;

  // Execute stock restore and status updates in a secure Prisma transaction
  await prisma.$transaction(async (tx) => {
    for (const res of expiredReservations) {
      // Find the corresponding stock row
      const stock = await tx.stock.findUnique({
        where: {
          productId_warehouseId: {
            productId: res.productId,
            warehouseId: res.warehouseId,
          },
        },
      });

      if (stock) {
        // Prevent decrementing below zero
        const decrementValue = Math.min(res.units, stock.reservedUnits);
        
        await tx.stock.update({
          where: {
            productId_warehouseId: {
              productId: res.productId,
              warehouseId: res.warehouseId,
            },
          },
          data: {
            reservedUnits: {
              decrement: decrementValue,
            },
          },
        });
      }

      // Update reservation status to RELEASED
      await tx.reservation.update({
        where: { id: res.id },
        data: { status: 'RELEASED' },
      });

      releasedCount++;
    }
  });

  if (releasedCount > 0) {
    console.log(
      `🧹 Lazy Cleanup: Released ${releasedCount} expired reservations.`
    );
  }

  return releasedCount;
}

import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { releaseExpiredReservations } from '@/lib/db-utils';

// Forces Next.js to run this API dynamically rather than caching at build time
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // 1. Run lazy cleanup of expired pending reservations
    await releaseExpiredReservations();

    // 2. Fetch products with active stock levels
    const products = await prisma.product.findMany({
      include: {
        stocks: {
          include: {
            warehouse: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    // 3. Format available units (totalUnits - reservedUnits)
    const formattedProducts = products.map((prod) => ({
      id: prod.id,
      name: prod.name,
      description: prod.description,
      stocks: prod.stocks.map((st) => ({
        warehouseId: st.warehouseId,
        warehouseName: st.warehouse.name,
        location: st.warehouse.location,
        total: st.totalUnits,
        reserved: st.reservedUnits,
        available: Math.max(0, st.totalUnits - st.reservedUnits),
      })),
    }));

    return NextResponse.json(formattedProducts);
  } catch (err: any) {
    console.error('Error fetching products:', err);
    return NextResponse.json(
      { error: 'Internal Server Error', details: err.message },
      { status: 500 }
    );
  }
}

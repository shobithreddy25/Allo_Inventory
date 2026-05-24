import { NextResponse } from 'next/server';
import { releaseExpiredReservations } from '@/lib/db-utils';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const releasedCount = await releaseExpiredReservations();
    return NextResponse.json({
      success: true,
      message: 'Cron execution completed successfully.',
      releasedCount,
    });
  } catch (err: any) {
    console.error('Cron Expiry Release Error:', err);
    return NextResponse.json(
      { error: 'Internal Server Error', details: err.message },
      { status: 500 }
    );
  }
}

// Support GET for manual verification/triggering in browser
export async function GET() {
  return POST();
}

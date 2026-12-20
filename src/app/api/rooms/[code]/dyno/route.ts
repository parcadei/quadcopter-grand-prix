import { NextResponse } from 'next/server';
import { RoomStoreError, executePlayerDynoPoke } from '@/lib/room/store';
import type { DynoTestId } from '@/sim/types';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = (await request.json()) as { playerId?: string; testId?: DynoTestId };
    if (!body || typeof body.playerId !== 'string' || !body.testId) {
      return NextResponse.json(
        { error: 'playerId and testId are required' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const result = await executePlayerDynoPoke(code, body.playerId, body.testId);
    return NextResponse.json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 400;
    const message = err instanceof Error ? err.message : 'Failed to run dyno poke';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

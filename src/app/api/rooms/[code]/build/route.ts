import { NextResponse } from 'next/server';
import { RoomStoreError, updatePlayerBuild } from '@/lib/room/store';
import type { QuadBuild } from '@/sim/types';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = (await request.json()) as {
      playerId?: string;
      build?: Partial<QuadBuild>;
      armed?: boolean;
    };
    if (!body || typeof body.playerId !== 'string' || !body.build) {
      return NextResponse.json(
        { error: 'playerId and build are required' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const result = await updatePlayerBuild(code, body.playerId, body.build, body.armed);
    const status = result.armedRejectedReason ? 409 : 200;
    return NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 400;
    const message = err instanceof Error ? err.message : 'Failed to update build';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

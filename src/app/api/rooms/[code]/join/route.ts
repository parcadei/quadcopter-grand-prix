import { NextResponse } from 'next/server';
import { RoomStoreError, joinRoom } from '@/lib/room/store';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = (await request.json()) as { username?: string; color?: string };
    if (!body || typeof body.username !== 'string') {
      return NextResponse.json(
        { error: 'username is required' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const result = await joinRoom(code, body.username, body.color);
    return NextResponse.json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 400;
    const message = err instanceof Error ? err.message : 'Failed to join room';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

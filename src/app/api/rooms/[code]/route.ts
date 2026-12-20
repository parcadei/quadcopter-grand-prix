import { NextResponse } from 'next/server';
import { RoomStoreError, getRoom } from '@/lib/room/store';

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const room = await getRoom(code);
    if (!room) {
      return NextResponse.json(
        { error: `Room ${code.toUpperCase()} not found` },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json({ room }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 500;
    const message = err instanceof Error ? err.message : 'Failed to load room';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

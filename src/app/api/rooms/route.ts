import { NextResponse } from 'next/server';
import { RoomStoreError, createRoom } from '@/lib/room/store';

export async function POST(request: Request): Promise<NextResponse> {
  try {
    let body: { seedBots?: boolean; preferredCode?: string } = {};
    try {
      body = (await request.json()) as { seedBots?: boolean; preferredCode?: string };
    } catch {
      // Empty body is valid
    }
    const room = await createRoom({
      seedBots: Boolean(body.seedBots),
      preferredCode: typeof body.preferredCode === 'string' ? body.preferredCode : undefined
    });
    return NextResponse.json({ room }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 500;
    const message = err instanceof Error ? err.message : 'Failed to create room';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

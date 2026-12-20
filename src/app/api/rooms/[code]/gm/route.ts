import { NextResponse } from 'next/server';
import { RoomStoreError, applyGmAction, type GmAction } from '@/lib/room/store';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const action = (await request.json()) as GmAction;
    if (!action || typeof action.type !== 'string') {
      return NextResponse.json(
        { error: 'Valid GM action is required' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const room = await applyGmAction(code, action);
    return NextResponse.json({ room }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 400;
    const message = err instanceof Error ? err.message : 'GM action failed';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

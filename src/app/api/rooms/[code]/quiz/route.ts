import { NextResponse } from 'next/server';
import { RoomStoreError, submitQuizAnswer } from '@/lib/room/store';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  try {
    const { code } = await context.params;
    const body = (await request.json()) as {
      playerId?: string;
      lessonIndex?: number;
      optionId?: string;
    };
    if (
      !body ||
      typeof body.playerId !== 'string' ||
      typeof body.lessonIndex !== 'number' ||
      typeof body.optionId !== 'string'
    ) {
      return NextResponse.json(
        { error: 'playerId, lessonIndex, and optionId are required' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const result = await submitQuizAnswer(code, body.playerId, body.lessonIndex, body.optionId);
    return NextResponse.json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const status = err instanceof RoomStoreError ? err.status : 400;
    const message = err instanceof Error ? err.message : 'Failed to submit quiz answer';
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS } from '../src/curriculum/lessons';
import { POST as createRoomPost } from '../src/app/api/rooms/route';
import { GET as getRoomGet } from '../src/app/api/rooms/[code]/route';
import {
  RoomStoreError,
  applyGmAction,
  clearLocalRoomsForTest,
  createRoom,
  executePlayerDynoPoke,
  getRoom,
  joinRoom,
  submitQuizAnswer,
  updatePlayerBuild
} from '../src/lib/room/store';

describe('Multiplayer Room Store & API Routes', () => {
  beforeEach(() => {
    clearLocalRoomsForTest();
  });

  it('keeps simultaneous Upstash joins and votes disjoint across GM actions', async () => {
    const url = 'https://redis.test';
    const code = 'HASH';
    const hash = new Map<string, string>();
    const writes: string[] = [];
    let flat = true;
    function command([op, key, field, value]: string[]) {
      expect(key).toBe('qgp:room:' + code);
      switch (op) {
        case 'HGETALL':
          return { result: flat ? [...hash].flat() : Object.fromEntries(hash) };
        case 'HSET':
          writes.push(field);
          hash.set(field, value);
          return { result: 1 };
        case 'DEL':
          hash.clear();
          return { result: 1 };
        case 'EXPIRE':
          expect(Number(field)).toBe(86400);
          return { result: 1 };
        default:
          throw new Error('Unexpected command: ' + op);
      }
    }

    const originalFetch = globalThis.fetch;
    try {
      vi.stubEnv('UPSTASH_REDIS_REST_URL', url + '/');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token');
      globalThis.fetch = async (input, init) => {
        expect(init?.method).toBe('POST');
        const headers = new Headers(init?.headers);
        expect(headers.get('Authorization')).toBe('Bearer test-token');
        expect(headers.get('Content-Type')).toBe('application/json');
        const body = JSON.parse(String(init?.body));
        if (input === url) {
          expect(body[0]).toBe('HGETALL');
          return Response.json(command(body));
        }
        expect(input).toBe(url + '/pipeline');
        expect(body.at(-1)[0]).toBe('EXPIRE');
        return Response.json(body.map(command));
      };

      expect(await getRoom(code)).toBeNull();
      await createRoom({ preferredCode: code });
      expect(JSON.parse(hash.get('__meta')!)).not.toHaveProperty('players');
      writes.length = 0;
      const [{ player: a }, { player: b }] = await Promise.all([
        joinRoom(code, 'Team Pilot 01'), joinRoom(code, 'Team Pilot 02')
      ]);
      expect(a.id).not.toBe(b.id);
      const fields = ['p:' + a.id, 'p:' + b.id].sort();
      expect(writes.sort()).toEqual(fields);
      expect((await getRoom(code))?.players).toEqual({ [a.id]: a, [b.id]: b });

      flat = false;
      writes.length = 0;
      await applyGmAction(code, { type: 'setPhase', phase: 'RECAP_QUIZ' });
      expect((await getRoom(code))?.phase).toBe('RECAP_QUIZ');
      await applyGmAction(code, { type: 'setLessonRung', rung: 2 });
      expect((await getRoom(code))?.lessonRung).toBe(2);
      expect(writes).toEqual(['__meta', '__meta']);

      writes.length = 0;
      const [first, second] = LESSONS[0].options;
      await Promise.all([
        submitQuizAnswer(code, a.id, 0, first.id),
        submitQuizAnswer(code, b.id, 0, second.id)
      ]);
      expect(writes.sort()).toEqual(fields);
      await applyGmAction(code, { type: 'startRace', seed: 123 });
      expect(await getRoom(code)).toMatchObject({
        phase: 'RACE_HEAT', raceSeed: 123,
        players: {
          [a.id]: { quizAnswers: { 0: first.id } },
          [b.id]: { quizAnswers: { 0: second.id } }
        }
      });
      writes.length = 0;
      await Promise.all([
        updatePlayerBuild(code, a.id, { thruster: 'direct' }),
        executePlayerDynoPoke(code, b.id, 'step')
      ]);
      expect(writes.sort()).toEqual(fields);
      expect((await getRoom(code))?.players).toMatchObject({
        [a.id]: { build: { thruster: 'direct' } },
        [b.id]: { dynoPokesLeft: 2 }
      });
      await applyGmAction(code, { type: 'resetRoom' });
      expect(await getRoom(code)).toMatchObject({ phase: 'LOBBY', lessonRung: 0 });
      expect((await getRoom(code))?.players).toEqual({});
    } finally {
      globalThis.fetch = originalFetch;
      vi.unstubAllEnvs();
    }
  });

  it('syncs book and visual steps and resets them on rung, lesson and room changes', async () => {
    const { code } = await createRoom();
    const step = (rung: 0 | 1 | 2, lessonSubBeat?: number) =>
      applyGmAction(code, { type: 'setLessonRung', rung, lessonSubBeat });
    for (const lessonIndex of [0, 4, 3]) {
      const room = await applyGmAction(code, { type: 'setLesson', lessonIndex });
      expect(room).toMatchObject({ lessonRung: 0, lessonSubBeat: 0 });
      await step(0, 1);
      expect((await getRoom(code))?.lessonSubBeat).toBe(1);
      expect((await step(1)).lessonSubBeat).toBe(0);
      expect((await step(1, 1)).lessonSubBeat).toBe(lessonIndex === 3 ? 0 : 1);
      expect((await step(2, 1)).lessonSubBeat).toBe(0);
      await step(0, 1);
    }
    expect((await applyGmAction(code, { type: 'resetRoom' })).lessonSubBeat).toBe(0);
  });

  it('creates rooms with 4-char codes and supports idempotent player rejoin', async () => {
    const room = await createRoom();
    expect(room.code).toMatch(/^[A-Z0-9]{4}$/);
    const joined1 = await joinRoom(room.code, 'Maxwell', '#34d399');
    const joined2 = await joinRoom(room.code, 'maxwell');
    expect(joined2.player.id).toBe(joined1.player.id);
    expect(Object.keys(joined2.room.players)).toHaveLength(1);
  });

  it('awards +1 sponsorBudget per correct recap lesson answer and rejects invalid answers', async () => {
    const room = await createRoom({ preferredCode: 'QZ01' });
    const { player } = await joinRoom(room.code, 'Ada');
    const correctOpt = LESSONS[0].options.find((o) => o.correct)!.id;
    const wrongOpt = LESSONS[0].options.find((o) => !o.correct)!.id;

    const wrong = await submitQuizAnswer(room.code, player.id, 0, wrongOpt);
    expect(wrong.correct).toBe(false);
    expect(wrong.player.sponsorBudget).toBe(10);

    const right = await submitQuizAnswer(room.code, player.id, 0, correctOpt);
    expect(right.correct).toBe(true);
    expect(right.player.sponsorBudget).toBe(11);
    for (const lesson of LESSONS.slice(1)) {
      const answer = lesson.options.find(option => option.correct)!.id;
      const result = await submitQuizAnswer(room.code, player.id, lesson.id, answer);
      expect(result.player.sponsorBudget).toBe(11 + lesson.id);
    }

    await applyGmAction(room.code, { type: 'setPhase', phase: 'RECAP_QUIZ' });
    const { player: voter } = await joinRoom(room.code, 'Grace');
    const vote = () => submitQuizAnswer(room.code, voter.id, 0, wrongOpt);
    await expect(vote()).rejects.toThrow('Poll closed');
    await applyGmAction(room.code, { type: 'setLessonRung', rung: 2 });
    await expect(vote()).resolves.toMatchObject({ correct: false });
    await expect(vote()).rejects.toThrow('Vote already locked');
    await applyGmAction(room.code, { type: 'toggleReveal', revealed: true });
    await expect(vote()).rejects.toThrow('Poll closed');
  });

  it('blocks arming on Algebraic Loop (Zero-Lag ESC) and over-budget builds', async () => {
    const room = await createRoom({ preferredCode: 'BG01' });
    const { player } = await joinRoom(room.code, 'Euler');

    const alg = await updatePlayerBuild(room.code, player.id, { thruster: 'direct' }, true);
    expect(alg.player.armed).toBe(false);
    expect(alg.armedRejectedReason).toContain('ALGEBRAIC LOOP');

    const expensive = await updatePlayerBuild(
      room.code,
      player.id,
      { chassis: 'vector', brain: 'twodof', sensor: 'ff', thruster: 'turbo', logic: 'turbo', tick: 'fine' },
      true
    );
    expect(expensive.player.armed).toBe(false);
    expect(expensive.armedRejectedReason).toContain('BUDGET');

    const ok = await updatePlayerBuild(
      room.code,
      player.id,
      { chassis: 'rigid', brain: 'pi', sensor: 'gyro', thruster: 'compact', logic: 'safety', tick: 'greedy' },
      true
    );
    expect(ok.player.armed).toBe(true);
    expect(ok.armedRejectedReason).toBeUndefined();
  });

  it('caps dyno pokes at 3 and throws 409 on 4th poke', async () => {
    const room = await createRoom({ preferredCode: 'DY01' });
    const { player } = await joinRoom(room.code, 'DynoTester');

    await executePlayerDynoPoke(room.code, player.id, 'step');
    await executePlayerDynoPoke(room.code, player.id, 'gust');
    const third = await executePlayerDynoPoke(room.code, player.id, 'shake');
    expect(third.player.dynoPokesLeft).toBe(0);
    expect(third.player.dynoPins).toHaveLength(3);

    await expect(executePlayerDynoPoke(room.code, player.id, 'step')).rejects.toMatchObject({
      status: 409
    } satisfies Partial<RoomStoreError>);
  });

  it('handles GM lifecycle: addBots, startRace, and Heat 2 Pit Stop weather flip', async () => {
    const room = await createRoom({ preferredCode: 'GM01' });
    const { player } = await joinRoom(room.code, 'Driver');
    await executePlayerDynoPoke(room.code, player.id, 'step');
    await executePlayerDynoPoke(room.code, player.id, 'gust');

    const withBots = await applyGmAction(room.code, { type: 'addBots' });
    expect(Object.keys(withBots.players)).toHaveLength(5);

    const raced = await applyGmAction(room.code, { type: 'startRace', seed: 424242 });
    expect(raced.phase).toBe('RACE_HEAT');
    expect(raced.raceSeed).toBe(424242);

    const pit = await applyGmAction(room.code, { type: 'startPitStop', weather: 'GALE_WIND' });
    expect(pit.heat).toBe(2);
    expect(pit.weather).toBe('GALE_WIND');
    expect(pit.phase).toBe('GARAGE_DYNO');
    expect(pit.players[player.id].dynoPokesLeft).toBe(3);
  });

  it('route handlers POST /api/rooms and GET /api/rooms/[code] work end-to-end', async () => {
    const postRes = await createRoomPost(
      new Request('http://localhost/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedBots: true, preferredCode: 'RT01' })
      })
    );
    expect(postRes.status).toBe(201);
    const postBody = (await postRes.json()) as { room: { code: string; players: Record<string, unknown> } };
    expect(postBody.room.code).toBe('RT01');
    expect(Object.keys(postBody.room.players)).toHaveLength(4);

    const getRes = await getRoomGet(new Request('http://localhost/api/rooms/RT01'), {
      params: Promise.resolve({ code: 'RT01' })
    });
    expect(getRes.status).toBe(200);
    const fetched = await getRoom('RT01');
    expect(fetched?.code).toBe('RT01');
  });
});

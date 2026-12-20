/**
 * Pluggable Multiplayer Room Store (Upstash/Vercel KV REST in prod + local temporary file fallback in dev/CI).
 * Strictly typed against src/sim/types.ts with deterministic validation and idempotent rejoin.
 */

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LESSONS, gradeLessonAnswer } from '@/curriculum/lessons';
import {
  ARCHETYPE_PRESETS,
  BASE_DYNO_POKES,
  BASE_SPONSOR_BUDGET,
  DEFAULT_BUILD,
  TEAM_COLORS,
  evaluateBuildConstraints,
  sanitizeBuild
} from '@/sim/catalog';
import { runDynoPoke } from '@/sim/dyno';
import type {
  DynoPin,
  DynoTestId,
  PlayerRecord,
  QuadBuild,
  RoomPhase,
  RoomState,
  WeatherMode
} from '@/sim/types';

export class RoomStoreError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'RoomStoreError';
    this.status = status;
  }
}

export type GmAction =
  | { type: 'setPhase'; phase: RoomPhase }
  | { type: 'setLesson'; lessonIndex: number }
  | { type: 'setLessonRung'; rung: 0 | 1 | 2 | 3; lessonSubBeat?: number }
  | { type: 'toggleAltView'; altView?: boolean }
  | { type: 'toggleReveal'; revealed?: boolean }
  | { type: 'toggleFastTrack'; fastTrack?: boolean }
  | { type: 'setWeather'; weather: WeatherMode }
  | { type: 'startRace'; seed?: number }
  | { type: 'startPitStop'; weather?: WeatherMode }
  | { type: 'setReplay'; pair?: [string, string] | null; normalized?: boolean }
  | { type: 'addBots' }
  | { type: 'resetRoom' };

declare global {
  // eslint-disable-next-line no-var
  var __qgpRooms: Map<string, RoomState> | undefined;
}

const ROOM_TTL_SECONDS = 86400;
const LOCAL_FILE = join(tmpdir(), 'qgp-rooms.json');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) return { url: url.replace(/\/+$/, ''), token };
  return null;
}

function getLocalMap(): Map<string, RoomState> {
  if (!globalThis.__qgpRooms) {
    globalThis.__qgpRooms = new Map<string, RoomState>();
  }
  return globalThis.__qgpRooms;
}

async function loadLocalMap(): Promise<Map<string, RoomState>> {
  const map = getLocalMap();
  if (map.size > 0) return map;
  try {
    const fs = await import('node:fs/promises');
    const raw = await fs.readFile(LOCAL_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, RoomState>;
    for (const [k, v] of Object.entries(parsed)) {
      map.set(k, v);
    }
  } catch {
    // Missing or unreadable snapshot is normal on cold boot.
  }
  return map;
}

async function persistLocalMap(map: Map<string, RoomState>): Promise<void> {
  try {
    const fs = await import('node:fs/promises');
    const obj: Record<string, RoomState> = {};
    map.forEach((v, k) => {
      obj[k] = v;
    });
    await fs.writeFile(LOCAL_FILE, JSON.stringify(obj), 'utf8');
  } catch {
    // Best-effort on read-only serverless filesystems.
  }
}

type Command = (string | number)[];
type RedisConfig = NonNullable<ReturnType<typeof getUpstashConfig>>;

async function redis(cfg: RedisConfig, body: Command | Command[]) {
  const pipeline = Array.isArray(body[0]);
  try {
    const res = await fetch(pipeline ? cfg.url + '/pipeline' : cfg.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store'
    });
    if (!res.ok) throw new RoomStoreError(`KV request failed (${res.status})`, 502);
    const data = await res.json();
    const replies = pipeline ? data : [data];
    if (!Array.isArray(replies) || replies.length !== (pipeline ? body.length : 1) ||
        replies.some(reply => reply.error || !('result' in reply))) {
      throw new RoomStoreError('KV command failed', 502);
    }
    return replies[0].result;
  } catch (err) {
    if (err instanceof RoomStoreError) throw err;
    throw new RoomStoreError('KV request failed', 502);
  }
}

async function storeGet(rawCode: string): Promise<RoomState | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const cfg = getUpstashConfig();
  if (!cfg) return (await loadLocalMap()).get(code) ?? null;

  const result: string[] | Record<string, string> | null = await redis(cfg, ['HGETALL', `qgp:room:${code}`]);
  const fields = new Map<string, string>();
  if (Array.isArray(result)) {
    for (let i = 0; i < result.length; i += 2) fields.set(result[i], result[i + 1]);
  } else {
    for (const [field, value] of Object.entries(result ?? {})) fields.set(field, value);
  }
  const meta = fields.get('__meta');
  if (!meta) return null;
  try {
    const players: RoomState['players'] = {};
    for (const [field, value] of fields) {
      if (field.startsWith('p:')) players[field.slice(2)] = JSON.parse(value);
    }
    return { ...JSON.parse(meta), players };
  } catch {
    throw new RoomStoreError('Invalid KV room data', 502);
  }
}

async function storeLocal(room: RoomState) {
  const map = await loadLocalMap();
  map.set(room.code, room);
  await persistLocalMap(map);
}

function playerCommand(key: string, player: PlayerRecord): Command {
  return ['HSET', key, 'p:' + player.id, JSON.stringify(player)];
}

async function storeSetPlayer(room: RoomState, player: PlayerRecord) {
  room.updatedAt = Date.now();
  const cfg = getUpstashConfig();
  if (!cfg) return storeLocal(room);
  const key = `qgp:room:${room.code}`;
  await redis(cfg, [playerCommand(key, player), ['EXPIRE', key, ROOM_TTL_SECONDS]]);
}

async function storeSetMeta(room: RoomState, scope: 'meta' | 'all' | 'reset' = 'meta') {
  const cfg = getUpstashConfig();
  if (!cfg) return storeLocal(room);
  const key = `qgp:room:${room.code}`;
  const { players, ...meta } = room;
  const commands: Command[] = [];
  if (scope === 'reset') commands.push(['DEL', key]);
  commands.push(['HSET', key, '__meta', JSON.stringify(meta)]);
  if (scope !== 'meta') {
    for (const player of Object.values(players)) commands.push(playerCommand(key, player));
  }
  commands.push(['EXPIRE', key, ROOM_TTL_SECONDS]);
  await redis(cfg, commands);
}

function storeReplaceRoom(room: RoomState, clear = false) {
  return storeSetMeta(room, clear ? 'reset' : 'all');
}

function makeFreshRoom(code: string): RoomState {
  const now = Date.now();
  return {
    code,
    createdAt: now,
    updatedAt: now,
    phase: 'LOBBY',
    heat: 1,
    weather: 'CALM',
    lessonIndex: 0,
    lessonRung: 0,
    lessonSubBeat: 0,
    lessonAltView: false,
    lessonFastTrack: false,
    lessonRevealed: false,
    raceSeed: 202601,
    raceStartedAt: null,
    replayPair: null,
    replayNormalized: false,
    players: {}
  };
}

function seedArchetypeBots(room: RoomState): void {
  const botMeta = [
    { id: 'bot-minimalist', username: 'AI·FermiMin', color: '#34d399', preset: 'minimalist' },
    { id: 'bot-bruiser', username: 'AI·Heavy7', color: '#38bdf8', preset: 'bruiser' },
    { id: 'bot-surgeon', username: 'AI·2DOFPro', color: '#f5c26b', preset: 'surgeon' },
    { id: 'bot-cannon', username: 'AI·GlassCan', color: '#fb7185', preset: 'glass_cannon' }
  ];
  const now = Date.now();
  for (const bm of botMeta) {
    if (room.players[bm.id]) continue;
    const found = ARCHETYPE_PRESETS.find((p) => p.id === bm.preset);
    const build = sanitizeBuild(found ? found.build : DEFAULT_BUILD);
    room.players[bm.id] = {
      id: bm.id,
      username: bm.username,
      color: bm.color,
      joinedAt: now,
      quizAnswers: {},
      sponsorBudget: 16,
      dynoPokesLeft: BASE_DYNO_POKES,
      dynoPins: [],
      build,
      armed: true
    };
  }
}

export async function createRoom(options?: {
  seedBots?: boolean;
  preferredCode?: string;
}): Promise<RoomState> {
  let code = options?.preferredCode ? normalizeCode(options.preferredCode) : '';
  if (code.length < 4) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = generateRoomCode();
      const exists = await storeGet(candidate);
      if (!exists) {
        code = candidate;
        break;
      }
    }
    if (!code) code = generateRoomCode();
  }
  const room = makeFreshRoom(code);
  if (options?.seedBots) {
    seedArchetypeBots(room);
  }
  await storeReplaceRoom(room, Boolean(options?.preferredCode));
  return room;
}

export async function getRoom(code: string): Promise<RoomState | null> {
  return storeGet(code);
}

export async function joinRoom(
  code: string,
  rawUsername: string,
  rawColor?: string
): Promise<{ room: RoomState; player: PlayerRecord }> {
  const room = await storeGet(code);
  if (!room) throw new RoomStoreError(`Room ${normalizeCode(code) || '?'} not found`, 404);

  const username = rawUsername.trim().replace(/\s+/g, ' ').slice(0, 20);
  if (!username) throw new RoomStoreError('Callsign is required (1–20 chars)', 400);

  const lower = username.toLowerCase();
  const existing = Object.values(room.players).find((p) => p.username.toLowerCase() === lower);
  if (existing) {
    if (rawColor && (TEAM_COLORS as readonly string[]).includes(rawColor)) {
      existing.color = rawColor;
      await storeSetPlayer(room, existing);
    }
    return { room, player: existing };
  }

  const idx = Object.keys(room.players).length;
  const color =
    rawColor && (TEAM_COLORS as readonly string[]).includes(rawColor)
      ? rawColor
      : TEAM_COLORS[idx % TEAM_COLORS.length];
  // Concurrent joins can see the same roster size and share a callsign prefix.
  const playerId = getUpstashConfig()
    ? 'p_' + Buffer.from(lower, 'utf16le').toString('base64url')
    : `p_${lower.replace(/[^a-z0-9]/g, '').slice(0, 10) || 'eng'}_${idx + 1}`;
  const player: PlayerRecord = {
    id: playerId,
    username,
    color,
    joinedAt: Date.now(),
    quizAnswers: {},
    sponsorBudget: BASE_SPONSOR_BUDGET,
    dynoPokesLeft: BASE_DYNO_POKES,
    dynoPins: [],
    build: { ...DEFAULT_BUILD },
    armed: false
  };
  room.players[player.id] = player;
  await storeSetPlayer(room, player);
  return { room, player };
}

export async function submitQuizAnswer(
  code: string,
  playerId: string,
  lessonIndex: number,
  optionId: string
): Promise<{ room: RoomState; player: PlayerRecord; correct: boolean; feedback: string }> {
  const room = await storeGet(code);
  if (!room) throw new RoomStoreError('Room not found', 404);
  const player = room.players[playerId];
  if (!player) throw new RoomStoreError('Player not found', 404);

  const graded = gradeLessonAnswer(lessonIndex, optionId);
  if (!graded.valid) throw new RoomStoreError('Invalid lesson index or option ID', 400);

  if (room.phase === 'RECAP_QUIZ') {
    if (room.lessonIndex !== lessonIndex || room.lessonRung !== 2 || room.lessonRevealed)
      throw new RoomStoreError('Poll closed', 409);
    if (player.quizAnswers[lessonIndex]) throw new RoomStoreError('Vote already locked', 409);
  }
  const prevAns = player.quizAnswers[lessonIndex];
  const prevCorrect = prevAns ? gradeLessonAnswer(lessonIndex, prevAns).correct : false;
  if (!prevCorrect) {
    player.quizAnswers[lessonIndex] = optionId.toUpperCase();
  }

  let correctCount = 0;
  for (const [idxStr, ans] of Object.entries(player.quizAnswers)) {
    const res = gradeLessonAnswer(Number(idxStr), ans);
    if (res.valid && res.correct) correctCount += 1;
  }
  player.sponsorBudget = Math.max(player.sponsorBudget, BASE_SPONSOR_BUDGET + correctCount);
  if (player.armed && !evaluateBuildConstraints(player.build, player.sponsorBudget).canArm) {
    player.armed = false;
  }
  await storeSetPlayer(room, player);

  return { room, player, correct: graded.correct, feedback: graded.feedback };
}

export async function updatePlayerBuild(
  code: string,
  playerId: string,
  partialBuild: Partial<QuadBuild>,
  armed?: boolean
): Promise<{ room: RoomState; player: PlayerRecord; armedRejectedReason?: string }> {
  const room = await storeGet(code);
  if (!room) throw new RoomStoreError('Room not found', 404);
  const player = room.players[playerId];
  if (!player) throw new RoomStoreError('Player not found', 404);

  const nextBuild = sanitizeBuild({ ...player.build, ...partialBuild });
  const constraints = evaluateBuildConstraints(nextBuild, player.sponsorBudget);
  player.build = nextBuild;

  let armedRejectedReason: string | undefined;
  if (armed === true) {
    if (constraints.canArm) {
      player.armed = true;
    } else {
      player.armed = false;
      armedRejectedReason = constraints.statusText;
    }
  } else if (armed === false) {
    player.armed = false;
  } else if (player.armed && !constraints.canArm) {
    player.armed = false;
    armedRejectedReason = constraints.statusText;
  }

  await storeSetPlayer(room, player);
  return { room, player, armedRejectedReason };
}

export async function executePlayerDynoPoke(
  code: string,
  playerId: string,
  testId: DynoTestId
): Promise<{ room: RoomState; player: PlayerRecord; pin: DynoPin }> {
  if (testId !== 'step' && testId !== 'gust' && testId !== 'shake') {
    throw new RoomStoreError('Invalid dyno test ID', 400);
  }
  const room = await storeGet(code);
  if (!room) throw new RoomStoreError('Room not found', 404);
  const player = room.players[playerId];
  if (!player) throw new RoomStoreError('Player not found', 404);
  if (player.dynoPokesLeft <= 0) {
    throw new RoomStoreError('No dyno pokes remaining (0 / 3)', 409);
  }

  const seed = room.raceSeed + player.dynoPins.length * 97 + player.id.length * 13;
  const pin = runDynoPoke(player.build, player.sponsorBudget, testId, seed);
  player.dynoPokesLeft -= 1;
  player.dynoPins = [...player.dynoPins, pin];
  await storeSetPlayer(room, player);
  return { room, player, pin };
}

export async function applyGmAction(code: string, action: GmAction): Promise<RoomState> {
  const room = await storeGet(code);
  if (!room) throw new RoomStoreError('Room not found', 404);

  switch (action.type) {
    case 'setPhase':
      room.phase = action.phase;
      break;
    case 'setLesson':
      room.lessonIndex = Math.max(0, Math.min(LESSONS.length - 1, Math.round(action.lessonIndex)));
      room.lessonRung = 0;
      room.lessonSubBeat = 0;
      room.lessonAltView = false;
      room.lessonRevealed = false;
      break;
    case 'setLessonRung':
      if (![0, 1, 2, 3].includes(action.rung)) throw new RoomStoreError('Invalid lesson rung', 400);
      room.lessonRung = action.rung;
      room.lessonSubBeat = action.lessonSubBeat === 1 &&
        (action.rung === 0 || (action.rung === 1 && LESSONS[room.lessonIndex].gmScript.visBeats.length === 2))
        ? 1 : 0;
      break;
    case 'toggleAltView':
      room.lessonAltView = action.altView ?? !room.lessonAltView;
      break;
    case 'toggleReveal':
      room.lessonRevealed = action.revealed ?? !room.lessonRevealed;
      break;
    case 'toggleFastTrack':
      room.lessonFastTrack = action.fastTrack ?? !room.lessonFastTrack;
      break;
    case 'setWeather':
      room.weather = action.weather;
      break;
    case 'startRace':
      room.phase = 'RACE_HEAT';
      room.raceSeed = typeof action.seed === 'number' && Number.isFinite(action.seed)
        ? Math.abs(Math.round(action.seed)) || 202601
        : Math.floor(100000 + Math.random() * 899999);
      room.raceStartedAt = Date.now();
      break;
    case 'startPitStop':
      room.heat = 2;
      room.weather = action.weather ?? 'GALE_WIND';
      room.phase = 'GARAGE_DYNO';
      for (const p of Object.values(room.players)) {
        p.dynoPokesLeft = Math.min(BASE_DYNO_POKES, p.dynoPokesLeft + 2);
        p.dynoPins = [];
        if (!p.id.startsWith('bot-')) {
          p.armed = false;
        }
      }
      break;
    case 'setReplay':
      if (action.pair !== undefined) room.replayPair = action.pair;
      if (action.normalized !== undefined) room.replayNormalized = action.normalized;
      break;
    case 'addBots':
      seedArchetypeBots(room);
      break;
    case 'resetRoom': {
      const fresh = makeFreshRoom(room.code);
      Object.assign(room, fresh);
      break;
    }
  }

  room.updatedAt = Date.now();
  if (action.type === 'resetRoom' || action.type === 'startPitStop' || action.type === 'addBots') {
    await storeReplaceRoom(room, action.type === 'resetRoom');
  } else {
    await storeSetMeta(room);
  }
  return room;
}

export function clearLocalRoomsForTest(): void {
  getLocalMap().clear();
}

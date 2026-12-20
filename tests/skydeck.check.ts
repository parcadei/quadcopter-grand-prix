// npx vite-node tests/skydeck.check.ts — exercise the real camera and upload path without a GPU.
import assert from 'node:assert/strict';
import { QuadSceneDirector } from '../src/engine/scene_director';
import { Finish, type Camera, type Geometry } from '../src/engine/webgl_core';
import { beacon } from '../src/engine/skydeck_world';

let drawing = false,
  views = 0;
const rectangles: number[][] = [];
const noop = () => undefined;
const gl = new Proxy<Record<string, unknown>>(
  {
    viewport(...rect: number[]) { rectangles.push(rect); },
    scissor(...rect: number[]) { assert.deepEqual(rect, rectangles.at(-1)); },
    isContextLost: () => false,
    createProgram: () => ({}),
    getProgramParameter: () => 1,
    getShaderParameter: () => true,
    getActiveUniform: () => ({ name: 'vp' }),
    getUniformLocation: () => {
      assert(!drawing, 'draw-time uniform lookup');
      return 'vp';
    },
    checkFramebufferStatus: () => 1,
    FRAMEBUFFER_COMPLETE: 1,
    uniformMatrix4fv(_: unknown, transpose: boolean, m: Float32Array) {

      assert(!transpose && m.every(Number.isFinite));
      if (m[15] === 1 && m[3] === 0 && m[7] === 0 && m[11] === 0) {
        assert(Number.isInteger(m[12] * 1024) && Number.isInteger(m[13] * 1024), 'shadow swim');
        return;
      }
      views++;
      function visible(x: number, y: number, z: number) {
        const project = (i: number) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12];
        assert(Math.max(Math.abs(project(0)), Math.abs(project(1))) < project(3), 'clipped wind equipment');
      }
      for (const x of [beacon[0] - 1.3, beacon[0] + 0.88])
        for (const y of [0, beacon[1] + 0.28])
          for (const z of [beacon[2] - 0.85, beacon[2] + 0.85]) visible(x, y, z);
      for (let i = 0; i < 64; i++)
        for (const z of [-7.3, -5.25])
          visible(121 + 3.16 * Math.cos(i * 0.1), 5.6 + 3.16 * Math.sin(i * 0.1), z);
    },
  },
  { get: (target, key: string) => target[key] ?? noop },
);
const director = new QuadSceneDirector({
  getContext: () => gl,
  addEventListener: noop,
  removeEventListener: noop,
} as unknown as HTMLCanvasElement);
drawing = true;
director.setState({ mode: 'lesson', lessonIndex: 2 });
director.resize(320, 401);
director.renderOnce(0);
assert.deepEqual(rectangles, [
  [0, 0, 2048, 2048], [0, 0, 320, 201], [0, 0, 80, 51], [0, 200, 320, 201],
  [0, 0, 2048, 2048], [0, 0, 320, 200], [0, 0, 80, 50], [0, 0, 320, 200],
]);
for (const lessonAltView of [false, true]) {
  director.setState({ mode: 'lesson', lessonIndex: 2, lessonAltView });
  for (const width of [320, 777, 1104, 1600]) {
    director.resize(width, 400);
    assert(director.renderOnce(5750).drawCalls > 0);
  }
}
assert.equal(views, 18);
for (const [width, height, stacked] of [
  [320, 640, true],
  [390, 844, true],
  [1280, 720, false],
  [1440, 900, false],
  [1920, 1080, false],
  [401, 400, false],
  [400, 420, false],
] as const) {
  rectangles.length = 0;
  director.resize(width, height);
  director.renderOnce(5750);
  const panes = rectangles.filter((_, index) => index % 4 === 3);
  assert.deepEqual(panes, stacked
    ? [[0, height / 2, width, height / 2], [0, 0, width, height / 2]]
    : [[0, 0, Math.floor(width / 2), height], [Math.floor(width / 2), 0, Math.ceil(width / 2), height]]);
}
// Check intermediate dolly positions too: endpoints alone can miss fan clipping.
director.resize(1104, 400);
let now = 5750;
for (const lessonRung of [1, 2, 3] as const) {
  for (const lessonAltView of [false, true]) {
    director.setState({ mode: 'lesson', lessonIndex: 2, lessonRung, lessonAltView, lessonRevealed: true });
    for (let i = 0; i < 24; i++) director.renderOnce(now += 50);
  }
}
director.destroy();

// Inspect the geometry submitted to each pane before rasterization.
const motion = new QuadSceneDirector({} as HTMLCanvasElement);
const geometry: Geometry[] = [];
function instances(g: Geometry, shape: string) {
  const data = g.batches.get(shape) ?? [];
  // Three basis vectors, position, RGBA, finish.
  return Array.from({ length: data.length / 17 }, (_, i) => data.slice(i * 17 + 9, i * 17 + 17));
}
const panes: { exploded: number; logic: string; x: number; eye: number[]; target: number[] }[] = [];
Object.assign(motion, { renderer: {
  cadReady: true,
  drawView(g: Geometry, camera: Camera) {
    geometry.push(g);
    const drone = g.drones.at(-1);
    panes.push({ exploded: drone?.exploded ?? 0, logic: drone?.logic ?? '', x: drone?.pos[0] ?? 0, eye: camera.eye, target: camera.target });
    return 1;
  },
} });
motion.resize(1280, 720);
function frame(ms: number) {
  geometry.length = panes.length = 0;
  motion.renderOnce(ms);
  return [...panes];
}
motion.setState({ mode: 'lesson', lessonIndex: 1 });
for (let i = 0; i <= 20; i++) frame(i * 50);
const demo = frame(1001);
motion.setState({ mode: 'lesson', lessonIndex: 1, lessonRung: 1 });
assert.deepEqual(frame(1001), demo);
const explain = frame(1002);
for (let i = 0; i < 2; i++) {
  assert(Math.abs(explain[i].x - (49 + 3.75 * 1.002)) < 1e-8, 'slalom tip snapped');
  const rise = explain[i].eye[1] - demo[i].eye[1];
  assert(rise > 0 && rise < 0.05, 'camera cut or stalled');
}
motion.setState({ mode: 'lesson', lessonIndex: 5 });
const start = frame(2000);
const next = frame(2001);
assert.equal(start[0].x, next[0].x);
assert(next[1].x > start[1].x, '500 Hz tip snapped');
assert.deepEqual(next[0].target, next[1].target);
assert.equal(start[0].target[0], 192, 'camera leaked across lessons');

motion.setState({ mode: 'lesson', lessonIndex: 4, lessonRung: 0 });
for (let i = 0; i < 24; i++) frame(now += 50);
assert.deepEqual(frame(now).map(p => p.exploded), [0.85, 0]);
motion.setState({ mode: 'lesson', lessonIndex: 4, lessonRung: 1, lessonSubBeat: 0 });
frame(now += 50);
assert.equal(geometry[0].drones[0].exploded, 0.85);
assert(geometry.every(g => !instances(g, '~sphere').some(row => row[7] === Finish.Lemon)));
motion.setState({ mode: 'lesson', lessonIndex: 4, lessonRung: 1, lessonSubBeat: 1 });
const closing = frame(now += 50)[0].exploded;
assert(closing > 0 && closing < 0.85);
for (let i = 0; i < 24; i++) frame(now += 50);
assert.equal(frame(now)[0].exploded, 0);
assert(geometry.every(g => instances(g, '~sphere').some(row => row[7] === Finish.Lemon)));

motion.setState({ mode: 'lesson', lessonIndex: 3, lessonRung: 1 });
let last = frame(now);
const flips = [0, 0];
for (let i = 0; i < 120; i++) {
  const pair = frame(now += 50);
  pair.forEach((p, j) => { if (p.logic !== last[j].logic) flips[j]++; });
  last = pair;
}
assert.equal(flips[1], 2);
assert(flips[0] > 10);

for (const lessonRung of [0, 1] as const) {
  motion.setState({ mode: 'lesson', lessonIndex: 0, lessonRung, lessonSubBeat: 0 });
  frame(now);
  for (const g of geometry) {
    const guide = instances(g, '~box').filter(([, y, , r, green, b]) =>
      y === 4.85 && r === 1 && green === 205 / 255 && b === 97 / 255);
    assert.equal(guide.length, 13, 'missing gold dashes or end stops');
  }
}
const distance = ({ eye, target }: typeof panes[number]) => Math.hypot(...eye.map((v, i) => v - target[i]));
const wide = distance(frame(now)[1]);
motion.setState({ mode: 'lesson', lessonIndex: 0, lessonRung: 1, lessonSubBeat: 1 });
const midway = distance(frame(now += 50)[1]);
for (let i = 0; i < 24; i++) frame(now += 50);
assert(wide > midway && midway > distance(panes[1]));
assert(distance(panes[1]) < wide * 0.6 && distance(panes[0]) > wide * 0.8);
assert(Math.abs(panes[1].target[0] - panes[1].x) < 0.4);

motion.setState({ mode: 'lesson', lessonIndex: 7, lessonRung: 1, lessonSubBeat: 0 });
frame(now);
assert.equal(geometry[0].drones.length, 2);
assert.equal(geometry[1].drones.length, 0);
const centers = () => new Set(instances(geometry[1], '~torus').map(row => row[0]));
assert.deepEqual(centers(), new Set([-2.06, 2.06]));
motion.setState({ mode: 'lesson', lessonIndex: 7, lessonRung: 1, lessonSubBeat: 1 });
for (let i = 0; i < 32; i++) frame(now += 50);
assert.deepEqual(centers(), new Set([0]));

// Race broadcast camera must damp smoothly when a trailer crosses 14 m or DNFs (no scene snap).
const mkDrone = (id: string, x: number, dnf = false) => ({
  playerId: id, username: id, color: '#34d399', x, y: 4, z: 0,
  pitch: 0, roll: 0, yaw: 0, progress: x / 240, zone: 2 as const, speedMps: 8,
  trackingErrorM: 0.1, lyapunovV: 0.1, normalizedV: 0.1, alert: 'NOMINAL' as const,
  finished: false, dnf, finishTimeS: null, trail: [] as Array<[number, number, number]>,
  eulerNodes: [] as Array<[number, number, number]>,
});
motion.setState({ mode: 'race', cameraMode: 'broadcast', drones: [mkDrone('a', 60), mkDrone('b', 46.2)] });
const beforeCross = frame(now += 16)[0];
motion.setState({ mode: 'race', cameraMode: 'broadcast', drones: [mkDrone('a', 60.13), mkDrone('b', 45.8, true)] });
const afterCross = frame(now += 16)[0];
const jump = Math.hypot(
  afterCross.eye[0] - beforeCross.eye[0],
  afterCross.eye[1] - beforeCross.eye[1],
  afterCross.eye[2] - beforeCross.eye[2],
);
assert(jump < 0.45, `race broadcast camera snapped by ${jump.toFixed(2)}m`);

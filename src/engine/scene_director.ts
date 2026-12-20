import type {
  QuadBuild,
  BuildConstraintSummary,
  DronePoseFrame,
  DynoTestId,
  WeatherMode,
  PlayerRaceOutcome,
} from '../sim/types';
import { DEFAULT_BUILD, TEAM_COLORS, MAX_SPONSOR_BUDGET, evaluateBuildConstraints } from '../sim/catalog';
import { runDynoPoke } from '../sim/dyno';
import { Finish as F, Renderer, Geometry, add, sub, mul, tau, type V, type Camera } from './webgl_core';
import { skydeck, course, gate, weatherStrength } from './skydeck_world';
import { quadrotor, quadScale } from './quadcopter_rig';
import {
  targetGuide,
  slalomGuide,
  uncertaintyLemon,
  ghost,
  flightRibbon,
  telemetry,
  safety,
  bowls,
  type EnergyState,
} from './ar_overlays';

export type SceneMode = 'lobby' | 'lesson' | 'garage' | 'dyno' | 'race' | 'replay';

export interface SceneDirectorState {
  mode: SceneMode;
  lessonIndex?: number;
  lessonRung?: 0 | 1 | 2 | 3;
  lessonSubBeat?: number;
  lessonRevealed?: boolean;
  lessonAltView?: boolean;
  build?: QuadBuild;
  constraints?: BuildConstraintSummary;
  playerColor?: string;
  dynoTest?: DynoTestId | null;
  dynoProgress?: number;
  weather?: WeatherMode;
  drones?: DronePoseFrame[];
  focusPlayerId?: string | null;
  cameraMode?: 'broadcast' | 'chase' | 'leader' | 'chaos';
  replayLeft?: PlayerRaceOutcome | null;
  replayRight?: PlayerRaceOutcome | null;
  replayProgress?: number;
  replayNormalized?: boolean;
  orbitYaw?: number;
  orbitPitch?: number;
  orbitDist?: number;
  exploded?: boolean;
}

export interface SceneTelemetrySnapshot {
  fps: number;
  frameMs: number;
  webgl2: boolean;
  drawCalls: number;
}

const clamp = (a: number, min = 0, max = 1) => Math.min(max, Math.max(min, a));
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const point = ({ x, y, z }: { x: number; y: number; z: number }): V => [x, y, z];
const orbit = (target: V, yaw: number, pitch: number, d: number, fov: number): Camera => ({
  target,
  eye: add(target, [
    d * Math.cos(pitch) * Math.cos(yaw),
    d * Math.sin(pitch),
    d * Math.cos(pitch) * Math.sin(yaw),
  ]),
  fov,
});
const warning = (f: DronePoseFrame) =>
  !!f.alert && !['NOMINAL', 'FEEDFORWARD_ACTIVE', 'ACRO_BOOST', 'FINISHED'].includes(f.alert);
const team = (i: number) => TEAM_COLORS[i % TEAM_COLORS.length];
const clock = () => (typeof performance === 'undefined' ? Date.now() : performance.now());

function replayPair(s: SceneDirectorState, t: number) {
  const p = clamp(s.replayProgress ?? (t % 8) / 8);
  return [s.replayLeft, s.replayRight].map((outcome, i) => {
    const trace = outcome?.lyapunovTrace;
    const k = p * ((trace?.length || 1) - 1);
    const a = trace?.[Math.floor(k)],
      b = trace?.[Math.ceil(k)];
    const phase = t * (i ? 2 : 2.6) + i;
    const constraints = outcome?.build
      ? evaluateBuildConstraints(outcome.build, Math.max(0, outcome.spentPoints))
      : null;
    const value = (key: 'v' | 'vNorm' | 'xErr' | 'vErr', fallback: number) =>
      a && b ? mix(a[key], b[key], k % 1) : fallback;
    const energy: EnergyState = {
      color: outcome?.color ?? team(i ? 0 : 2),
      v: value('v', 1 + 0.8 * Math.cos(phase)),
      vNorm: value('vNorm', 0.6 + 0.5 * Math.cos(phase)),
      xErr: value('xErr', Math.cos(phase)),
      vErr: value('vErr', Math.sin(phase)),
      // Match the energy normalization in physics.ts, with bounded display radii.
      scale: constraints
        ? clamp((1.44 * constraints.massKg * constraints.omega0) / 9, 1, 1.96)
        : i
          ? 1.95
          : 1.16,
    };
    return { outcome, energy, p };
  });
}

function drawDrone(g: Geometry, f: DronePoseFrame, build: QuadBuild, t: number) {
  const pos = point(f);
  flightRibbon(g, f.trail, f.eulerNodes, warning(f));
  if (f.alert === 'FEEDFORWARD_ACTIVE') build = { ...build, sensor: 'ff' };
  if (f.alert === 'ACRO_BOOST') build = { ...build, logic: 'turbo' };
  if (f.alert === 'FAILSAFE_ENGAGED') build = { ...build, logic: 'safety' };
  quadrotor(g, pos, [-f.yaw, f.pitch, f.roll], build, f.color, t, ramp(f.x));
  if (f.zone === 3 && build.sensor === 'ff') telemetry(g, pos, t);
  if (f.alert === 'FAILSAFE_ENGAGED') safety(g, pos);
}
const ramp = (x: number) => (x >= 5 && x <= 43 ? 1.64 + (x - 24) * 0.074 : 0);

function race(g: Geometry, s: SceneDirectorState, t: number) {
  const drones = s.drones ?? [];
  const leader = drones.reduce((a, b) => (a.dnf !== b.dnf ? (a.dnf ? b : a) : b.x > a.x ? b : a));
  const chase = s.cameraMode === 'chase',
    chaos = s.cameraMode === 'chaos';
  const focus = chase
    ? (drones.find((f) => f.playerId === s.focusPlayerId) ?? leader)
    : chaos
      ? (drones.find((f) => warning(f) && !f.finished && !f.dnf) ?? drones.find(warning) ?? leader)
      : leader;
  drones.forEach((f) =>
    drawDrone(g, f, f.playerId === s.focusPlayerId && s.build ? s.build : DEFAULT_BUILD, t),
  );
  const p = point(focus),
    a = course(focus.x).heading;
  if (chase)
    return {
      eye: add(p, [-4.7 * Math.cos(a), 1.25, -4.7 * Math.sin(a)]),
      target: add(p, [1.4 * Math.cos(a), 0.4, 1.4 * Math.sin(a)]),
      fov: 27,
    };
  if (chaos) return orbit(p, 2.35, 0.34, 5.3, 34);
  if (s.cameraMode === 'leader') return orbit(p, 0.8, 0.29, 7, 37);
  const weighted = drones
    .filter((f) => !f.dnf)
    .map((f) => ({ p: point(f), w: clamp(1 - Math.max(0, leader.x - f.x) / 20) }))
    .filter((item) => item.w > 0.001);
  const wSum = weighted.reduce((acc, item) => acc + item.w, 0);
  const center: V =
    wSum > 0
      ? mul(
          weighted.reduce<V>((sum, item) => add(sum, mul(item.p, item.w)), [0, 0, 0]),
          1 / wSum,
        )
      : p;
  const spread = weighted.reduce((mx, item) => Math.max(mx, item.w * Math.hypot(...sub(item.p, center))), 0);
  return orbit(center, 2.19, 0.43, 8.5 + spread * 1.45, 48);
}

function physicalReplay(g: Geometry, s: SceneDirectorState, t: number) {
  const pair = replayPair(s, t);
  const positions = pair.map(({ outcome, energy, p }, i) => {
    const frame = s.drones?.find((f) => f.playerId === outcome?.playerId);
    const build = outcome?.build ?? DEFAULT_BUILD;
    if (frame) {
      drawDrone(g, frame, build, t);
      return point(frame);
    }
    // Outcomes carry error traces, not poses. Reconstruct along the centerline when frames are absent.
    const distance =
      outcome?.dnf && outcome.primaryFailureZone ? (outcome.primaryFailureZone - 0.5) * 48 : 240;
    const x = distance * p,
      track = course(x);
    const pos: V = [x, track.y, track.z + (i ? 1.13 : -1.13) + clamp(energy.xErr, -1.8, 1.8)];
    quadrotor(
      g,
      pos,
      [-track.heading, -0.08, clamp(energy.vErr * 0.09, -0.62, 0.62)],
      build,
      energy.color,
      t,
      ramp(x),
    );
    if (build.sensor === 'ff' && track.zone === 3) telemetry(g, pos, t);
    return pos;
  });
  return orbit(
    mul(add(positions[0], positions[1]), 0.5),
    2.76,
    0.37,
    8 + Math.hypot(...sub(positions[1], positions[0])) * 0.93,
    39,
  );
}

function bench(g: Geometry, s: SceneDirectorState, t: number, exploded = 0) {
  const build = s.build ?? DEFAULT_BUILD,
    garage = s.mode === 'garage';
  const ex = garage ? clamp(exploded) : 0;
  const armScale = g.bodies?.[build.chassis]?.sockets.armScale ?? 1.13;
  const domeRadius =
    build.logic === 'safety'
      ? (0.544 * armScale + (build.thruster === 'turbo' ? 0.35 : 0.28)) * quadScale(build)
      : 0;
  const domeVis = 1 - clamp(ex / 0.35);
  const baseY = garage
    ? Math.max(0.84 + 0.08 * ex, 0.394 + domeRadius * domeVis + 0.08)
    : Math.max(1.44, 0.394 + domeRadius + 0.08);
  const pos: V = [0, baseY, 0],
    target: V = [...pos];
  let roll = 0,
    pitch = 0,
    targetPitch = 0;
  if (garage) pos[1] += 0.011 * Math.sin(t * 2);
  else {
    const limits = s.constraints ?? evaluateBuildConstraints(build, MAX_SPONSOR_BUDGET);
    let unsafe = limits.lagMargin < 0 || limits.ceilingMargin < 0;
    if (s.dynoTest) {
      const pin = runDynoPoke(
        build,
        s.constraints ? s.constraints.spentPoints + s.constraints.remainingPoints : MAX_SPONSOR_BUDGET,
        s.dynoTest,
      );
      const k = clamp(s.dynoProgress ?? (t % 3) / 3) * (pin.samples.length - 1);
      const a = pin.samples[Math.floor(k)],
        b = pin.samples[Math.ceil(k)];
      const axis = s.dynoTest === 'gust' ? 2 : 1;
      const nominal = mix(a.nominal, b.nominal, k % 1);
      target[axis] += nominal;
      const real = s.dynoTest === 'gust' && mix(a.t, b.t, k % 1) < 0.4 ? 0 : mix(a.real, b.real, k % 1);
      pos[axis] += build.thruster === 'direct' ? 0 : clamp(real, -0.7, 1.59);
      if (s.dynoTest === 'step') {
        pitch = (real * Math.PI) / 15;
        targetPitch = (nominal * Math.PI) / 15;
      }
      roll =
        axis === 2 ? -clamp(real, -0.7, 0.7) * 0.55 : s.dynoTest === 'shake' ? clamp(real, -0.4, 0.4) : 0;
      unsafe ||= pin.hitCeiling || pin.hitLag;
    }
    uncertaintyLemon(g, pos, quadScale(build), unsafe, t);
    // Separate the reference along camera-right without changing sampled errors.
    g.local(
      add(target, [1.17, 0, -0.66]),
      [0, targetPitch, 0],
      () => {
        ghost(g, [0, 0, 0], t, build.thruster === 'turbo');
      },
      quadScale(build),
    );
  }
  quadrotor(g, pos, [0, pitch, roll], build, s.playerColor ?? team(0), t, 0.403, ex);
  return garage
    ? orbit(
        [0, baseY - 0.02, 0],
        (s.orbitYaw ?? 0.65) - 1.06, // Front three-quarter view at the canvas’s initial yaw.
        clamp(s.orbitPitch ?? 0.34, 0.04, 1.54),
        clamp(s.orbitDist ?? 5.2, 2.4, 13) *
          (build.thruster === 'turbo' ? 0.75 : 0.69) *
          Math.max(1, quadScale(build)) *
          (1 + 0.2 * ex) *
          (build.logic === 'safety' ? 1 + 0.14 * domeVis : 1),
        19.46,
      )
    : orbit([0.51, baseY + 0.34, -0.29], 1.06, 0.24, 6.3, 34);
}

// Forward Euler integration of a rotating tangent: coarse steps add radial energy.
function eulerArc(seconds: number, hz: number): V[] {
  const points: V[] = [];
  let tangent = 1,
    z = 0;
  const dt = 1 / hz,
    omega = Math.PI / 1.34;
  const steps = Math.floor(seconds * hz);
  for (let i = 0; i < steps; i++) {
    if (i % Math.max(1, hz / 50) === 0)
      points.push([192 + (48 * i * dt) / 1.34, 5.5 + 1.5 * z, 12 * z]);
    [tangent, z] = [tangent - dt * omega * z, z + dt * omega * tangent];
  }
  const tip = hz === 10 ? steps * dt : seconds;
  z += (tip - steps * dt) * omega * tangent;
  points.push([192 + 48 * tip / 1.34, 5.5 + 1.5 * z, 12 * z]);
  return points;
}

// Integrate once at 120 Hz. Sample the same path for the aircraft and every ribbon vertex.
const slalomPaths = [false, true].map((right) => {
  let z = 0, velocity = 0;
  return Array.from({ length: (94 - 48) * 16 + 2 }, (_, k) => {
    const desired = course(48 + k / 16);
    const rate = 7.5 * Math.tan(desired.heading);
    const acceleration = right
      ? 49 * (desired.z - z) + 14 * (rate - velocity) - ((7.5 * Math.PI) / 16) ** 2 * desired.z
      : 6.2 * (desired.z - z) - 1.12 * velocity;
    velocity += acceleration / 120;
    z += velocity / 120;
    return { z, velocity };
  });
});

function slalomSample(x: number, right: boolean) {
  const step = (x - 48) * 16, k = Math.floor(step);
  const path = slalomPaths[Number(right)];
  const a = path[k], b = path[k + 1];
  return { z: mix(a.z, b.z, step - k), velocity: mix(a.velocity, b.velocity, step - k) };
}

function boxBeat(s: SceneDirectorState) {
  return s.mode === 'lesson' && s.lessonIndex === 4 &&
    (!s.lessonRung || (s.lessonRung === 1 && (s.lessonSubBeat ?? 0) === 0));
}

function lesson(g: Geometry, s: SceneDirectorState, right: boolean, t: number, exploded: number, signal: number, latched: boolean): Camera {
  const index = s.lessonIndex ?? 0,
    alt = s.lessonAltView,
    explain = !!s.lessonRung,
    phase = t % 12;
  const ease = (start: number, end: number) => {
    const u = clamp((phase - start) / (end - start));
    return u * u * (3 - 2 * u);
  };
  const reset = ease(11.5, 12);
  const build: QuadBuild = { ...DEFAULT_BUILD, logic: 'smooth' };
  let pos: V = [0, 1.6, 0],
    angles: V = [0, 0, 0],
    cam: Camera;
  const color = right ? team(0) : team(2);
  if (index === 0) {
    build.brain = right ? 'pi' : 'p';
    const approach = ease(0, 2.5) * (1 - reset);
    const wind = ease(2.5, 3.2) + 0.45 * (ease(6.5, 6.9) - ease(7, 7.8));
    const trim = right ? ease(3.2, 5.9) : 0;
    const gap = (wind - trim) * (1 - reset);
    pos = [mix(26.9, 30, approach) - gap, 3.45 + 1.4 * approach - gap, 0];
    gate(g, 30, 4.85, 0, team(0));
    angles = [0, -0.18 * approach - 0.09 * gap, 0];
    targetGuide(g, [28.4, 4.85, -0.29], 5.2, '#ffcd61');
    const motors = right && (s.lessonRung === 3 || (s.lessonRung === 1 && s.lessonSubBeat === 1));
    if (explain && !motors) {
      const x = pos[0] - 0.82;
      g.beam([x, pos[1], 0], [x, right ? pos[1] + trim * (1 - reset) : 4.85, 0],
        0.075, right ? '#28ffb0' : '#ffbd43', F.Lamp);
    }
    for (let j = 0; j < 12; j++) {
      const x = 32 - ((t * 3.5 + j * 1.71) % 7);
      g.put(
        'sphere',
        [x, 3.45 + (j % 6) * 0.51, -0.8 + 1.53 * (j % 2)],
        [1.25, 0.033, 0.04],
        '#d6efff',
        F.AR,
        0.36 * wind * (1 - ease(9.5, 10)),
      );
    }
    cam = orbit([28.15, 4.3, 0], alt ? 1.32 : explain ? 1.65 : 2.24, alt ? 0.48 : explain ? 0.04 : 0.16, 6.85, 33);
    if (motors) {
      angles = [0, 0, 0];
      const sockets = g.bodies?.[build.chassis].sockets;
      g.local(pos, angles, () => {
        sockets?.motors.forEach(([x, y, z], i) => {
          const height = i === 0 ? 0.36 + 0.1 * trim : 0.18;
          g.beam([z, y, -x], [z, y + height, -x], 0.036, i ? '#38eeff' : '#ffb329', F.Lamp);
        });
      }, quadScale(build));
      cam = orbit(pos, 2.06, 0.58, 3.3, 32);
    }
  } else if (index === 1) {
    build.brain = right ? 'twodof' : 'pi';
    // Ease through the turnaround instead of teleporting 45 m at the loop seam.
    const pass = 12 - Math.abs(t % 24 - 12);
    const edge = Math.min(pass, 12 - pass);
    const turn = edge < 1 ? edge * (1 - edge) ** 2 : 0;
    const x = 49 + 3.75 * (pass + (pass < 6 ? -turn : turn));
    const { z, velocity } = slalomSample(x, right);
    pos = [x, course(x).y, z];
    angles = [-Math.atan2(velocity, 7.5), -0.12, -z * 0.063];
    const trail: V[] = [];
    for (let i = 36; i > 0; i--) {
      const d = Math.max(48, x - i / 4);
      trail.push([d, course(d).y, slalomSample(d, right).z]);
    }
    trail.push(pos);
    flightRibbon(g, trail, [], !right);
    if (explain) slalomGuide(g, x);
    cam = orbit(
      [x, 6.5, pos[2] * 0.8],
      alt ? 1.57 : explain ? 2.94 : 2.7,
      alt ? 1.37 : explain ? 0.83 : 0.36,
      alt ? 13 : explain ? 10 : 7.8,
      40,
    );
  } else if (index === 2) {
    const x = mix(117.85, 124.15, phase / 12 * (1 - reset));
    const gust = ease(2.5, 4) - ease(7.5, 9);
    const preview = ease(1.9, 3.4) - ease(7, 8.5);
    const recovery = ease(5, 8.6) - ease(9, 10.6);
    const lateral = right ? 0 : 2.55 * (ease(2.5, 5.2) - ease(7, 10.7));
    pos = [x, 6.5, lateral];
    angles = [0, -0.09, right ? -0.48 * preview : 0.2 * gust - 0.59 * recovery];
    if (right) {
      build.sensor = 'ff';
      if (explain && phase >= 1.9 && phase <= 9) telemetry(g, pos, t);
    }
    if (explain) {
      targetGuide(g, [121, 5.84, 0], 8, '#5feaff');
      g.beam([x, 5.84, 0], [x, 5.84, lateral], 0.083, right ? '#53ffc1' : '#ffab35', F.Lamp);
      g.beam([x, 5.84, lateral], pos, 0.024, '#fff4b9');
    }
    cam = orbit(
      [119.48, 4.85, alt ? -2.55 : -1],
      alt ? 1.72 : 2.08,
      alt ? 1.18 : 0.31,
      alt ? 20 : explain ? 15.6 : 17.2,
      44,
    );
  } else if (index === 3) {
    build.logic = (right ? latched : signal > 0) ? 'turbo' : 'safety';
    const scale = explain ? 0.56 : 0.38;
    const radius = explain ? 0.13 : 0.077;
    for (const mark of right ? [-0.48, 0.48] : [0]) {
      const y = 1.6 + mark * scale;
      g.beam([0.55, y, 0.35], [0.79, y, 0.55], explain ? 0.036 : 0.02, '#ffc344', F.Lamp);
    }
    g.put('sphere', [0.67, 1.6 + signal * scale, 0.45], [radius, radius, radius], '#fff32b', F.Lamp);
    cam = orbit(pos, 2.54, alt ? -0.46 : -0.24, 2.78, 34);
  } else if (index === 4) {
    if (boxBeat(s)) {
      const step = (t % 4) >= 1 && (t % 4) < 3;
      pos = [0, 1.46 + (right && step ? 0.11 : 0), 0];
      if (right) {
        g.put('box', [0, 1.5, 0], [1.65, 0.85, 1.65], '#81dcff', F.AR, 0.09);
        const y = step ? 1.66 : 1.28;
        g.beam([-1.18, 1.28, 0], [-0.97, 1.28, 0], 0.035, '#ffc344', F.Lamp);
        g.beam([-0.97, 1.28, 0], [-0.97, y, 0], 0.035, '#ffc344', F.Lamp);
        g.beam([-0.97, y, 0], [-0.5, y, 0], 0.035, '#ffc344', F.Lamp);
      }
      quadrotor(g, pos, angles, build, color, t, 0.4, right ? 0 : exploded);
      return orbit([0, 1.53, 0], alt ? 1.3 : 1.98, 0.34, right ? 4.1 : 3.3, 33);
    }
    const limited = right && phase >= 6 && phase < 11;
    const wobble = right ? 0.28 * ease(6, 6.5) * (1 - ease(10.5, 11)) * Math.sin(t * 22) : 0;
    const climb = ease(3, 6) * (1 - ease(11, 12));
    const target = 1.12 + 1.2 * climb;
    pos = [0, target + exploded * 0.4 - (right ? 0.72 * ease(6, 6.8) * climb : 0) + wobble, 0.57 * wobble];
    angles = [0, wobble * 0.53, wobble];
    ghost(g, [0.99, 2.32, -0.73]);
    uncertaintyLemon(g, [0, target, 0], quadScale(build), limited, t);
    cam = orbit([0.38, 1.78, -0.28], alt ? 1.24 : 0.91, alt ? 0.32 : 0.21, alt ? 5.05 : 5.2, 32);
  } else if (index === 5) {
    const elapsed = 1.34 * clamp(phase / 8) * (1 - ease(9, 12));
    const trail = eulerArc(elapsed, right ? 500 : 10);
    pos = trail[trail.length - 1];
    angles = [-course(pos[0]).heading, -0.13, right ? -0.34 : 0.61];
    flightRibbon(g, trail, right || !explain ? [] : trail, !right);
    if (explain && !right) flightRibbon(g, eulerArc(1.34, 500));
    const wide = ease(5, 8) * (1 - ease(10, 12));
    // Both cameras follow the continuous reference, not the 10 Hz demonstration.
    const reference = course(192 + 48 * elapsed / 1.34);
    const center: V = [mix(reference.x, 216, wide), mix(reference.y, 6, wide), mix(reference.z, 7, wide)];
    cam = orbit(center, alt ? 1.58 : mix(2.54, 1.8, wide), alt ? 1.39 : explain ? 1.01 : 0.53, mix(12, 56, wide), 44);
  } else {
    if (index === 6 && !right) build.thruster = 'direct';
    if (index === 7) {
      for (const i of [0, 1]) {
        const p: V = [3, 2.6 + 0.44 * Math.cos(t * (i ? 2 : 2.6) + i), i ? 1.24 : -1.24];
        quadrotor(
          g,
          p,
          [0, -0.08, 0.21 * Math.sin(t * 2 + i)],
          { ...build, chassis: i ? 'light' : 'heavy' },
          team(i ? 0 : 2),
          t,
        );
      }
      return orbit([3, 2.6, 0], 2.82, 0.22, 6.9, 37);
    }
    if (right) {
      const arc = Math.PI * 2 * ease(2, 10);
      pos = [2 + Math.sin(arc) * 1.1, 2.33 + 0.42 * Math.sin(2 * arc), -0.6 * Math.sin(arc)];
      angles = [0, -0.14 * Math.sin(2 * arc), 0.22 * Math.sin(arc)];
    } else {
      pos = [2, 2.33, 0];
      for (let j = 0; j < 9; j++) {
        const u = (t * 2 + j / 9) % 1;
        const spark = (r: number): V => [2 + r * Math.cos(j * 4), 2.33 + r * Math.sin(j * 4) - r * r * 0.4, 0.25];
        g.beam(spark(0.4 + u), spark(0.52 + u), 0.024, '#ff8129', F.Lamp, 1 - u);
      }
    }
    cam = orbit([2, 2.33, 0], alt ? 2.2 : 0.96, 0.32, 6.5, 34);
  }
  quadrotor(g, pos, angles, build, color, t, index === 4 ? 0.4 : ramp(pos[0]), index === 4 && !right ? exploded : 0);
  return cam;
}

function lobby(g: Geometry, t: number) {
  const chassis = ['light', 'rigid', 'heavy', 'vector'] as const;
  chassis.forEach((id, i) => {
    const pos: V = [
      i % 2 ? 1.2 : -1.2,
      2.26 + 0.15 * Math.cos(t * 2 + i) + (i % 2) * 0.47,
      i < 2 ? -1.25 : 1.25,
    ];
    quadrotor(
      g,
      pos,
      [0.16 * Math.sin(t * 0.4 + i), -0.07, 0.035 * Math.sin(t + i)],
      { ...DEFAULT_BUILD, chassis: id },
      team(i),
      t,
    );
  });
  return orbit([0, 2.45, 0], 2.34 + t * 0.104, 0.072 + 0.062 * Math.sin(t * 0.24), 10.45, 27);
}

export class QuadSceneDirector {
  private state: SceneDirectorState = { mode: 'lobby' };
  private renderer?: Renderer;
  private raf: number | null = null;
  private destroyed = false;
  private sized = true;
  private previous?: number;
  private lessonTime = 0;
  private boost = false;
  private cameras: Camera[] = [];
  private drag?: PointerEvent;
  private orbit: Pick<SceneDirectorState, 'orbitYaw' | 'orbitPitch' | 'orbitDist'> = {};
  private viewYaw = 0.65;
  private viewPitch = 0.34;
  private viewDist = 5.2;
  private touchAction = '';
  private morph = 0;
  private explode = 0;
  private drift = 0;
  private stats: SceneTelemetrySnapshot = { fps: 0, frameMs: 0, webgl2: false, drawCalls: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    if (!canvas?.getContext) return;
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.restore);
    this.restore();
  }
  private lost = (event: Event) => {
    event.preventDefault();
    this.renderer = undefined;
    this.stats = { fps: 0, frameMs: 0, webgl2: false, drawCalls: 0 };
  };
  private restore = () => {
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (gl && !gl.isContextLost()) {
      this.renderer = new Renderer(gl);
      this.stats.webgl2 = true;
    }
  };
  private pointer = (event: PointerEvent) => {
    if (event.type === 'pointerdown' && event.isPrimary) {
      this.canvas.setPointerCapture(event.pointerId);
      this.drag = event;
    } else if (this.drag?.pointerId === event.pointerId) {
      if (event.type !== 'pointermove') {
        this.drag = undefined;
        return;
      }
      this.rotate((event.clientX - this.drag.clientX) * 0.009, (event.clientY - this.drag.clientY) * 0.008);
      this.drag = event;
    }
  };
  rotate(dx: number, dy: number) {
    this.orbit.orbitYaw = (this.orbit.orbitYaw ?? 0.65) + dx;
    this.orbit.orbitPitch = clamp(
      (this.orbit.orbitPitch ?? 0.34) + dy,
      this.state.mode === 'garage' ? 0.04 : -1,
      1.54,
    );
  }
  preset(orbitYaw: number, orbitPitch: number, orbitDist: number) {
    this.orbit = { orbitYaw, orbitPitch, orbitDist };
  }
  private zoom = (event: WheelEvent) => {
    if (this.state.mode !== 'garage' || this.state.orbitDist !== undefined || event.ctrlKey) return;
    event.preventDefault();
    this.orbit.orbitDist = clamp((this.orbit.orbitDist ?? 5.2) * Math.exp(event.deltaY * 0.001), 2.4, 13);
  };
  private canOrbit(mode: SceneMode) {
    return mode === 'garage' || mode === 'lesson' || mode === 'dyno';
  }
  private controls(active: boolean) {
    const canvas = this.canvas;
    if (!canvas?.style) return;
    if (active) this.touchAction = canvas.style.touchAction;
    canvas.style.touchAction = active ? 'none' : this.touchAction;
    this.drag = undefined;
    for (const name of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ] as const) {
      if (active) canvas.addEventListener(name, this.pointer);
      else canvas.removeEventListener(name, this.pointer);
    }
    if (active) canvas.addEventListener('wheel', this.zoom, { passive: false });
    else canvas.removeEventListener('wheel', this.zoom);
  }
  setState(next: SceneDirectorState): void {
    if (this.destroyed) return;
    if (next.mode !== this.state.mode || next.lessonIndex !== this.state.lessonIndex) {
      this.drag = undefined;
      this.lessonTime = 0;
      this.boost = false;
      this.previous = undefined;
      this.cameras = [];
      this.orbit = {};
      this.viewYaw = 0.65;
      this.viewPitch = 0.34;
      this.viewDist = 5.2;
      if (this.canOrbit(this.state.mode) !== this.canOrbit(next.mode))
        this.controls(this.canOrbit(next.mode));
    }
    if (next.lessonIndex === 4 && boxBeat(this.state) && !boxBeat(next)) this.lessonTime = 0;
    this.state = next;
  }
  resize(width: number, height: number, dpr = 1): void {
    if (this.destroyed || !this.canvas) return;
    this.sized = width > 0 && height > 0 && dpr > 0 && Number.isFinite(width * height * dpr);
    if (!this.sized) return;
    const w = Math.max(1, Math.round(width * dpr)),
      h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }
  renderOnce(nowMs = clock()): SceneTelemetrySnapshot {
    const r = this.renderer,
      s = this.state;
    if (!r || !this.sized || !this.canvas.width || !this.canvas.height) {
      this.previous = undefined;
      this.stats = { ...this.stats, fps: 0, frameMs: 0, drawCalls: 0 };
      return this.getTelemetry();
    }
    const start = clock(),
      elapsed = this.previous === undefined ? 0 : nowMs - this.previous;
    const firstFrame = this.previous === undefined;
    this.previous = nowMs;
    const dt = clamp(elapsed * 0.001, 0, 0.05);
    if (s.mode === 'lesson') this.lessonTime += dt;
    const t = s.mode === 'lesson' ? this.lessonTime : nowMs / 1000;
    const ease = firstFrame ? 1 : 1 - Math.exp(-dt * 17);
    this.viewYaw = mix(this.viewYaw, this.orbit.orbitYaw ?? 0.65, ease);
    this.viewPitch = mix(this.viewPitch, this.orbit.orbitPitch ?? 0.34, ease);
    this.viewDist = mix(this.viewDist, this.orbit.orbitDist ?? 5.2, ease);
    const normalized =
      s.mode === 'lesson'
        ? s.lessonIndex === 7 && (s.lessonRung === 3 || (s.lessonRung === 1 && s.lessonSubBeat === 1) || s.lessonAltView)
        : s.mode === 'replay' && s.replayNormalized;
    const goal = normalized ? 1 : 0;
    this.morph = mix(this.morph, goal, firstFrame ? 1 : 1 - Math.exp(-dt * 5));
    if (Math.abs(goal - this.morph) < 0.001) this.morph = goal;
    const explodeGoal = boxBeat(s) ? 0.85
      : s.mode === 'garage' && s.exploded ? 1 : 0;
    this.explode = mix(this.explode, explodeGoal, firstFrame && s.mode !== 'lesson' ? 1 : 1 - Math.exp(-dt * 8));
    if (Math.abs(explodeGoal - this.explode) < 0.001) this.explode = explodeGoal;
    const signal = s.mode === 'lesson' && s.lessonIndex === 3
      ? 0.86 * Math.sin(t * 1.05) ** 3 + 0.18 * Math.sin(t * 36) : 0;
    if (Math.abs(signal) >= 0.48) this.boost = signal > 0;
    const storm = weatherStrength(s.weather, t);
    this.drift += dt * (1.35 + storm * 8);
    const { width, height } = this.canvas;
    const split = (s.mode === 'lesson' || s.mode === 'replay') && width >= 2;
    const verticalSplit = split && height > width * 1.05;
    const halfH = Math.floor(height / 2);
    const halfW = Math.floor(width / 2);
    const benchMode =
      s.mode === 'dyno' || s.mode === 'garage' || (s.mode === 'lesson' && s.lessonIndex === 4);
    let calls = 0;
    for (let i = 0; i < (split ? 2 : 1); i++) {
      const left = !verticalSplit && i ? halfW : 0;
      const bottom = verticalSplit && !i ? halfH : 0;
      const w = split && !verticalSplit && !i ? halfW : width - left;
      const h = verticalSplit && i ? halfH : height - bottom;
      const g = new Geometry(r.cadReady, r.bodies);
      const analytic = i === 1 && (s.mode === 'replay' || s.lessonIndex === 7);
      let camera: Camera,
        impulse = 0;
      if (analytic) {
        bowls(
          g,
          replayPair(s, t).map((p) => p.energy),
          this.morph,
        );
        camera = orbit([0, 0.87, 0], 1.53, 0.51, mix(11.6, 6.7, this.morph), 43);
      } else {
        switch (s.mode) {
          case 'lesson':
            camera = lesson(g, s, !!i, t, this.explode, signal, this.boost);
            if ((s.lessonIndex === 6 && !i) || (s.lessonIndex === 4 && !boxBeat(s) && i && t % 12 >= 6 && t % 12 < 11)) impulse = 0.8;
            break;
          case 'garage':
          case 'dyno':
            camera = bench(
              g,
              { orbitYaw: this.viewYaw, orbitPitch: this.viewPitch, orbitDist: this.viewDist, ...s },
              t,
              this.explode,
            );
            if (
              s.build?.thruster === 'direct' ||
              (s.mode === 'dyno' && s.dynoTest === 'shake' && (s.constraints?.lagMargin ?? 1) < 0)
            )
              impulse = 0.75;
            break;
          case 'race':
            camera = s.drones?.length ? race(g, s, t) : lobby(g, t);
            break;
          case 'replay':
            camera = physicalReplay(g, s, t);
            break;
          default:
            camera = lobby(g, t);
        }
        if (
          (s.mode === 'race' || s.mode === 'replay') &&
          s.drones?.some(
            (f) =>
              (warning(f) && f.alert !== 'FAILSAFE_ENGAGED') ||
              (f.playerId === s.focusPlayerId && s.build?.thruster === 'direct'),
          )
        )
          impulse = 0.74;
      }
      if ((s.mode === 'lesson' || s.mode === 'dyno') && this.orbit.orbitYaw !== undefined) {
        const [x, y, z] = sub(camera.eye, camera.target);
        camera = orbit(
          camera.target,
          Math.atan2(z, x) + this.viewYaw - 0.65,
          clamp(Math.atan2(y, Math.hypot(x, z)) + this.viewPitch - 0.34, -0.18, 1.54),
          Math.hypot(x, y, z),
          camera.fov,
        );
      }
      if (s.mode === 'lesson') {
        const rung = s.lessonRung ?? 0;
        const winner = i === (s.lessonIndex === 4 ? 0 : 1);
        const poll = rung === 2;
        const zoom = rung === 0 ? 1.08 : rung === 3 ? 1.17
          : poll ? (s.lessonRevealed && winner ? (s.lessonIndex === 2 ? 1.02 : 0.91) : 1.08)
          : s.lessonIndex === 6 ? 0.77 : s.lessonIndex === 0 ? 0.9 : 1;
        const [x, y, z] = sub(camera.eye, camera.target);
        const yaw = Math.atan2(z, x) + (poll ? 0.09 * Math.sin(t * 0.38) : 0)
          + (s.lessonIndex === 7 && s.lessonAltView ? 0.48 : 0);
        camera = orbit(camera.target, yaw, Math.atan2(y, Math.hypot(x, z)),
          Math.hypot(x, y, z) * zoom, camera.fov + (rung === 3 ? 2 : 0));
      }
      if (s.mode === 'lesson' || s.mode === 'race') {
        const prev = this.cameras[i];
        const snapSeek = prev && s.mode === 'race' && Math.hypot(...sub(camera.target, prev.target)) > 25;
        if (prev && !snapSeek) {
          const f = 1 - Math.exp(-dt * (s.mode === 'race' ? 3.2 : 5.5));
          camera.eye = add(prev.eye, mul(sub(camera.eye, prev.eye), f));
          camera.target = add(prev.target, mul(sub(camera.target, prev.target), f));
          camera.fov = mix(prev.fov, camera.fov, f);
        }
        this.cameras[i] = { ...camera };
      }
      const aspect = w / h;
      const fit = s.mode === 'garage' ? 1.56 : s.mode === 'lesson' ? (s.lessonIndex === 2 ? 1.38 : 1.22) : 1;
      if (aspect < fit) camera.eye = add(camera.target, mul(sub(camera.eye, camera.target), fit / aspect));
      if (!analytic) skydeck(g, camera.eye, camera.target, t, this.drift, storm, benchMode);
      calls += r.drawView(
        g,
        camera,
        left,
        bottom,
        w,
        h,
        t,
        storm,
        benchMode,
        benchMode,
        impulse * (0.51 + 0.49 * Math.sin(t * 31)),
        s.mode === 'lesson' && s.lessonIndex === 6 && i ? t - 1.5 * (1 - Math.exp(-t / 1.5)) : t,
      );
    }
    const fps = elapsed > 0 ? 1000 / elapsed : 0;
    this.stats = {
      fps: this.stats.fps && fps ? mix(this.stats.fps, fps, 0.12) : fps,
      frameMs: clock() - start,
      webgl2: true,
      drawCalls: calls,
    };
    return this.getTelemetry();
  }
  private tick = () => {
    this.renderOnce();
    this.raf = requestAnimationFrame(this.tick);
  };
  start(): void {
    if (this.renderer && !this.destroyed && this.raf === null && typeof requestAnimationFrame === 'function')
      this.raf = requestAnimationFrame(this.tick);
  }
  stop(): void {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.previous = undefined;
  }
  destroy(): void {
    this.stop();
    if (this.destroyed) return;
    if (this.canOrbit(this.state.mode)) this.controls(false);
    this.destroyed = true;
    this.canvas?.removeEventListener('webglcontextlost', this.lost);
    this.canvas?.removeEventListener('webglcontextrestored', this.restore);
    this.renderer?.destroy();
    this.renderer = undefined;
    this.stats = { fps: 0, frameMs: 0, webgl2: false, drawCalls: 0 };
  }
  getTelemetry(): SceneTelemetrySnapshot {
    return { ...this.stats };
  }
}

/**
 * Deterministic 5-Zone Skydeck Quadcopter Physics Engine (Chapters 1–3 of Åström & Murray).
 * Pure, strictly typed against src/sim/types.ts with zero unsafe casts and guaranteed finite math.
 */

import { evaluateBuildConstraints } from './catalog';
import { computeRaceOutcomes, type OutcomeRawInput } from './scoring';
import type {
  DroneAlertTag,
  DronePoseFrame,
  PlayerRecord,
  RaceEventLog,
  RaceSimulationOutput,
  WeatherMode
} from './types';

export interface TrackZoneSpec {
  zone: 1 | 2 | 3 | 4 | 5;
  name: string;
  chapter: string;
  startM: number;
  endM: number;
  summary: string;
}

export const TRACK_ZONES: readonly TrackZoneSpec[] = [
  {
    zone: 1,
    name: 'Headwind Climb',
    chapter: 'Ch. 1.1 & 2.3',
    startM: 0,
    endM: 48,
    summary: 'Steady alpine headwind tests P-only steady-state sag vs. PI integral memory.'
  },
  {
    zone: 2,
    name: 'FPV Slalom Gates',
    chapter: 'Ch. 2.4',
    startM: 48,
    endM: 96,
    summary: 'Sharp lateral gates expose 1-DOF overshoot vs. 2-DOF setpoint weight β.'
  },
  {
    zone: 3,
    name: 'Crosswind Turbine Fan',
    chapter: 'Ch. 1.2',
    startM: 96,
    endM: 144,
    summary: 'Industrial crosswind blast rewards anemometer feedforward pre-lean.'
  },
  {
    zone: 4,
    name: 'Propwash Hazard Strip',
    chapter: 'Ch. 2.3 & 3.1',
    startM: 144,
    endM: 192,
    summary: 'High-frequency turbulent wake exposes motor/IMU lag walls & thrust ceilings.'
  },
  {
    zone: 5,
    name: 'Banked Hairpin & Finish',
    chapter: 'Ch. 3.2',
    startM: 192,
    endM: 240,
    summary: 'High-curvature turn punishes greedy 10 Hz Euler step sizes unless damped or guarded.'
  }
] as const;

export function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

function finite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

function zoneForProgress(p: number): 1 | 2 | 3 | 4 | 5 {
  if (p < 0.2) return 1;
  if (p < 0.4) return 2;
  if (p < 0.6) return 3;
  if (p < 0.8) return 4;
  return 5;
}

function rawCenterline(p: number): { x: number; y: number; z: number } {
  const cp = clamp(p, 0, 1);
  const x = cp * 240;
  if (cp < 0.2) {
    const u = cp / 0.2;
    return { x, y: 2.0 + 4.5 * u, z: 0 };
  }
  if (cp < 0.4) {
    const u = (cp - 0.2) / 0.2;
    return { x, y: 6.5, z: 7.5 * Math.sin(u * Math.PI * 3) };
  }
  if (cp < 0.6) {
    return { x, y: 6.5, z: 0 };
  }
  if (cp < 0.8) {
    const u = (cp - 0.6) / 0.2;
    return { x, y: 5.5, z: 1.8 * Math.sin(u * Math.PI * 2) };
  }
  const u = (cp - 0.8) / 0.2;
  return {
    x,
    y: 5.5 + 1.5 * Math.sin(u * Math.PI),
    z: 12.0 * Math.sin(u * Math.PI)
  };
}

export function sampleTrackCenterline(progress: number): {
  x: number;
  y: number;
  z: number;
  heading: number;
  curvature: number;
  zone: 1 | 2 | 3 | 4 | 5;
} {
  const p = clamp(progress, 0, 1);
  const eps = 1e-3;
  const pPrev = clamp(p - eps, 0, 1);
  const pNext = clamp(p + eps, 0, 1);
  const a = rawCenterline(pPrev);
  const b = rawCenterline(p);
  const c = rawCenterline(pNext);

  const dx = c.x - a.x;
  const dz = c.z - a.z;
  const heading = finite(Math.atan2(dz, Math.max(1e-6, dx)), 0);

  const ddx = (c.x - 2 * b.x + a.x) / (eps * eps);
  const ddz = (c.z - 2 * b.z + a.z) / (eps * eps);
  const denom = Math.pow(dx * dx + dz * dz + 1e-6, 1.5);
  const curvature = finite(Math.abs(dx * ddz - dz * ddx) / denom, 0);

  return {
    x: finite(b.x, 0),
    y: finite(b.y, 2),
    z: finite(b.z, 0),
    heading,
    curvature,
    zone: zoneForProgress(p)
  };
}

interface DroneSimState {
  player: PlayerRecord;
  progress: number;
  speedMps: number;
  latErr: number;
  latVel: number;
  altErr: number;
  integralErr: number;
  pitch: number;
  roll: number;
  yaw: number;
  lyapunovV: number;
  normalizedV: number;
  maxLyapunovV: number;
  errSum: number;
  errCount: number;
  primaryFailureZone: number | null;
  alert: DroneAlertTag;
  finished: boolean;
  dnf: boolean;
  finishTimeS: number | null;
  trail: Array<[number, number, number]>;
  eulerNodes: Array<[number, number, number]>;
  lastEulerT: number;
  boostTimer: number;
  emittedEvents: Set<string>;
  lyapunovTrace: Array<{ t: number; v: number; vNorm: number; xErr: number; vErr: number }>;
  // Cached constraints
  massKg: number;
  omega0: number;
  lagMargin: number;
  ceilingMargin: number;
  imuNoiseFloor: number;
  algebraicLoopBlocked: boolean;
}

export function simulateRace(
  players: PlayerRecord[],
  weather: WeatherMode,
  seed: number
): RaceSimulationOutput {
  const dt = 1 / 30;
  const maxSteps = 1800; // 60.0 seconds max
  const rng = createRng(seed);
  const windMult = weather === 'GALE_WIND' ? 1.75 : weather === 'TURBULENCE' ? 1.25 : 1.0;
  const turbMult = weather === 'TURBULENCE' ? 1.8 : weather === 'GALE_WIND' ? 1.2 : 1.0;

  const events: RaceEventLog[] = [];
  const frames: DronePoseFrame[][] = [];

  const states: DroneSimState[] = players.map((player) => {
    const c = evaluateBuildConstraints(player.build, player.sponsorBudget);
    const startCenter = sampleTrackCenterline(0);
    return {
      player,
      progress: 0,
      speedMps: 0,
      latErr: 0,
      latVel: 0,
      altErr: 0,
      integralErr: 0,
      pitch: 0,
      roll: 0,
      yaw: startCenter.heading,
      lyapunovV: 0,
      normalizedV: 0,
      maxLyapunovV: 0,
      errSum: 0,
      errCount: 0,
      primaryFailureZone: null,
      alert: c.algebraicLoopBlocked ? 'DNF' : 'NOMINAL',
      finished: false,
      dnf: c.algebraicLoopBlocked,
      finishTimeS: null,
      trail: [[startCenter.x, startCenter.y, startCenter.z]],
      eulerNodes: [],
      lastEulerT: -1,
      boostTimer: 0,
      emittedEvents: new Set<string>(),
      lyapunovTrace: [],
      massKg: c.massKg,
      omega0: c.omega0,
      lagMargin: c.lagMargin,
      ceilingMargin: c.ceilingMargin,
      imuNoiseFloor: c.imuNoiseFloor,
      algebraicLoopBlocked: c.algebraicLoopBlocked
    };
  });

  const emitOnce = (
    st: DroneSimState,
    key: string,
    t: number,
    severity: 'info' | 'warn' | 'danger',
    message: string
  ): void => {
    if (st.emittedEvents.has(key)) return;
    st.emittedEvents.add(key);
    events.push({
      t: Number(t.toFixed(2)),
      playerId: st.player.id,
      username: st.player.username,
      severity,
      message
    });
  };

  for (const st of states) {
    if (st.algebraicLoopBlocked) {
      st.primaryFailureZone = 1;
      emitOnce(
        st,
        'alg-loop',
        0,
        'danger',
        'Zero-Lag ESC created an algebraic loop at t = 0 (DNF).'
      );
    }
  }

  let durationS = 0;

  for (let step = 0; step < maxSteps; step++) {
    const t = step * dt;
    durationS = t;
    let anyActive = false;

    const frameRow: DronePoseFrame[] = [];

    for (let idx = 0; idx < states.length; idx++) {
      const st = states[idx];
      const b = st.player.build;
      const laneOffsetZ = (idx - (states.length - 1) / 2) * 2.35;

      if (!st.finished && !st.dnf) {
        anyActive = true;
        const center = sampleTrackCenterline(st.progress);
        const zone = center.zone;
        const noise = (rng() * 2 - 1) * st.imuNoiseFloor;

        // Base cruise speed (m/s) across chassis + props + loop rate
        let targetSpeed = 6.9;
        if (b.chassis === 'light') targetSpeed += 0.95;
        else if (b.chassis === 'vector') targetSpeed += 0.85;
        else if (b.chassis === 'heavy') targetSpeed -= 0.25;
        else if (b.chassis === 'rigid') targetSpeed += 0.15;

        if (b.thruster === 'turbo') targetSpeed += 0.45;
        if (b.tick === 'greedy') targetSpeed *= 1.15; // Ch. 3.2 greedy speed bonus
        if (b.brain === 'twodof') targetSpeed += 0.35;

        let activeAlert: DroneAlertTag = 'NOMINAL';
        let distForce = 0;
        let refDemand = 0;

        // Zone 1: Headwind Climb (Ch. 1.1 & 2.3)
        if (zone === 1) {
          const headwind = 1.8 * windMult;
          if (b.brain === 'open') {
            targetSpeed *= 0.62;
            distForce += 1.6 * windMult;
          } else if (b.brain === 'p') {
            targetSpeed *= 0.82; // steady-state headwind sag
            st.altErr = clamp(st.altErr + (-0.85 * windMult - st.altErr) * dt * 2.5, -2.5, 2.5);
          } else {
            // PI / 2-DOF eliminates steady-state sag
            targetSpeed *= 1.0 - 0.05 * (headwind - 1.8);
            st.altErr *= Math.exp(-dt * 3.5);
          }
        }

        // Zone 2: FPV Slalom Gates (Ch. 2.4)
        if (zone === 2) {
          const u = (st.progress - 0.2) / 0.2;
          const gateDeriv = Math.cos(u * Math.PI * 3);
          if (b.brain === 'open') {
            refDemand += gateDeriv * 3.8;
          } else if (b.brain === 'twodof') {
            // Setpoint weight beta shapes turn aggression independently of disturbance gain
            const betaFactor = 0.22 + (b.beta / 100) * 0.45;
            refDemand += gateDeriv * betaFactor;
          } else if (b.brain === 'pi' && b.kp > 65) {
            refDemand += gateDeriv * (1.2 + (b.kp - 65) * 0.035);
          } else {
            refDemand += gateDeriv * (b.chassis === 'rigid' ? 1.15 : 0.75);
          }
        }

        // Zone 3: Crosswind Turbine Fan Wall (Ch. 1.2)
        if (zone === 3) {
          const u = (st.progress - 0.4) / 0.2;
          const gustPulse = Math.exp(-Math.pow((u - 0.5) / 0.22, 2));
          const massResist = b.chassis === 'heavy' ? 0.55 : b.chassis === 'light' ? 1.25 : 0.92;
          const rawGust = 7.8 * windMult * gustPulse * massResist;

          if (b.sensor === 'ff') {
            // Stationary cup anemometer on fan wall broadcasts wind ahead -> pre-bank!
            distForce += rawGust * 0.24;
            if (gustPulse > 0.25) {
              activeAlert = 'FEEDFORWARD_ACTIVE';
              emitOnce(st, 'z3-ff', t, 'info', 'Zone 3 anemometer feedforward pre-banked into the crosswind!');
            }
          } else {
            distForce += rawGust;
            if (gustPulse > 0.65 && b.brain === 'open') {
              st.primaryFailureZone ??= 3;
            }
          }
        }

        // Zone 4: Propwash Hazard Strip (Ch. 2.3 & 3.1)
        if (zone === 4) {
          const wake = Math.sin(t * 17.5 + idx) * 2.4 * turbMult;
          distForce += wake;

          if (st.lagMargin < 0.03 && b.brain !== 'open') {
            if (b.logic === 'safety') {
              activeAlert = 'FAILSAFE_ENGAGED';
              targetSpeed *= 0.84;
              distForce += Math.sin(t * 14) * 1.1;
              emitOnce(st, 'z4-fsm', t, 'warn', 'Zone 4 Angle Failsafe FSM throttled gain to arrest propwash wobble!');
            } else {
              activeAlert = 'PROPWASH_OSCILLATION';
              targetSpeed *= 0.72;
              distForce += Math.sin(t * 24) * (6.2 + (0.03 - st.lagMargin) * 28) * turbMult;
              st.primaryFailureZone ??= 4;
              emitOnce(st, 'z4-osc', t, 'danger', 'Zone 4 PROPWASH OSCILLATION — gain outran motor/IMU lag!');
            }
          } else if (st.ceilingMargin < 0.02 && b.brain !== 'open') {
            activeAlert = 'THRUST_SATURATED';
            targetSpeed *= 0.86;
            distForce += wake * 0.7;
            emitOnce(st, 'z4-sat', t, 'warn', 'Zone 4 thrust saturation — 5" props hit thrust ceiling.');
          }
        }

        // Zone 5: Banked Rooftop Hairpin (Ch. 3.2 Discrete Euler Cliff)
        if (zone === 5) {
          if (b.tick === 'greedy') {
            if (t - st.lastEulerT >= 0.099) {
              st.lastEulerT = t;
              st.eulerNodes.push([
                Number(center.x.toFixed(2)),
                Number((center.y + st.altErr).toFixed(2)),
                Number((center.z + laneOffsetZ + st.latErr).toFixed(2))
              ]);
              if (st.eulerNodes.length > 24) st.eulerNodes.shift();
            }
            const riskyEuler = (b.kp > 45 || b.chassis === 'vector') && b.logic !== 'safety';
            if (riskyEuler && st.progress > 0.87) {
              st.dnf = true;
              st.alert = 'EULER_FLYOFF';
              st.primaryFailureZone = 5;
              emitOnce(
                st,
                'z5-euler',
                t,
                'danger',
                'Zone 5 EULER FLY-OFF! 10 Hz step overshot the banked hairpin tangent (DNF).'
              );
            } else if (b.logic === 'safety' && st.progress > 0.84) {
              activeAlert = 'FAILSAFE_ENGAGED';
              emitOnce(st, 'z5-fsm', t, 'info', 'Zone 5 Angle Failsafe caught the 10 Hz Euler step on the rim!');
            }
          }
        }

        // Capped Positive-Feedback Acro Boost (only when no higher-priority fault alert is active)
        if (!st.dnf && b.logic === 'turbo' && (zone === 1 || zone === 3) && st.boostTimer <= 0) {
          st.boostTimer = 1.6;
        }
        if (!st.dnf && st.boostTimer > 0) {
          st.boostTimer = Math.max(0, st.boostTimer - dt);
          targetSpeed *= 1.12;
          if (activeAlert === 'NOMINAL') {
            activeAlert = 'ACRO_BOOST';
          }
        }

        if (!st.dnf) {
          // Closed-loop lateral error dynamics
          const kpEff =
            b.brain === 'open'
              ? 0.2
              : activeAlert === 'FAILSAFE_ENGAGED'
              ? Math.min(b.kp, 42) * 0.14
              : b.kp * 0.16;
          const kiEff = b.brain === 'pi' || b.brain === 'twodof' ? b.ki * 0.045 : 0;
          const dampEff =
            b.brain === 'open'
              ? 0.9
              : b.brain === 'twodof'
              ? 4.6
              : b.chassis === 'rigid'
              ? 4.2
              : 3.4;

          st.integralErr = clamp(st.integralErr + st.latErr * dt, -4, 4);
          const controlForce = -(kpEff * st.latErr + kiEff * st.integralErr + dampEff * st.latVel);
          const rawAccel = (controlForce + distForce + refDemand + noise * 3.5) / Math.max(0.5, st.massKg);
          const maxAccel = st.ceilingMargin < 0.02 ? 18 : 34;
          const accel = clamp(rawAccel, -maxAccel, maxAccel);

          st.latVel = clamp(st.latVel + accel * dt, -14, 14);
          st.latErr = clamp(st.latErr + st.latVel * dt, -9, 9);

          // Speed penalty from large tracking error
          const errDrag = Math.min(0.45, Math.abs(st.latErr) * 0.08);
          const desiredSpeed = clamp(targetSpeed * (1 - errDrag), 1.6, 13.5);
          st.speedMps = clamp(st.speedMps + (desiredSpeed - st.speedMps) * Math.min(1, dt * 4.5), 0.5, 13.5);
          st.progress = clamp(st.progress + (st.speedMps * dt) / 240, 0, 1);

          st.pitch = clamp(-st.speedMps * 0.038, -0.45, 0.25);
          st.roll = clamp(st.latVel * 0.12, -0.65, 0.65);
          st.yaw = center.heading;

          // Lyapunov energy V(x) & dimensionless normalized V_norm (Ch. 3.3 Ex. 3.9–3.10)
          const v = 0.5 * (st.latErr * st.latErr + 0.35 * st.latVel * st.latVel);
          const scaleFactor = Math.max(0.25, st.massKg * (st.omega0 / 9.0));
          st.lyapunovV = finite(v, 0);
          st.normalizedV = finite(v / scaleFactor, 0);
          if (st.lyapunovV > st.maxLyapunovV) st.maxLyapunovV = st.lyapunovV;

          st.errSum += Math.abs(st.latErr);
          st.errCount += 1;
          st.alert = activeAlert;

          if (Math.abs(st.latErr) > 3.2 && st.primaryFailureZone === null) {
            st.primaryFailureZone = zone;
          }

          if (st.progress >= 1) {
            st.progress = 1;
            st.finished = true;
            st.finishTimeS = Number(t.toFixed(2));
            st.alert = 'FINISHED';
            emitOnce(st, 'finish', t, 'info', `Crossed Finish Arch in ${st.finishTimeS.toFixed(2)}s!`);
          }
        }
      }

      const poseCenter = sampleTrackCenterline(st.progress);
      const wx = finite(poseCenter.x, 0);
      const wy = finite(Math.max(0.6, poseCenter.y + st.altErr + (idx % 2) * 0.42 * Math.max(0, 1 - st.progress * 12)), 2);
      const wz = finite(poseCenter.z + laneOffsetZ + st.latErr, 0);

      if (step % 8 === 0) {
        st.lyapunovTrace.push({
          t: Number(t.toFixed(2)),
          v: Number(st.lyapunovV.toFixed(3)),
          vNorm: Number(st.normalizedV.toFixed(3)),
          xErr: Number(st.latErr.toFixed(3)),
          vErr: Number(st.latVel.toFixed(3))
        });
      }

      frameRow.push({
        playerId: st.player.id,
        username: st.player.username,
        color: st.player.color,
        x: Number(wx.toFixed(3)),
        y: Number(wy.toFixed(3)),
        z: Number(wz.toFixed(3)),
        pitch: Number(st.pitch.toFixed(3)),
        roll: Number(st.roll.toFixed(3)),
        yaw: Number(st.yaw.toFixed(3)),
        progress: Number(st.progress.toFixed(4)),
        zone: poseCenter.zone,
        speedMps: Number(st.speedMps.toFixed(2)),
        trackingErrorM: Number(Math.abs(st.latErr).toFixed(3)),
        lyapunovV: Number(st.lyapunovV.toFixed(3)),
        normalizedV: Number(st.normalizedV.toFixed(3)),
        alert: st.alert,
        finished: st.finished,
        dnf: st.dnf,
        finishTimeS: st.finishTimeS,
        trail: st.trail,
        eulerNodes: st.eulerNodes.slice()
      });
    }

    // Project display poses only. The second sweep locks each earlier lane in turn.
    const minClearance = 2.25;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 1; j < frameRow.length; j++) {
        const b = frameRow[j];
        if (b.dnf) continue;
        for (let i = 0; i < j; i++) {
          const a = frameRow[i];
          if (a.dnf) continue;
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const radius2 = minClearance ** 2 - dx * dx;
          if (radius2 <= dy * dy) continue;
          if (pass === 1) {
            b.z = Math.max(b.z, a.z + Math.sqrt(radius2 - dy * dy));
            continue;
          }
          if (radius2 <= dy * dy + dz * dz) continue;
          const lift = dy * (Math.sqrt(radius2) / (Math.hypot(dy, dz) || 1) - 1) * 0.5;
          a.y = Math.max(0.6, a.y - lift);
          b.y = Math.max(0.6, b.y + lift);
          const push = (Math.sqrt(Math.max(0, radius2 - (b.y - a.y) ** 2)) - dz) / 2;
          a.z -= push;
          b.z += push;
        }
      }
    }
    for (const pose of frameRow) {
      const trail = pose.trail;
      if (step % 2 === 0 && !pose.dnf) {
        trail.push([Number(pose.x.toFixed(2)), Number(pose.y.toFixed(2)), Number(pose.z.toFixed(2))]);
        if (trail.length > 36) trail.shift();
      }
      pose.trail = trail.slice();
    }
    frames.push(frameRow);
    if (!anyActive) break;
  }

  const rawInputs: OutcomeRawInput[] = states.map((st) => ({
    player: st.player,
    finished: st.finished,
    dnf: st.dnf,
    finishTimeS: st.finishTimeS,
    avgErrorM: st.errCount > 0 ? st.errSum / st.errCount : 0,
    maxLyapunovV: st.maxLyapunovV,
    primaryFailureZone: st.primaryFailureZone,
    lyapunovTrace: st.lyapunovTrace
  }));

  const { outcomes, awards } = computeRaceOutcomes(rawInputs, weather);

  return {
    seed,
    weather,
    durationS: Number(durationS.toFixed(2)),
    dt,
    frames,
    events,
    outcomes,
    awards
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

export function interpolateRaceFrame(
  frames: DronePoseFrame[][],
  exactIdx: number
): DronePoseFrame[] {
  if (frames.length === 0) return [];
  const clamped = Math.max(0, Math.min(frames.length - 1, exactIdx));
  const lo = Math.floor(clamped);
  const hi = Math.min(frames.length - 1, lo + 1);
  const alpha = clamped - lo;
  const aRow = frames[lo];
  if (alpha < 1e-4 || lo === hi) return aRow;
  const bRow = frames[hi];
  const byId = new Map(bRow.map((d) => [d.playerId, d]));
  return aRow.map((a) => {
    const b = byId.get(a.playerId);
    if (!b || a.dnf || b.dnf) return a;
    const mix = (u: number, v: number) => u + (v - u) * alpha;
    return {
      ...a,
      x: mix(a.x, b.x),
      y: mix(a.y, b.y),
      z: mix(a.z, b.z),
      pitch: lerpAngle(a.pitch, b.pitch, alpha),
      roll: lerpAngle(a.roll, b.roll, alpha),
      yaw: lerpAngle(a.yaw, b.yaw, alpha),
      progress: mix(a.progress, b.progress),
      speedMps: mix(a.speedMps, b.speedMps),
      trackingErrorM: mix(a.trackingErrorM, b.trackingErrorM),
      lyapunovV: mix(a.lyapunovV, b.lyapunovV),
      normalizedV: mix(a.normalizedV, b.normalizedV)
    };
  });
}

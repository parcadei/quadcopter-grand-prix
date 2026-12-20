/**
 * Deterministic 3-Poke Rooftop Bench Dyno & 2D Safe Operating Zone (Uncertainty Lemon Fig. 3.5b).
 * Strictly typed against src/sim/types.ts and src/sim/catalog.ts.
 */

import { evaluateBuildConstraints } from './catalog';
import type { DynoPin, DynoTestId, QuadBuild } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function deterministicNoise(seed: number, index: number): number {
  let x = (seed * 1664525 + index * 1013904223 + 12345) >>> 0;
  x = (x * 1664525 + 1013904223) >>> 0;
  return (x / 0xffffffff) * 2 - 1;
}

export const DYNO_TEST_META: Record<
  DynoTestId,
  { id: DynoTestId; title: string; subtitle: string; freqHz: number; ampLabel: string }
> = {
  step: {
    id: 'step',
    title: 'Step Pitch',
    subtitle: 'Rise time, 2-DOF overshoot & thrust ceiling',
    freqHz: 0.6,
    ampLabel: '+12° step'
  },
  gust: {
    id: 'gust',
    title: 'Wind Gust',
    subtitle: 'Steady-state sag & anemometer feedforward',
    freqHz: 1.1,
    ampLabel: '14 m/s lateral'
  },
  shake: {
    id: 'shake',
    title: 'Fast Shake',
    subtitle: 'High-freq propwash & motor/IMU lag wall',
    freqHz: 6.5,
    ampLabel: '±8° sweep'
  }
};

export function runDynoPoke(
  build: QuadBuild,
  sponsorBudget: number,
  testId: DynoTestId,
  seed = 42
): DynoPin {
  const c = evaluateBuildConstraints(build, sponsorBudget);
  const isDirect = c.algebraicLoopBlocked;
  const isOpen = build.brain === 'open';
  const isP = build.brain === 'p';
  const isPi = build.brain === 'pi' || build.brain === 'twodof';
  const isTwoDof = build.brain === 'twodof';
  const hasFF = build.sensor === 'ff';
  const hasFailsafe = build.logic === 'safety';

  const hitLagBase = !isDirect && !isOpen && c.lagMargin < 0.03;
  const hitCeilBase = !isDirect && !isOpen && c.ceilingMargin < 0.02;

  const samples: Array<{ t: number; nominal: number; real: number }> = [];
  let hitLag = false;
  let hitCeiling = false;
  let sumSq = 0;

  const noiseAmp = c.imuNoiseFloor * 0.14;

  for (let i = 0; i < 60; i++) {
    const t = Number(((i / 59) * 3.0).toFixed(4));
    const noise = deterministicNoise(seed + (testId === 'step' ? 11 : testId === 'gust' ? 23 : 37), i) * noiseAmp;
    let nominal = 0;
    let real = 0;

    if (testId === 'step') {
      const stepT = Math.max(0, t - 0.35);
      nominal = t < 0.35 ? 0 : 1 - Math.exp(-stepT * 4.5);
      if (isDirect) {
        real = 0;
      } else if (isOpen) {
        real = t < 0.35 ? 0 : Math.min(1.4, 0.32 * stepT);
      } else if (isP) {
        real = t < 0.35 ? 0 : 0.78 * (1 - Math.exp(-stepT * (2.5 + build.kp * 0.03)));
      } else if (isPi) {
        const overshootScale = isTwoDof ? 0.06 + (build.beta / 100) * 0.12 : 0.12 + (build.kp / 100) * 0.16;
        const decay = 2.4 + (1 - Math.min(0.8, c.totalLagMs / 90)) * 2.2;
        real =
          t < 0.35
            ? 0
            : 1 - Math.exp(-decay * stepT) * (Math.cos(stepT * 5.2) - overshootScale * Math.sin(stepT * 5.2));
      }
      if (hitCeilBase && !isDirect && !isOpen && real > 0.78) {
        real = 0.78;
        hitCeiling = true;
      }
      real += noise;
    } else if (testId === 'gust') {
      const gustActive = t >= 0.4 && t <= 2.3;
      nominal = 0;
      if (isDirect || t < 0.4) {
        real = 0;
      } else if (isOpen) {
        real = gustActive ? -0.45 * (t - 0.4) : -0.85;
      } else if (isP) {
        real = gustActive ? -0.28 * (1 - Math.exp(-(t - 0.4) * 3.8)) : -0.28 * Math.exp(-(t - 2.3) * 3.5);
      } else if (hasFF) {
        // Feedforward from stationary fan anemometer pre-tilts cleanly before peak gust.
        real = gustActive ? -0.05 * Math.exp(-(t - 0.4) * 4.0) * Math.sin((t - 0.4) * 6.0) : 0;
      } else {
        const kiFactor = 1.6 + (build.ki / 100) * 2.6;
        real = gustActive
          ? -0.22 * Math.exp(-(t - 0.4) * kiFactor) * Math.sin((t - 0.4) * 3.8)
          : 0.04 * Math.exp(-(t - 2.3) * 3.5);
      }
      if (hitCeilBase && !isDirect && !isOpen && Math.abs(real) > 0.16) {
        hitCeiling = true;
        real *= 1.35;
      }
      real += noise;
    } else {
      // Fast Shake: probes the right-side Propwash Lag Wall (Ch. 2.3 & 3.1)
      nominal = 0.25 * Math.sin(2 * Math.PI * 1.6 * t);
      if (isDirect) {
        real = 0;
      } else if (isOpen) {
        real = 0.06 * Math.sin(2 * Math.PI * 1.6 * t) + 0.18 * t;
      } else if (hitLagBase) {
        hitLag = true;
        const grow = hasFailsafe ? 0.35 : 0.85;
        real = nominal + 0.12 * Math.exp(grow * t) * Math.sin(2 * Math.PI * 6.5 * t);
      } else {
        const phaseLag = (c.totalLagMs / 1000) * 2 * Math.PI * 1.6;
        real = 0.25 * Math.sin(2 * Math.PI * 1.6 * t - phaseLag) * 0.96;
      }
      real += noise;
    }

    if (!Number.isFinite(real)) real = 0;
    if (!Number.isFinite(nominal)) nominal = 0;
    samples.push({ t, nominal: Number(nominal.toFixed(4)), real: Number(real.toFixed(4)) });
    const err = real - nominal;
    sumSq += err * err;
  }

  const rmsError = Number(Math.sqrt(sumSq / samples.length).toFixed(4));
  const threshold = testId === 'step' ? 0.24 : testId === 'gust' ? 0.16 : 0.15;
  const pass = !isDirect && !isOpen && !hitLag && !hitCeiling && rmsError <= threshold;

  // Map each poke onto a distinct point in the 2D Uncertainty Lemon (X = Command Speed/Gain, Y = Thrust/Push Force)
  const testXShift = testId === 'step' ? -0.05 : testId === 'gust' ? 0.02 : 0.09;
  const testYShift = testId === 'step' ? 0.08 : testId === 'gust' ? 0.05 : -0.04;
  const x = Number(clamp(c.lemonX + testXShift, 0.08, 0.94).toFixed(3));
  const y = Number(clamp(c.lemonY + testYShift, 0.08, 0.94).toFixed(3));

  let label = 'PASS · Inside Safe Zone';
  let reason = 'Nominal model matches real quad response within tolerance.';
  if (isDirect) {
    label = 'FAIL · Algebraic Loop';
    reason = 'Zero-Lag ESC creates an instantaneous t = 0 deadlock — blocked from flight.';
  } else if (isOpen) {
    label = 'FAIL · Open-Loop Drift';
    reason = 'No feedback loop: disturbances integrate straight into runaway drift.';
  } else if (hitLag) {
    label = 'FAIL · Propwash Lag Wall';
    reason = `Gain outran ${c.totalLagMs} ms motor/IMU lag and excited growing oscillation.`;
  } else if (hitCeiling) {
    label = 'FAIL · Thrust Ceiling Clip';
    reason = `5" props clipped at ${c.thrustCeilingN} N max thrust during peak demand.`;
  } else if (isP && testId === 'gust' && !pass) {
    label = 'FAIL · P-Only Wind Sag';
    reason = 'Proportional-only control leaves a permanent steady-state offset under wind.';
  } else if (!pass) {
    label = 'FAIL · Tracking Deviation';
    reason = `RMS tracking error (${rmsError.toFixed(3)}) exceeded bench tolerance.`;
  }

  return {
    testId,
    x,
    y,
    pass,
    hitLag,
    hitCeiling,
    label,
    reason,
    rmsError,
    samples
  };
}

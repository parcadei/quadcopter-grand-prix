/**
 * Deterministic Fermi scoring, anti-cheese podium awards, and Chapter 1–3 Pit-Stop Autopsy.
 * All types strictly match src/sim/types.ts with zero unsafe casts.
 */

import { RACE_TIME_CUT_S, evaluateBuildConstraints } from './catalog';
import type { PlayerRaceOutcome, PlayerRecord, QuadBuild, WeatherMode } from './types';

export function computeFermiSimplicityBonus(
  spentPoints: number,
  finished: boolean,
  finishTimeS: number | null
): number {
  // Anti-cheese rule: DNF or finishing past the 52.0s time-cut earns 0% simplicity bonus.
  if (!finished || finishTimeS === null || !Number.isFinite(finishTimeS) || finishTimeS > RACE_TIME_CUT_S) {
    return 0;
  }
  return Math.min(28, Math.max(0, Math.round((17 - spentPoints) * 3.5)));
}

export function generateAutopsy(
  build: QuadBuild,
  primaryFailureZone: number | null,
  finished: boolean,
  dnf: boolean,
  weather: WeatherMode
): { headline: string; hint: string } {
  if (build.thruster === 'direct') {
    return {
      headline: 'Algebraic Loop Deadlock (Ch. 3.3)',
      hint: 'Zero-Lag ESC creates an instantaneous t = 0 output-to-input cycle. Swap to 5" Race or 7" Heavy Props.'
    };
  }
  if (finished && !dnf) {
    if (build.sensor === 'ff' && weather === 'GALE_WIND') {
      return {
        headline: 'Clean Finish — Feedforward Beat the Gale',
        hint: 'Pre-banking from the Zone 3 cup anemometer kept lateral error tiny. Can you trim points for Fermi Bonus?'
      };
    }
    return {
      headline: 'Clean Finish Across All 5 Skydeck Zones',
      hint: 'Your flight controller held inside the safe operating zone. Try trimming cost or tuning β for a faster lap.'
    };
  }
  if (primaryFailureZone === 5 || (build.tick === 'greedy' && build.logic !== 'safety')) {
    return {
      headline: 'Zone 5 Hairpin: 10 Hz Euler Tangent Fly-Off (Ch. 3.2)',
      hint: 'Slow 0.1s discrete steps overshot the banked turn. Raise loop rate to 50/500 Hz, lower kp <= 45, or add Angle Failsafe.'
    };
  }
  if (primaryFailureZone === 4) {
    return {
      headline: 'Zone 4 Propwash: Past the Lag Wall (Ch. 2.3 & 3.1)',
      hint: 'Your kp gain outran motor/IMU lag and excited violent wobble. Lower kp, switch to Dual-Gyro, or add Angle Failsafe.'
    };
  }
  if (primaryFailureZone === 3) {
    return {
      headline: 'Zone 3 Fan Wall: Late Reactive Slap (Ch. 1.2)',
      hint: 'Feedback only reacted after the turbine gust pushed your quad off course. Equip Path + Wind Link feedforward or Heavy 7" inertia.'
    };
  }
  if (primaryFailureZone === 2) {
    return {
      headline: 'Zone 2 Slalom: 1-DOF Gate Overshoot (Ch. 2.4)',
      hint: 'High disturbance gain made gate turns overshoot. Switch to 2-DOF Betaflight and lower setpoint weight β.'
    };
  }
  if (primaryFailureZone === 1 || build.brain === 'p' || build.brain === 'open') {
    return {
      headline: 'Zone 1 Headwind: Steady-State Sag (Ch. 2.3)',
      hint: 'Open-loop drifts and P-only control must stay behind target to keep pushing. Upgrade to PI Attitude Core.'
    };
  }
  return {
    headline: dnf ? 'DNF — Left Safe Operating Zone' : 'Heat Incomplete',
    hint: 'Check your 2D Lemon Dyno margins before arming for Heat 2.'
  };
}

export interface OutcomeRawInput {
  player: PlayerRecord;
  finished: boolean;
  dnf: boolean;
  finishTimeS: number | null;
  avgErrorM: number;
  maxLyapunovV: number;
  primaryFailureZone: number | null;
  lyapunovTrace: Array<{ t: number; v: number; vNorm: number; xErr: number; vErr: number }>;
}

export function computeRaceOutcomes(
  inputs: OutcomeRawInput[],
  weather: WeatherMode
): {
  outcomes: PlayerRaceOutcome[];
  awards: {
    fastestLap: PlayerRaceOutcome | null;
    fermiSimplicity: PlayerRaceOutcome | null;
    overallChampion: PlayerRaceOutcome | null;
  };
} {
  const outcomes: PlayerRaceOutcome[] = inputs.map((input) => {
    const { player } = input;
    const summary = evaluateBuildConstraints(player.build, player.sponsorBudget);
    const spentPoints = summary.spentPoints;
    const isFinisher = input.finished && !input.dnf && input.finishTimeS !== null;
    const finishTime = input.finishTimeS ?? 60;
    const safeAvgErr = Number.isFinite(input.avgErrorM) ? Math.max(0, input.avgErrorM) : 0;
    const safeMaxV = Number.isFinite(input.maxLyapunovV) ? Math.max(0, input.maxLyapunovV) : 0;

    const baseScore = isFinisher
      ? Math.max(100, Math.round((70 - finishTime) * 22 - safeAvgErr * 35))
      : Math.max(10, Math.round(80 - safeAvgErr * 10));

    const simplicityBonusPct = computeFermiSimplicityBonus(spentPoints, isFinisher, input.finishTimeS);
    const totalScore = isFinisher
      ? Math.round(baseScore * (1 + simplicityBonusPct / 100))
      : baseScore;
    const autopsy = generateAutopsy(
      player.build,
      input.primaryFailureZone,
      input.finished,
      input.dnf,
      weather
    );

    return {
      playerId: player.id,
      username: player.username,
      color: player.color,
      rank: 0,
      finished: input.finished,
      dnf: input.dnf,
      finishTimeS: input.finishTimeS,
      spentPoints,
      simplicityBonusPct,
      avgErrorM: Number(safeAvgErr.toFixed(3)),
      maxLyapunovV: Number(safeMaxV.toFixed(3)),
      totalScore,
      primaryFailureZone: input.primaryFailureZone,
      autopsyHeadline: autopsy.headline,
      autopsyHint: autopsy.hint,
      lyapunovTrace: input.lyapunovTrace,
      build: player.build
    };
  });

  outcomes.sort((a, b) => {
    const aFin = a.finished && !a.dnf && a.finishTimeS !== null;
    const bFin = b.finished && !b.dnf && b.finishTimeS !== null;
    if (aFin !== bFin) return aFin ? -1 : 1;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (aFin && bFin) {
      const at = a.finishTimeS ?? Number.POSITIVE_INFINITY;
      const bt = b.finishTimeS ?? Number.POSITIVE_INFINITY;
      if (at !== bt) return at - bt;
    }
    return a.playerId.localeCompare(b.playerId);
  });

  outcomes.forEach((o, idx) => {
    o.rank = idx + 1;
  });

  const finishers = outcomes.filter((o) => o.finished && !o.dnf && o.finishTimeS !== null);

  let fastestLap: PlayerRaceOutcome | null = null;
  for (const o of finishers) {
    if (!fastestLap || (o.finishTimeS ?? 999) < (fastestLap.finishTimeS ?? 999)) {
      fastestLap = o;
    }
  }

  let fermiSimplicity: PlayerRaceOutcome | null = null;
  for (const o of finishers) {
    if (o.simplicityBonusPct <= 0 || o.finishTimeS === null || o.finishTimeS > RACE_TIME_CUT_S) {
      continue;
    }
    if (
      !fermiSimplicity ||
      o.simplicityBonusPct > fermiSimplicity.simplicityBonusPct ||
      (o.simplicityBonusPct === fermiSimplicity.simplicityBonusPct &&
        (o.finishTimeS ?? 999) < (fermiSimplicity.finishTimeS ?? 999))
    ) {
      fermiSimplicity = o;
    }
  }

  const overallChampion = outcomes.length > 0 ? outcomes[0] : null;
  return {
    outcomes,
    awards: { fastestLap, fermiSimplicity, overallChampion }
  };
}

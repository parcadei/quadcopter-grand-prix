/**
 * Real-world 6-slot Quadcopter hardware catalog + presets & Fermi constraint evaluator.
 * Every parameter maps 1-to-1 to Chapters 1–3 of Åström & Murray (2nd ed.).
 */

import type {
  BuildConstraintSummary,
  PartSlot,
  QuadBuild,
  ZoneForecast
} from './types';

export const BASE_SPONSOR_BUDGET = 10;
export const MAX_SPONSOR_BUDGET = 18;
export const BASE_DYNO_POKES = 3;
export const RACE_TIME_CUT_S = 52.0;

export const TEAM_COLORS = [
  '#34d399', // emerald
  '#38bdf8', // cyan
  '#f5c26b', // gold
  '#c084fc', // violet
  '#e2e8f0', // ice-white
  '#fb7185', // coral
  '#2dd4bf', // teal
  '#fb923c'  // amber
] as const;

export const DEFAULT_BUILD: QuadBuild = {
  chassis: 'rigid',
  brain: 'pi',
  sensor: 'gyro',
  thruster: 'compact',
  logic: 'safety',
  tick: 'greedy',
  kp: 55,
  ki: 40,
  beta: 50
};

export const PART_SLOTS: readonly PartSlot[] = [
  {
    id: 'chassis',
    title: '1. Airframe & Coupling',
    chapter: 'Ch. 3.1 DAEs',
    options: [
      { id: 'rigid', label: 'Paired-Ch. DAE', cost: 0, short: '−1 state, rock-steady', chapterRef: 'Ch. 3.1 p.79' },
      { id: 'light', label: '5" Carbon FPV', cost: 1, short: 'Fast, wind-prone', chapterRef: 'Ch. 3.1 p.74' },
      { id: 'heavy', label: 'Heavy 7" Cinema', cost: 2, short: 'Shrugs off gusts', chapterRef: 'Ch. 3.1 p.74' },
      { id: 'vector', label: '4-ESC Full Acro', cost: 3, short: 'Razor gates, +state', chapterRef: 'Ch. 3.4 Ex.3.12' }
    ]
  },
  {
    id: 'brain',
    title: '2. Flight Controller',
    chapter: 'Ch. 2.1–2.4',
    options: [
      { id: 'open', label: 'Manual Open-Loop', cost: 0, short: 'Zero stabilization', chapterRef: 'Ch. 1.1 p.13' },
      { id: 'p', label: 'P-Only Stabilizer', cost: 2, short: 'Now only, wind sag', chapterRef: 'Ch. 2.3 p.53' },
      { id: 'pi', label: 'PI Attitude Core', cost: 4, short: 'Zero headwind sag', chapterRef: 'Ch. 2.3 p.54' },
      { id: 'twodof', label: '2-DOF Betaflight', cost: 6, short: 'Wind + razor gates', chapterRef: 'Ch. 2.4 p.59' }
    ]
  },
  {
    id: 'sensor',
    title: '3. IMU & Feedforward',
    chapter: 'Ch. 1.2 & 3.1',
    options: [
      { id: 'budget', label: 'Basic MEMS IMU', cost: 0, short: 'Vibe noise + lag', chapterRef: 'Ch. 3.1 p.80' },
      { id: 'gyro', label: 'Dual-Gyro IMU', cost: 2, short: 'Clean, low lag', chapterRef: 'Ch. 3.1 p.80' },
      { id: 'ff', label: 'Path + Wind Link', cost: 4, short: 'Pre-banks early!', chapterRef: 'Ch. 1.2 p.15' }
    ]
  },
  {
    id: 'thruster',
    title: '4. Motors, ESCs & Props',
    chapter: 'Ch. 2.3 & 3.3',
    options: [
      { id: 'compact', label: '5" Race Props', cost: 1, short: 'Low cap, snappy spin', chapterRef: 'Ch. 3.1 p.80' },
      { id: 'turbo', label: 'Heavy 7" Props', cost: 3, short: 'High cap, motor lag', chapterRef: 'Ch. 2.3 p.56' },
      { id: 'direct', label: 'Zero-Lag ESC', cost: 0, trap: true, short: '0ms? Algebraic Loop!', chapterRef: 'Ch. 3.3 p.97' }
    ]
  },
  {
    id: 'logic',
    title: '5. Flight Mode Logic',
    chapter: 'Ch. 1.7 & 2.6',
    options: [
      { id: 'smooth', label: 'Single Mode', cost: 0, short: 'No mode switch', chapterRef: 'Ch. 1.7 p.32' },
      { id: 'safety', label: 'Angle Failsafe', cost: 2, short: 'FSM tilt/wobble catch', chapterRef: 'Ch. 3.1 p.79' },
      { id: 'turbo', label: 'Acro Boost Latch', cost: 3, short: 'Capped +FB burst', chapterRef: 'Ch. 2.6 p.66' }
    ]
  },
  {
    id: 'tick',
    title: '6. Control Loop Rate',
    chapter: 'Ch. 3.2 Euler',
    options: [
      { id: 'greedy', label: 'Slow 10 Hz (0.1s)', cost: 0, short: '+15% speed, cliff risk', chapterRef: 'Ch. 3.2 p.92' },
      { id: 'balanced', label: 'Standard 50 Hz', cost: 1, short: 'Safe default', chapterRef: 'Ch. 3.2 p.92' },
      { id: 'fine', label: 'Race 500 Hz', cost: 3, short: 'Exact curve hug', chapterRef: 'Ch. 3.2 p.92' }
    ]
  }
] as const;

export const ARCHETYPE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  description: string;
  build: QuadBuild;
}> = [
  {
    id: 'minimalist',
    label: 'Fermi Minimalist (9pt)',
    description: 'Paired-Ch. DAE + PI + Dual-Gyro + 5" Props + Angle Failsafe + 10 Hz speed bonus.',
    build: { ...DEFAULT_BUILD }
  },
  {
    id: 'bruiser',
    label: 'Heavy Torque Bruiser (12pt)',
    description: 'Heavy 7" Cinema + PI + Dual-Gyro + Heavy 7" Props + 50 Hz tuned below propwash.',
    build: {
      chassis: 'heavy',
      brain: 'pi',
      sensor: 'gyro',
      thruster: 'turbo',
      logic: 'smooth',
      tick: 'balanced',
      kp: 45,
      ki: 45,
      beta: 50
    }
  },
  {
    id: 'surgeon',
    label: 'Precision Surgeon (15pt)',
    description: '5" Carbon + 2-DOF + Path/Wind Feedforward + 5" Props + 500 Hz razor lap.',
    build: {
      chassis: 'light',
      brain: 'twodof',
      sensor: 'ff',
      thruster: 'compact',
      logic: 'smooth',
      tick: 'fine',
      kp: 60,
      ki: 50,
      beta: 35
    }
  },
  {
    id: 'glass_cannon',
    label: 'Glass Cannon (14pt · Risk!)',
    description: '4-ESC Acro + PI + Budget IMU + Heavy 7" Props + Acro Boost + high kp (propwash trap!).',
    build: {
      chassis: 'vector',
      brain: 'pi',
      sensor: 'budget',
      thruster: 'turbo',
      logic: 'turbo',
      tick: 'balanced',
      kp: 85,
      ki: 55,
      beta: 70
    }
  }
];

function getOptionCost(slotId: PartSlot['id'], optId: string): number {
  const slot = PART_SLOTS.find((s) => s.id === slotId);
  const opt = slot?.options.find((o) => o.id === optId);
  return opt ? opt.cost : 0;
}

export function sanitizeBuild(raw: Partial<QuadBuild> | undefined): QuadBuild {
  const base = { ...DEFAULT_BUILD };
  if (!raw) return base;
  const valid = <T extends string>(slotId: PartSlot['id'], val: unknown, fallback: T): T => {
    const slot = PART_SLOTS.find((s) => s.id === slotId);
    if (typeof val === 'string' && slot?.options.some((o) => o.id === val)) {
      return val as T;
    }
    return fallback;
  };
  const clampNum = (v: unknown, lo: number, hi: number, fb: number): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fb;
    return Math.min(hi, Math.max(lo, Math.round(v)));
  };
  return {
    chassis: valid('chassis', raw.chassis, base.chassis),
    brain: valid('brain', raw.brain, base.brain),
    sensor: valid('sensor', raw.sensor, base.sensor),
    thruster: valid('thruster', raw.thruster, base.thruster),
    logic: valid('logic', raw.logic, base.logic),
    tick: valid('tick', raw.tick, base.tick),
    kp: clampNum(raw.kp, 10, 100, base.kp),
    ki: clampNum(raw.ki, 0, 100, base.ki),
    beta: clampNum(raw.beta, 0, 100, base.beta)
  };
}

export function evaluateBuildConstraints(
  build: QuadBuild,
  sponsorBudget: number
): BuildConstraintSummary {
  const spentPoints =
    getOptionCost('chassis', build.chassis) +
    getOptionCost('brain', build.brain) +
    getOptionCost('sensor', build.sensor) +
    getOptionCost('thruster', build.thruster) +
    getOptionCost('logic', build.logic) +
    getOptionCost('tick', build.tick);

  const remainingPoints = sponsorBudget - spentPoints;
  const overBudget = remainingPoints < 0;
  const algebraicLoopBlocked = build.thruster === 'direct';
  const daeCollapsed = build.chassis === 'rigid';

  // State count n: base 2 (lateral pos + vel) + coupling states + integral state
  let stateCount = 2;
  if (build.chassis === 'vector') stateCount += 2;
  else if (build.chassis !== 'rigid') stateCount += 1;
  if (build.brain === 'pi' || build.brain === 'twodof') stateCount += 1;

  // Physical mass & natural frequency for scaling (Sec. 3.3 Ex. 3.9–3.10)
  const baseMass =
    build.chassis === 'light'
      ? 0.62
      : build.chassis === 'heavy'
      ? 2.35
      : build.chassis === 'vector'
      ? 0.95
      : 1.05;
  const massKg = Math.max(0.45, baseMass - Math.max(0, remainingPoints) * 0.025);
  const stiffnessK = 45 + build.kp * 0.95;
  const omega0 = Math.sqrt(stiffnessK / massKg);

  // Real-world motor + IMU lag (ms)
  const sensorLagMs = build.sensor === 'budget' ? 28 : build.sensor === 'gyro' ? 8 : 11;
  const motorLagMs = build.thruster === 'turbo' ? 42 : build.thruster === 'compact' ? 14 : 0;
  const totalLagMs = sensorLagMs + motorLagMs;

  const thrustCeilingN = build.thruster === 'turbo' ? 38 : 22;
  const imuNoiseFloor = build.sensor === 'budget' ? 0.22 : 0.06;

  // Normalized 2D Uncertainty Lemon coordinates (0..1)
  const lemonLagWallX = Math.max(0.42, Math.min(0.92, 0.96 - totalLagMs / 135));
  const lemonCeilY = build.thruster === 'turbo' ? 0.88 : 0.68;
  const lemonFloorY = build.sensor === 'budget' ? 0.24 : 0.12;

  const effGain = build.brain === 'open' ? 10 : build.kp + (build.logic === 'turbo' ? 12 : 0);
  const lemonX = Math.min(0.96, Math.max(0.12, 0.14 + effGain * 0.008));
  const lemonY = Math.min(
    0.95,
    Math.max(0.1, 0.34 + (effGain * (build.thruster === 'compact' ? 0.0044 : 0.0026)))
  );

  const lagMargin = build.brain === 'open' ? 1 : lemonLagWallX - lemonX;
  const ceilingMargin = lemonCeilY - lemonY;

  const hitLag = !algebraicLoopBlocked && build.brain !== 'open' && lagMargin < 0.03;
  const hitCeil = !algebraicLoopBlocked && ceilingMargin < 0.02;
  const hitFloor = build.sensor === 'budget' && effGain < 32;

  let statusTag: BuildConstraintSummary['statusTag'] = 'SAFE';
  let statusText = 'SAFE INSIDE LEMON — Nominal model holds';
  if (algebraicLoopBlocked) {
    statusTag = 'ALGEBRAIC_LOOP';
    statusText = 'ALGEBRAIC LOOP BLOCKED (Ch. 3.3): Zero-Lag ESC creates t = 0 deadlock!';
  } else if (overBudget) {
    statusTag = 'OVER_BUDGET';
    statusText = `FERMI BUDGET EXCEEDED (${spentPoints}/${sponsorBudget} pts)`;
  } else if (hitLag) {
    statusTag = 'LAG_WALL';
    statusText = 'PROPWASH LAG WALL — Gain outruns motor/IMU lag!';
  } else if (hitCeil) {
    statusTag = 'CEILING_WARN';
    statusText = 'THRUST SATURATION — 5" props near ceiling clip';
  } else if (hitFloor) {
    statusTag = 'FLOOR_WARN';
    statusText = 'IMU VIBRATION FLOOR — Low-gain MEMS jitter';
  }

  const z1: ZoneForecast =
    build.brain === 'open'
      ? { zone: 1, name: 'Z1 Headwind', level: 'bad', verdict: 'Drifts off' }
      : build.brain === 'p'
      ? { zone: 1, name: 'Z1 Headwind', level: 'warn', verdict: 'Sags behind' }
      : { zone: 1, name: 'Z1 Headwind', level: 'good', verdict: 'Zero gap' };

  const z2: ZoneForecast =
    build.brain === 'open'
      ? { zone: 2, name: 'Z2 FPV Gates', level: 'bad', verdict: 'Misses gates' }
      : build.brain === 'twodof' && build.chassis !== 'rigid'
      ? { zone: 2, name: 'Z2 FPV Gates', level: 'good', verdict: 'Razor clean' }
      : build.brain === 'pi' && build.kp > 65
      ? { zone: 2, name: 'Z2 FPV Gates', level: 'warn', verdict: 'Overshoots' }
      : build.logic === 'turbo'
      ? { zone: 2, name: 'Z2 FPV Gates', level: 'warn', verdict: 'Boost drift' }
      : build.chassis === 'rigid'
      ? { zone: 2, name: 'Z2 FPV Gates', level: 'warn', verdict: 'Wide arc' }
      : { zone: 2, name: 'Z2 FPV Gates', level: 'good', verdict: 'Clean' };

  const z3: ZoneForecast =
    build.sensor === 'ff'
      ? { zone: 3, name: 'Z3 Fan Wall', level: 'good', verdict: 'Pre-leans!' }
      : build.chassis === 'heavy'
      ? { zone: 3, name: 'Z3 Fan Wall', level: 'good', verdict: 'Shrugs off' }
      : build.brain === 'open'
      ? { zone: 3, name: 'Z3 Fan Wall', level: 'bad', verdict: 'Blown off' }
      : { zone: 3, name: 'Z3 Fan Wall', level: 'warn', verdict: 'Late slap' };

  const z4: ZoneForecast = algebraicLoopBlocked
    ? { zone: 4, name: 'Z4 Propwash', level: 'bad', verdict: 'Locked out' }
    : hitLag && build.logic === 'safety'
    ? { zone: 4, name: 'Z4 Propwash', level: 'warn', verdict: 'FSM saves' }
    : hitLag
    ? { zone: 4, name: 'Z4 Propwash', level: 'bad', verdict: 'Violent shake' }
    : hitCeil
    ? { zone: 4, name: 'Z4 Propwash', level: 'warn', verdict: 'Clips thrust' }
    : { zone: 4, name: 'Z4 Propwash', level: 'good', verdict: 'Smooth' };

  const z5: ZoneForecast = algebraicLoopBlocked
    ? { zone: 5, name: 'Z5 Hairpin', level: 'bad', verdict: 'Locked out' }
    : build.tick === 'greedy' && build.logic === 'safety'
    ? { zone: 5, name: 'Z5 Hairpin', level: 'good', verdict: '+15% & safe!' }
    : build.tick === 'greedy' && (build.kp > 45 || build.chassis === 'vector')
    ? { zone: 5, name: 'Z5 Hairpin', level: 'bad', verdict: 'FLIES OFF!' }
    : build.tick === 'greedy'
    ? { zone: 5, name: 'Z5 Hairpin', level: 'warn', verdict: 'Skims rim' }
    : { zone: 5, name: 'Z5 Hairpin', level: 'good', verdict: 'Hugs curve' };

  return {
    spentPoints,
    remainingPoints,
    overBudget,
    stateCount,
    daeCollapsed,
    algebraicLoopBlocked,
    thrustCeilingN,
    imuNoiseFloor,
    totalLagMs,
    lagMargin,
    ceilingMargin,
    lemonX,
    lemonY,
    lemonLagWallX,
    lemonCeilY,
    lemonFloorY,
    omega0,
    massKg,
    canArm: !overBudget && !algebraicLoopBlocked,
    statusTag,
    statusText,
    zoneForecast: [z1, z2, z3, z4, z5]
  };
}

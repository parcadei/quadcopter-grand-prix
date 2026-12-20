/**
 * Shared immutable TypeScript contracts for Quadcopter Grand Prix (Chapters 1–3).
 * Single source of truth across Track A (QNX WebGL2 3D Engine), Track B (Deterministic Sim),
 * Track C (7-Lesson Bootstrap Curriculum), and Track D (Vercel /gm & /play Multiplayer).
 */

export type ChassisId = 'rigid' | 'light' | 'heavy' | 'vector';
export type BrainId = 'open' | 'p' | 'pi' | 'twodof';
export type SensorId = 'budget' | 'gyro' | 'ff';
export type ThrusterId = 'compact' | 'turbo' | 'direct';
export type ModeLogicId = 'smooth' | 'safety' | 'turbo';
export type LoopRateId = 'greedy' | 'balanced' | 'fine';

export type WeatherMode = 'CALM' | 'GALE_WIND' | 'TURBULENCE';
export type RoomPhase =
  | 'LOBBY'
  | 'RECAP_QUIZ'
  | 'GARAGE_DYNO'
  | 'RACE_HEAT'
  | 'ABSTRACTION_REPLAY'
  | 'PODIUM';

export type DynoTestId = 'step' | 'gust' | 'shake';

export interface QuadBuild {
  chassis: ChassisId;
  brain: BrainId;
  sensor: SensorId;
  thruster: ThrusterId;
  logic: ModeLogicId;
  tick: LoopRateId;
  /** Proportional gain 10..100 */
  kp: number;
  /** Integral trim 0..100 */
  ki: number;
  /** 2-DOF setpoint weight 0..100 (active when brain === 'twodof') */
  beta: number;
}

export interface PartOption<T extends string = string> {
  id: T;
  label: string;
  cost: number;
  short: string;
  chapterRef: string;
  trap?: boolean;
}

export interface PartSlot<T extends string = string> {
  id: keyof Pick<QuadBuild, 'chassis' | 'brain' | 'sensor' | 'thruster' | 'logic' | 'tick'>;
  title: string;
  chapter: string;
  options: PartOption<T>[];
}

export interface BuildConstraintSummary {
  spentPoints: number;
  remainingPoints: number;
  overBudget: boolean;
  stateCount: number;
  daeCollapsed: boolean;
  algebraicLoopBlocked: boolean;
  /** Physical limits inside the 2D Uncertainty Lemon (Fig. 3.5b) */
  thrustCeilingN: number;
  imuNoiseFloor: number;
  totalLagMs: number;
  /** 0..1 normalized operating margin; < 0 means past Lag Wall */
  lagMargin: number;
  /** 0..1 normalized ceiling margin; < 0 means saturated */
  ceilingMargin: number;
  /** Operating point inside [0..1] × [0..1] 2D Lemon space */
  lemonX: number;
  lemonY: number;
  lemonLagWallX: number;
  lemonCeilY: number;
  lemonFloorY: number;
  /** Dimensionless natural frequency rad/s for Screen 4 Normalize Scale */
  omega0: number;
  massKg: number;
  canArm: boolean;
  statusTag: 'SAFE' | 'CEILING_WARN' | 'FLOOR_WARN' | 'LAG_WALL' | 'ALGEBRAIC_LOOP' | 'OVER_BUDGET';
  statusText: string;
  zoneForecast: [ZoneForecast, ZoneForecast, ZoneForecast, ZoneForecast, ZoneForecast];
}

export interface ZoneForecast {
  zone: 1 | 2 | 3 | 4 | 5;
  name: string;
  level: 'good' | 'warn' | 'bad';
  verdict: string;
}

export interface DynoPin {
  testId: DynoTestId;
  x: number; // 0..1 frequency/speed axis
  y: number; // 0..1 thrust/amplitude axis (1 = top)
  pass: boolean;
  hitLag: boolean;
  hitCeiling: boolean;
  label: string;
  reason: string;
  rmsError: number;
  /** Paired time-series samples for oscilloscope plot */
  samples: Array<{ t: number; nominal: number; real: number }>;
}

export type DroneAlertTag =
  | 'NOMINAL'
  | 'FEEDFORWARD_ACTIVE'
  | 'THRUST_SATURATED'
  | 'PROPWASH_OSCILLATION'
  | 'FAILSAFE_ENGAGED'
  | 'ACRO_BOOST'
  | 'EULER_FLYOFF'
  | 'FINISHED'
  | 'DNF';

export interface DronePoseFrame {
  playerId: string;
  username: string;
  color: string;
  /** World coordinates along the 5-zone Skydeck course (meters) */
  x: number;
  y: number;
  z: number;
  pitch: number;
  roll: number;
  yaw: number;
  progress: number; // 0..1 along full track
  zone: 1 | 2 | 3 | 4 | 5;
  speedMps: number;
  trackingErrorM: number;
  lyapunovV: number;
  normalizedV: number;
  alert: DroneAlertTag;
  finished: boolean;
  dnf: boolean;
  finishTimeS: number | null;
  /** Recent trail points in world coords */
  trail: Array<[number, number, number]>;
  /** Euler discrete node markers for Zone 5 visual */
  eulerNodes: Array<[number, number, number]>;
}

export interface RaceEventLog {
  t: number;
  playerId: string;
  username: string;
  severity: 'info' | 'warn' | 'danger';
  message: string;
}

export interface PlayerRaceOutcome {
  playerId: string;
  username: string;
  color: string;
  rank: number;
  finished: boolean;
  dnf: boolean;
  finishTimeS: number | null;
  spentPoints: number;
  simplicityBonusPct: number;
  avgErrorM: number;
  maxLyapunovV: number;
  totalScore: number;
  primaryFailureZone: number | null;
  autopsyHeadline: string;
  autopsyHint: string;
  lyapunovTrace: Array<{ t: number; v: number; vNorm: number; xErr: number; vErr: number }>;
  build: QuadBuild;
}

export interface RaceSimulationOutput {
  seed: number;
  weather: WeatherMode;
  durationS: number;
  dt: number;
  frames: DronePoseFrame[][];
  events: RaceEventLog[];
  outcomes: PlayerRaceOutcome[];
  awards: {
    fastestLap: PlayerRaceOutcome | null;
    fermiSimplicity: PlayerRaceOutcome | null;
    overallChampion: PlayerRaceOutcome | null;
  };
}

export interface PlayerRecord {
  id: string;
  username: string;
  color: string;
  joinedAt: number;
  /** Quiz answers keyed by lesson index 0..7 */
  quizAnswers: Record<number, string>;
  sponsorBudget: number; // 10 base + up to 7 right answers
  dynoPokesLeft: number;
  dynoPins: DynoPin[];
  build: QuadBuild;
  armed: boolean;
}

export interface RoomState {
  code: string;
  createdAt: number;
  updatedAt: number;
  phase: RoomPhase;
  heat: 1 | 2;
  weather: WeatherMode;
  lessonIndex: number; // 0..7
  lessonSubBeat?: number;
  lessonRung: 0 | 1 | 2 | 3;
  lessonAltView?: boolean;
  lessonFastTrack: boolean;
  lessonRevealed: boolean;
  raceSeed: number;
  raceStartedAt: number | null;
  replayPair: [string, string] | null;
  replayNormalized: boolean;
  players: Record<string, PlayerRecord>;
}

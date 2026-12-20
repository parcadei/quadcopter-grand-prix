import { describe, expect, it } from 'vitest';
import {
  ARCHETYPE_PRESETS,
  DEFAULT_BUILD,
  MAX_SPONSOR_BUDGET,
  RACE_TIME_CUT_S,
  evaluateBuildConstraints
} from '../src/sim/catalog';
import { runDynoPoke } from '../src/sim/dyno';
import { TRACK_ZONES, createRng, sampleTrackCenterline, simulateRace } from '../src/sim/physics';
import { computeFermiSimplicityBonus } from '../src/sim/scoring';
import type { PlayerRecord, QuadBuild } from '../src/sim/types';

function makePlayer(id: string, username: string, build: QuadBuild, sponsorBudget = MAX_SPONSOR_BUDGET): PlayerRecord {
  return {
    id,
    username,
    color: '#34d399',
    joinedAt: 1000,
    quizAnswers: {},
    sponsorBudget,
    dynoPokesLeft: 3,
    dynoPins: [],
    build,
    armed: true
  };
}

function presetBuild(id: string): QuadBuild {
  const found = ARCHETYPE_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`Missing preset ${id}`);
  return { ...found.build };
}

function assertAllFinite(value: unknown): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value)).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) assertAllFinite(item);
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) assertAllFinite(v);
  }
}

describe('Quadcopter Grand Prix — Deterministic Ch. 1–3 Physics & Dyno', () => {
  it('createRng produces identical sequences for identical seeds', () => {
    const a = createRng(1337);
    const b = createRng(1337);
    const c = createRng(7331);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    const seqC = Array.from({ length: 10 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
  });

  it('TRACK_ZONES covers 0..240m contiguously and centerline is finite', () => {
    expect(TRACK_ZONES).toHaveLength(5);
    expect(TRACK_ZONES[0].startM).toBe(0);
    expect(TRACK_ZONES[4].endM).toBe(240);
    for (let i = 0; i <= 20; i++) {
      const s = sampleTrackCenterline(i / 20);
      assertAllFinite(s);
    }
  });

  it('simulateRace is byte-deterministic for identical inputs', () => {
    const players = ARCHETYPE_PRESETS.map((p, idx) => makePlayer(`p${idx}`, p.id, p.build));
    const r1 = simulateRace(players, 'CALM', 2026);
    const r2 = simulateRace(players, 'CALM', 2026);
    expect(r1).toEqual(r2);
    expect(r1.frames.length).toBeGreaterThan(30);
    expect(r1.frames[0]).toHaveLength(4);
  });

  it('produces strictly finite floats across frames, outcomes, and dyno samples', () => {
    const players = [
      makePlayer('min', 'Minimalist', presetBuild('minimalist')),
      makePlayer('glass', 'GlassCannon', presetBuild('glass_cannon')),
      makePlayer('alg', 'AlgebraicTrap', { ...DEFAULT_BUILD, thruster: 'direct' })
    ];
    const sim = simulateRace(players, 'TURBULENCE', 99);
    assertAllFinite(sim.outcomes);
    for (const row of sim.frames) {
      for (const [i, a] of row.entries()) {
        for (const b of row.slice(i + 1)) {
          if (!a.dnf && !b.dnf)
            expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThanOrEqual(2.25 - 1e-9);
        }
      }
    }
    assertAllFinite(sim.frames[0]);
    assertAllFinite(sim.frames[sim.frames.length - 1]);

    for (const testId of ['step', 'gust', 'shake'] as const) {
      assertAllFinite(runDynoPoke(presetBuild('minimalist'), 14, testId, 42));
      assertAllFinite(runDynoPoke(presetBuild('glass_cannon'), 14, testId, 42));
    }
  });

  it('archetype Pareto physics: minimalist & surgeon finish cleanly, glass_cannon triggers PROPWASH_OSCILLATION, direct DNFs at t=0', () => {
    const players = [
      makePlayer('min', 'Minimalist', presetBuild('minimalist')),
      makePlayer('surg', 'Surgeon', presetBuild('surgeon')),
      makePlayer('glass', 'GlassCannon', presetBuild('glass_cannon')),
      makePlayer('direct', 'DirectTrap', { ...DEFAULT_BUILD, thruster: 'direct' })
    ];
    const sim = simulateRace(players, 'CALM', 42);
    const byId = new Map(sim.outcomes.map((o) => [o.playerId, o]));

    expect(byId.get('min')?.finished).toBe(true);
    expect((byId.get('min')?.finishTimeS ?? 99)).toBeLessThan(45);
    expect(byId.get('surg')?.finished).toBe(true);
    expect((byId.get('surg')?.finishTimeS ?? 99)).toBeLessThan(45);
    expect(byId.get('direct')?.dnf).toBe(true);
    expect(byId.get('direct')?.finished).toBe(false);

    const glassAlerts = new Set(
      sim.frames.flatMap((row) => row.filter((f) => f.playerId === 'glass').map((f) => f.alert))
    );
    expect(glassAlerts.has('PROPWASH_OSCILLATION')).toBe(true);
  });

  it('feedforward strictly reduces Zone 3 lateral crosswind error under GALE_WIND', () => {
    const gyroBuild: QuadBuild = { ...presetBuild('surgeon'), sensor: 'gyro' };
    const ffBuild: QuadBuild = { ...presetBuild('surgeon'), sensor: 'ff' };
    const sim = simulateRace(
      [makePlayer('gyro', 'Gyro', gyroBuild), makePlayer('ff', 'Feedforward', ffBuild)],
      'GALE_WIND',
      777
    );
    const z3Err = (pid: string): number => {
      const vals = sim.frames
        .flatMap((row) => row.filter((f) => f.playerId === pid && f.zone === 3))
        .map((f) => f.trackingErrorM);
      return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
    };
    expect(z3Err('ff')).toBeLessThan(z3Err('gyro') * 0.6);
  });

  it('enforces anti-cheese Fermi simplicity bonus rules (0 on DNF or > 52s)', () => {
    expect(computeFermiSimplicityBonus(9, false, null)).toBe(0);
    expect(computeFermiSimplicityBonus(9, true, RACE_TIME_CUT_S + 3)).toBe(0);
    expect(computeFermiSimplicityBonus(9, true, 36.5)).toBeGreaterThan(0);
  });

  it('metamorphic: raising kp monotonically shifts lemonX rightward', () => {
    const low = evaluateBuildConstraints({ ...DEFAULT_BUILD, kp: 20 }, 15);
    const mid = evaluateBuildConstraints({ ...DEFAULT_BUILD, kp: 55 }, 15);
    const high = evaluateBuildConstraints({ ...DEFAULT_BUILD, kp: 90 }, 15);
    expect(mid.lemonX).toBeGreaterThan(low.lemonX);
    expect(high.lemonX).toBeGreaterThan(mid.lemonX);
  });

  it('runDynoPoke is deterministic and passes minimalist while failing glass_cannon and direct on shake', () => {
    const m1 = runDynoPoke(presetBuild('minimalist'), 14, 'shake', 42);
    const m2 = runDynoPoke(presetBuild('minimalist'), 14, 'shake', 42);
    expect(m1).toEqual(m2);
    expect(m1.pass).toBe(true);

    const glass = runDynoPoke(presetBuild('glass_cannon'), 14, 'shake', 42);
    expect(glass.pass).toBe(false);
    expect(glass.hitLag).toBe(true);

    const direct = runDynoPoke({ ...DEFAULT_BUILD, thruster: 'direct' }, 14, 'step', 42);
    expect(direct.pass).toBe(false);

    // Regression: Wind Gust before t=0.4s must stay near 0 (no exp(+8) spike)
    const gust = runDynoPoke(presetBuild('minimalist'), 14, 'gust', 42);
    expect(Math.abs(gust.samples[0].real)).toBeLessThan(0.1);
    expect(gust.rmsError).toBeLessThan(0.2);
    expect(gust.pass).toBe(true);
  });
});

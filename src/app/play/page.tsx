'use client';

/**
 * Player Mobile & Laptop Engineer View (/play):
 * Join -> Synced 8-Lesson Recap -> Hardware, tune, dyno and arm ->
 * LIVE 60fps 3D Race Chase Cam (MY QUAD | WIDE) -> Race review & Podium.
 */

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClosedLoopStrip, labelFor, partLabel } from '@/components/ClosedLoopStrip';
import { TuneStepResponse } from '@/components/TuneStepResponse';
import { DynoLemonChart } from '@/components/DynoLemonChart';
import { QuadCanvas, tabKeys, buildStatus, displayTag, FlightStatus } from '@/components/QuadCanvas';
import { BookIdeaStage, visualLabels } from '@/components/BookIdeaStage';
import { BookCapstone } from '@/components/BookCapstone';
import { EquationAnatomy } from '@/components/EquationAnatomy';
import { LESSONS } from '@/curriculum/lessons';
import {
  MAX_SPONSOR_BUDGET,
  ARCHETYPE_PRESETS,
  DEFAULT_BUILD,
  PART_SLOTS,
  TEAM_COLORS,
  evaluateBuildConstraints
} from '@/sim/catalog';
import { DYNO_TEST_META } from '@/sim/dyno';
import { TRACK_ZONES, interpolateRaceFrame, simulateRace } from '@/sim/physics';
import type { DronePoseFrame, DynoTestId, QuadBuild, RoomState } from '@/sim/types';

const STORAGE_KEY = 'qgp_player_session_v1';

const forecastFix: Record<string, string> = {
  'Drifts off': 'pick PI',
  'Sags behind': 'pick PI',
  'Misses gates': 'pick 2-DOF',
  Overshoots: 'lower P / 2-DOF',
  'Boost drift': 'Single Mode',
  'Wide arc': 'lighter frame',
  'Blown off': 'pick PI',
  'Late slap': 'Wind Link',
  'Locked out': '5″ props',
  'FSM saves': 'lower P / lag',
  'Violent shake': 'lower P / lag',
  'Clips thrust': 'lower P',
  'FLIES OFF!': '500 Hz clock',
  'Skims rim': '500 Hz clock'
};

function PlayInner(): React.ReactElement {
  const params = useSearchParams();
  const urlCode = (params.get('code') || '').toUpperCase();

  const [codeInput, setCodeInput] = useState(urlCode);
  const [usernameInput, setUsernameInput] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>(TEAM_COLORS[0]);
  const [roomCode, setRoomCode] = useState<string>('');
  const [playerId, setPlayerId] = useState<string>('');
  const [explodedView, setExplodedView] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Garage & Dyno local state
  const [slotIndex, setSlotIndex] = useState(0);
  const slot = PART_SLOTS[slotIndex];
  const slotNames = ['Airframe', 'Controller', 'Sensor', 'Motors', 'Mode', 'Clock'];
  const slotHints = [
    'Airframe: lighter frames turn faster; heavier frames shrug off wind. Rigid arms lock parts together (fewer states).',
    'Controller: decides how hard motors push back against tilt and headwind.',
    'Sensor (IMU = motion sensor, the drone’s inner ear): cleaner sensors cut vibration static and delay.',
    'Motors & ESC (motor speed controller): smaller props react faster; larger props lift more with extra spin-up lag.',
    'Mode switch: stay smooth, add a tilt failsafe latch, or boost through turns.',
    'Loop clock: how often the flight computer updates. Faster ticks hug tight curves without Euler overshoot.'
  ];

  const [step, setStep] = useState(0);
  const [presets, setPresets] = useState(false);
  const [chart, setChart] = useState(false);
  const [flow, setFlow] = useState(false);
  const [showCapstone, setShowCapstone] = useState(false);
  useEffect(() => setShowCapstone(false), [room?.phase]);
  const [draftBuild, setDraftBuild] = useState<QuadBuild>({ ...DEFAULT_BUILD });
  const [buildDirty, setBuildDirty] = useState(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const revision = useRef(0);
  useEffect(() => () => window.clearTimeout(saveTimer.current), [roomCode, playerId]);
  const [dynoRunId, setDynoRunId] = useState(0);
  const [activeDynoTest, setActiveDynoTest] = useState<DynoTestId | null>(null);
  const [dynoProgress, setDynoProgress] = useState(0);
  const [peek3d, setPeek3d] = useState(false);
  useEffect(() => setPeek3d(false), [room?.lessonIndex, room?.lessonRung, room?.lessonRevealed]);
  const [choice, setChoice] = useState<{ lesson: number; id: 'A' | 'B' | 'C' } | null>(null);
  // Live 3D race playback state
  const [camMode, setCamMode] = useState<'chase' | 'broadcast'>('chase');
  const [frameIdx, setFrameIdx] = useState(0);

  // Restore session if returning to same room
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { code?: string; playerId?: string };
      if (saved.code && saved.playerId && (!urlCode || saved.code === urlCode)) {
        setRoomCode(saved.code);
        setPlayerId(saved.playerId);
      }
    } catch {
      // Ignore storage access failures
    }
  }, [urlCode]);

  // Poll room state once joined
  useEffect(() => {
    if (!roomCode) return;
    let active = true;
    const fetchRoom = async (): Promise<void> => {
      try {
        const res = await fetch(`/api/rooms/${roomCode}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { room: RoomState };
        if (active && data.room) {
          setRoom(data.room);
          const meNow = data.room.players[playerId];
          if (meNow && !buildDirty) {
            setDraftBuild(meNow.build);
          }
        }
      } catch {
        // Retry next tick
      }
    };
    void fetchRoom();
    const timer = window.setInterval(fetchRoom, 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [roomCode, playerId, buildDirty]);

  // Animate 3D bench dyno poke response
  useEffect(() => {
    if (!activeDynoTest) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number): void => {
      const p = Math.min(1, (now - t0) / 2600);
      setDynoProgress(p);
      if (p < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeDynoTest, dynoRunId]);

  const playersList = useMemo(() => (room ? Object.values(room.players) : []), [room]);
  const me = room && playerId ? (room.players[playerId] ?? null) : null;

  const raceSignature = useMemo(() => JSON.stringify([
    room?.phase, room?.heat, room?.raceSeed, room?.weather,
    [...playersList]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, username, color, build, sponsorBudget }) => [id, username, color, build, sponsorBudget])
  ]), [room, playersList]);

  const raceSim = useMemo(() => {
    if (!room || playersList.length === 0) return null;
    if (room.phase !== 'RACE_HEAT' && room.phase !== 'ABSTRACTION_REPLAY' && room.phase !== 'PODIUM') {
      return null;
    }
    return simulateRace(playersList, room.weather, room.raceSeed);
  }, [raceSignature]);

  // Synced 60fps local playback for /play Chase Cam during RACE_HEAT
  useEffect(() => {
    if (room?.phase !== 'RACE_HEAT' || !raceSim) return;
    setFrameIdx(0);
    let raf = 0;
    const startMs = room.raceStartedAt ?? Date.now();
    const tick = (): void => {
      const elapsedS = Math.max(0, (Date.now() - startMs) / 1000);
      const targetIdx = Math.min(raceSim.frames.length - 1, elapsedS / raceSim.dt);
      setFrameIdx(targetIdx);
      if (targetIdx < raceSim.frames.length - 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room?.phase, room?.raceSeed, room?.raceStartedAt, raceSim]);

  const joinExistingRoom = async (targetCode: string, callsign: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const cleanedCode = targetCode.trim().toUpperCase();
      const res = await fetch(`/api/rooms/${cleanedCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: callsign, color: selectedColor })
      });
      const data = (await res.json()) as {
        room?: RoomState;
        player?: { id: string; build: QuadBuild };
        error?: string;
      };
      if (!res.ok || !data.room || !data.player) {
        throw new Error(data.error || 'Could not join room');
      }
      setRoom(data.room);
      setRoomCode(data.room.code);
      setPlayerId(data.player.id);
      setDraftBuild(data.player.build);
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ code: data.room.code, playerId: data.player.id })
      );
      window.history.replaceState(null, '', `/play?code=${data.room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Join failed');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    void joinExistingRoom(codeInput, usernameInput);
  };

  const handleSoloPractice = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const createRes = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedBots: true })
      });
      const created = (await createRes.json()) as { room?: RoomState; error?: string };
      if (!createRes.ok || !created.room) throw new Error(created.error || 'Failed to start solo room');
      await fetch(`/api/rooms/${created.room.code}/gm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'setPhase', phase: 'GARAGE_DYNO' })
      });
      await joinExistingRoom(created.room.code, usernameInput.trim() || 'Engineer1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Solo room error');
      setBusy(false);
    }
  };

  const saveBuild = useCallback(
    async (nextBuild: QuadBuild, armed?: boolean): Promise<boolean> => {
      window.clearTimeout(saveTimer.current);
      const version = ++revision.current;
      if (!roomCode || !playerId) return false;
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(`/api/rooms/${roomCode}/build`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId, build: nextBuild, armed })
        });
        const data = (await res.json()) as {
          room?: RoomState;
          armedRejectedReason?: string;
          error?: string;
        };
        if (version !== revision.current) return false;
        if (!data.room || (!res.ok && !data.armedRejectedReason))
          throw new Error(data.error || 'Build update failed');
        setRoom(data.room);
        setBuildDirty(false);
        if (data.armedRejectedReason) {
          setNotice('Quad disarmed');
        } else if (armed === true) {
          setNotice('✓ Quad armed');
        } else {
          setNotice(armed === false ? 'Quad disarmed' : 'Build saved');
        }
        return true;
      } catch (err) {
        if (version === revision.current) setError(err instanceof Error ? err.message : 'Build update failed');
        return false;
      }
    },
    [roomCode, playerId]
  );

  const handleQuizPick = async (optionId: 'A' | 'B' | 'C'): Promise<void> => {
    if (!room || !me) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/rooms/${room.code}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: me.id,
          lessonIndex: room.lessonIndex,
          optionId
        })
      });
      const data = (await res.json()) as {
        room?: RoomState;
        error?: string;
      };
      if (!res.ok || !data.room) throw new Error(data.error || 'Quiz submit failed');
      setRoom(data.room);
      setChoice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz error');
    } finally {
      setBusy(false);
    }
  };

  const handleDynoPoke = async (testId: DynoTestId): Promise<void> => {
    if (!room || !me) return;
    setError(null);
    setNotice(null);
    // Sync draft build first so the dyno measures the exact current slider/slot config
    if (!(await saveBuild(draftBuild))) return;
    try {
      const res = await fetch(`/api/rooms/${room.code}/dyno`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: me.id, testId })
      });
      const data = (await res.json()) as { room?: RoomState; error?: string };
      if (!res.ok || !data.room) throw new Error(data.error || 'Dyno poke failed');
      setRoom(data.room);
      setActiveDynoTest(testId);
      setDynoRunId((id) => id + 1);
      setDynoProgress(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dyno error');
    }
  };

  // Not yet joined -> show crisp mobile-first Join Card
  if (!room || !me) {
    return (
      <main id="main-content" className="qgp-shell join">
        <div className="qgp-card qgp-col">
          <div className="qgp-section-head">
            <span className="qgp-eyebrow">Quadcopter Grand Prix</span>
            <h1>Join a room</h1>
            <p className="qgp-subtext">Enter the Game Master’s code, then pick your name and team color.</p>
          </div>
          <form onSubmit={handleJoinSubmit} className="qgp-col">
            <label className="qgp-col" style={{ gap: 4 }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>Room code</span>
              <input
                className="qgp-input mono"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                autoCapitalize="characters"
                placeholder="SKY7"
                required
                maxLength={6}
                style={{ letterSpacing: '0.18em', fontWeight: 700 }}
              />
            </label>

            <label className="qgp-col" style={{ gap: 4 }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>Your callsign</span>
              <input
                className="qgp-input"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="e.g. Euler"
                required
                maxLength={20}
              />
            </label>

            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginBottom: 6 }}>
                Quad LED color
              </div>
              <div className="qgp-row">
                {TEAM_COLORS.map((col) => (
                  <button
                    key={col}
                    type="button"
                    aria-label={`Select quad LED color ${col}`}
                    aria-pressed={selectedColor === col}
                    className="swatch"
                    onClick={() => setSelectedColor(col)}
                    style={{
                      borderRadius: 99,
                      background: col,
                      border:
                        selectedColor === col ? '3px solid var(--accent-gold)' : '2px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer'
                    }}
                  />
                ))}
              </div>
            </div>

            <button type="submit" className="qgp-btn qgp-btn-primary" disabled={busy}>
              {busy ? 'Connecting...' : 'Join room'}
            </button>
          </form>

          <hr style={{ border: 0, borderTop: '1px solid var(--border-subtle)', width: '100%' }} />

          <button type="button" className="qgp-btn" disabled={busy} onClick={() => void handleSoloPractice()}>
            Practice with 4 AI quads
          </button>

          {error ? (
            <div role="alert" className="qgp-alert-banner danger">
              {error}
            </div>
          ) : null}
        </div>
      </main>
    );
  }

  const latestPin = me.dynoPins.at(-1);
  const openLoop = draftBuild.brain === 'open';
  const pOnly = draftBuild.brain === 'p';
  const constraints = evaluateBuildConstraints(draftBuild, me.sponsorBudget);
  const lesson = LESSONS[room.lessonIndex] ?? LESSONS[0];
  const vote = lesson.options.find((o) => o.id === me.quizAnswers[lesson.id]);
  const correct = lesson.options.find((o) => o.correct)!;
  const takeaway = lesson.gmScript.beat4Name;
  const subBeat = room.lessonSubBeat ?? 0;
  const { lessonRung: rung } = room;
  const { visBeats } = lesson.gmScript;
  const selected = choice?.lesson === lesson.id ? choice.id : null;
  const currentFrame: DronePoseFrame[] =
    raceSim && raceSim.frames.length > 0 ? interpolateRaceFrame(raceSim.frames, frameIdx) : [];
  const myPose = currentFrame.find((d) => d.playerId === me.id) ?? currentFrame[0] ?? null;
  const sortedLive = [...currentFrame].sort((a, b) => {
    if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });
  const myLiveRank = Math.max(1, sortedLive.findIndex((d) => d.playerId === me.id) + 1);
  const myOutcome = raceSim?.outcomes.find((o) => o.playerId === me.id) ?? null;

  const updateBuildField = <K extends keyof QuadBuild>(key: K, value: QuadBuild[K]): void => {
    const next = { ...draftBuild, [key]: value };
    setDraftBuild(next);
    setBuildDirty(true);
    if (key === 'kp' || key === 'ki' || key === 'beta') {
      revision.current++;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveBuild(next), 220);
    } else {
      void saveBuild(next);
    }
  };

  const steps = ['hardware', 'tune', 'dyno', 'arm'];
  return (
    <main id="main-content" className="qgp-shell player" data-phase={room.phase}>
      <header className="qgp-topbar">
        <h1>
          Engineer <span className="qgp-eyebrow">H{room.heat}</span>
        </h1>
        <span className="qgp-pill mono">{room.code}</span>
        <span className="qgp-pill pilot">
          <span className="led" style={{ color: me.color }} />
          <strong>@{me.username}</strong>
        </span>
        <span className="qgp-pill">{displayTag(room.weather)}</span>
      </header>
      {error ? (
        <div role="alert" className="qgp-alert-banner danger" style={{ marginBottom: 10 }}>
          {error}
        </div>
      ) : null}
      <div className="sr-only" role="status" aria-live="polite">
        {room.phase === 'GARAGE_DYNO' ? notice : null}
      </div>

      {/* LOBBY */}
      {room.phase === 'LOBBY' ? (
        <section className="qgp-col">
          <QuadCanvas
            state={{
              mode: 'garage',
              build: draftBuild,
              constraints,
              playerColor: me.color,
              weather: room.weather
            }}
            fill
            interactiveOrbit
            topLeftLabel={`@${me.username} · Hangar`}
            topRightLabel="Drag to orbit"
            ariaLabel="Your Quadcopter Hangar Preview"
          />
          <footer className="qgp-card good">Waiting for Game Master · {me.sponsorBudget}/{MAX_SPONSOR_BUDGET} pts</footer>
        </section>
      ) : null}

      {/* RECAP_QUIZ */}
      {room.phase === 'RECAP_QUIZ' ? (
        <section
          className="cinema"
          data-poll={room.lessonRung === 2}
          data-reveal={room.lessonRung === 3}
          data-peek={peek3d}
        >
          {(room.lessonRung === 2 || room.lessonRung === 3) && (
            <button
              type="button"
              className={room.lessonRung === 3 ? 'qgp-btn reveal-toggle' : 'qgp-btn poll-toggle'}
              onClick={() => setPeek3d(!peek3d)}
            >
              {peek3d
                ? room.lessonRung === 3
                  ? 'Back to equation'
                  : 'Back to poll'
                : 'View 3D demo'}
            </button>
          )}
          {rung === 0 ? (
            <BookIdeaStage lessonId={lesson.id} subBeat={subBeat} />
          ) : (rung !== 3 || peek3d) && (
            <QuadCanvas
              state={{
                mode: 'lesson',
                lessonIndex: lesson.id,
                lessonRung: rung,
                lessonSubBeat: subBeat,
                lessonRevealed: room.lessonRevealed,
                lessonAltView: Boolean(room.lessonAltView),
                weather: room.weather,
                build: draftBuild,
              }}
              fill
              topLeftLabel={`L${lesson.id + 1} · ${lesson.chapterTag}`}
              topRightLabel={rung === 1
                ? `2${visBeats.length === 2 ? (subBeat ? 'b' : 'a') : ''} · Visualise 3D`
                : rung === 2 ? '3 · Poll' : '4 · Equation'}
              splitLabels={visualLabels(lesson, rung, subBeat)}
              ariaLabel={`Lesson ${lesson.id + 1} 3D Simulation`}
            />
          )}
          {rung === 1 && (
            <footer className="qgp-card live-strip" data-beat={room.lessonRung}>
              <div>
                <strong>
                  L{lesson.id + 1} · {visBeats[subBeat].label.split(' — ')[1]}
                </strong>
                <span className="sync xray">{visBeats[subBeat].pointAt}</span>
              </div>
              <span className="qgp-pill">Budget {me.sponsorBudget}/{MAX_SPONSOR_BUDGET} pts</span>
            </footer>
          )}
          {room.lessonRung === 2 && (
            <aside className="qgp-card poll">
              <strong className="qgp-eyebrow">Live Poll · +1 sponsor point</strong>
              <strong>{lesson.rung3Question}</strong>
              {lesson.options.map((opt) => (
                <button
                  key={opt.id}
                  className="vote"
                  disabled={!!vote || room.lessonRevealed || busy}
                  aria-pressed={(vote?.id ?? selected) === opt.id}
                  data-correct={room.lessonRevealed && opt.correct}
                  onClick={() => setChoice({ lesson: lesson.id, id: opt.id })}
                >
                  <span>
                    <b>{opt.id} · </b>
                    {opt.label}
                  </span>
                  {room.lessonRevealed && opt.correct ? '✓' : null}
                </button>
              ))}
              <div role="status">
                {room.lessonRevealed ? (
                  <div className={vote?.correct ? 'bridge' : 'caution'}>
                    <b>
                      {vote?.correct ? 'Correct! +1 pt' : vote ? 'Check the mechanism' : 'Poll closed'} ·
                      Answer {correct.id}
                    </b>
                    <div>{(vote ?? correct).diagnosticFeedback}</div>
                  </div>
                ) : vote ? (
                  <strong className="bridge">Vote locked in · Waiting for Game Master to reveal</strong>
                ) : (
                  <button
                    className="qgp-btn qgp-btn-primary"
                    disabled={!selected || busy}
                    onClick={() => selected && void handleQuizPick(selected)}
                  >
                    Submit answer
                  </button>
                )}
              </div>
            </aside>
          )}
          {room.lessonRung === 3 && (
            <article className="qgp-card reveal-stage">
              <div className="reveal-head">
                <div>
                  <span className="qgp-eyebrow">
                    Lesson {lesson.id + 1} of {LESSONS.length} · {lesson.bookTieIn}
                  </span>
                  <h2>{takeaway.conceptName}</h2>
                </div>
                <span className={`qgp-pill ${vote?.correct ? 'good' : ''}`}>
                  {vote?.correct ? '✓ +1 pt earned' : `Answer ${correct.id}`}
                </span>
              </div>
              <EquationAnatomy lessonId={lesson.id} />
              <div className="reveal-foot">
                <p className="speaker-note">{takeaway.sayBullets[0]}</p>
                <div className="bridge">
                  <b>Garage connect · </b>
                  {takeaway.garageBridge}
                </div>
              </div>
            </article>
          )}
        </section>
      ) : null}

      {/* GARAGE_DYNO */}
      {room.phase === 'GARAGE_DYNO' ? (
        <section className="qgp-col garage">
          <div className="qgp-tabs steps" role="tablist" onKeyDown={tabKeys} aria-label="Garage steps">
            {steps.map((id, i) => (
              <button
                key={id}
                data-step={id}
                role="tab"
                tabIndex={step === i ? 0 : -1}
                aria-selected={step === i}
                className="qgp-tab"
                onClick={() => setStep(i)}
              >
                {i + 1}. {['Hardware', 'Tune', 'Lemon dyno', 'Arm'][i]}
              </button>
            ))}
          </div>
          {step === 0 || step === 3 ? (
            <div className="qgp-grid-main bench">
              <div className="qgp-col">
                {step === 0 && (
                  <div className="rail" role="tablist" aria-label="Hardware slots" onKeyDown={tabKeys}>
                    {PART_SLOTS.map((item, index) => {
                      const part = item.options.find((option) => option.id === draftBuild[item.id]);
                      return (
                        <button
                          key={item.id}
                          id={item.id}
                          type="button"
                          role="tab"
                          className="qgp-tab"
                          aria-selected={slotIndex === index}
                          tabIndex={slotIndex === index ? 0 : -1}
                          aria-controls="parts"
                          onClick={() => {
                            setSlotIndex(index);
                            setPresets(false);
                          }}
                        >
                          <strong>
                            0{index + 1} {slotNames[index]}
                          </strong>
                          <span className={part?.trap ? 'danger' : ''}>{part && partLabel(part.label)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="qgp-row toolbar">
                  <button
                    type="button"
                    className="qgp-btn"
                    data-testid="toggle-exploded"
                    aria-pressed={explodedView}
                    onClick={() => setExplodedView((v) => !v)}
                  >
                    Exploded view
                  </button>

                  {step === 0 && (
                    <button className="qgp-btn" aria-pressed={presets} onClick={() => setPresets(!presets)}>
                      Presets
                    </button>
                  )}
                </div>
                <QuadCanvas
                  state={{
                    mode: 'garage',
                    exploded: explodedView,
                    build: draftBuild,
                    constraints,
                    playerColor: me.color,
                    weather: room.weather
                  }}
                  fill
                  interactiveOrbit
                  topLeftLabel="QNX · 3D"
                  topRightLabel="Drag to orbit"
                  bottomLeftLabel={`${constraints.massKg.toFixed(2)} kg · ${constraints.stateCount} states`}
                  bottomRightLabel={buildStatus[constraints.statusTag]}
                  ariaLabel="Interactive 3D quadcopter build bench"
                />
              </div>
              {step === 3 ? (
                <section className="qgp-card qgp-col preflight">
                  <span className="qgp-eyebrow">Preflight · Heat {room.heat}</span>
                  <h2>{me.armed ? 'Quad armed' : 'Confirm hardware'}</h2>
                  <div className="spec-grid">
                    {PART_SLOTS.map(({ id }, i) => (
                      <span key={id}>
                        <small>{slotNames[i]}</small>
                        {labelFor(id, draftBuild[id])}
                      </span>
                    ))}
                  </div>
                  <div className="qgp-row">
                    <span className={constraints.canArm ? 'good' : 'danger'}>
                      Safety · {buildStatus[constraints.statusTag]}
                    </span>
                    <span className="qgp-pill mono">
                      Budget {constraints.spentPoints}/{me.sponsorBudget} pts
                    </span>
                  </div>
                </section>
              ) : presets ? (
                <section className="qgp-card qgp-col" id="parts">
                  <h2>Quick archetype presets</h2>
                  <div className="qgp-slot-grid">
                    {ARCHETYPE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="qgp-btn qgp-btn-sm"
                        onClick={() => {
                          const next = { ...preset.build };
                          setPresets(false);
                          setDraftBuild(next);
                          setBuildDirty(true);
                          void saveBuild(next);
                        }}
                      >
                        {partLabel(preset.label)}
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <section className="qgp-card qgp-col" role="tabpanel" id="parts" aria-labelledby={slot.id}>
                  <div className="qgp-section-head">
                    <span className="qgp-eyebrow">
                      Slot {slotIndex + 1} of {PART_SLOTS.length} · {slot.chapter}
                    </span>
                    <h2>{slotNames[slotIndex]}</h2>
                    <p className="qgp-subtext">{slotHints[slotIndex]}</p>
                  </div>
                  <div className="qgp-slot-grid">
                    {slot.options.map((opt) => {
                      const selected = draftBuild[slot.id] === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className="qgp-part-btn"
                          aria-pressed={selected}
                          onClick={() => updateBuildField(slot.id, opt.id as never)}
                        >
                          <span className="qgp-row toolbar" style={{ width: '100%' }}>
                            <strong className={opt.trap ? 'danger' : ''}>{partLabel(opt.label)}</strong>
                            <span className="cost mono">{opt.cost} pt</span>
                          </span>
                          <span className="qgp-subtext">{opt.trap ? 'Zero lag blocks arming' : opt.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          ) : step === 1 ? (
            <div className="qgp-col tune">
              <div className="qgp-grid-2">
                <TuneStepResponse build={draftBuild} constraints={constraints} />
                <div className="qgp-card gains">
                  <div className="qgp-section-head">
                    <span className="qgp-eyebrow">Tuning · Ch. 2</span>
                    <h2 className="qgp-row">
                      Controller gains
                      <span className="qgp-pill">Controller · {labelFor('brain', draftBuild.brain)}</span>
                    </h2>
                    {openLoop && (
                      <p className="qgp-subtext" role="note">
                        Open-loop ignores P &amp; I gains — pick P-only, PI, or 2-DOF in Step 1 to tune feedback.
                      </p>
                    )}
                  </div>
                  <div className="qgp-col" style={{ gap: 10 }}>
                    <label className="qgp-slider-row">
                      <span className="qgp-row" style={{ justifyContent: 'space-between', fontSize: '0.84rem' }}>
                        <span>Proportional gain (P)</span>
                        <span className="qgp-pill mono">{openLoop ? 'Off' : draftBuild.kp}</span>
                      </span>
                      <span className="qgp-subtext">Proportional push · reacts to current tilt error</span>
                      <input
                        type="range"
                        className="qgp-slider"
                        min={10}
                        max={100}
                        disabled={openLoop}
                        value={draftBuild.kp}
                        onChange={(e) => updateBuildField('kp', Number(e.target.value))}
                      />
                    </label>

                    <label className="qgp-slider-row">
                      <span className="qgp-row" style={{ justifyContent: 'space-between', fontSize: '0.84rem' }}>
                        <span>Integral trim (I)</span>
                        <span className="qgp-pill mono">{openLoop ? 'Off' : pOnly ? 'Off (P-only)' : draftBuild.ki}</span>
                      </span>
                      <span className="qgp-subtext">
                        {pOnly
                          ? 'Locked on P-only — swap Controller to PI or 2-DOF in Step 1 to remove Z1 droop.'
                          : 'Steady-state trim · removes sustained headwind sag'}
                      </span>
                      <input
                        type="range"
                        className="qgp-slider"
                        min={0}
                        max={100}
                        disabled={openLoop || pOnly}
                        value={draftBuild.ki}
                        onChange={(e) => updateBuildField('ki', Number(e.target.value))}
                      />
                    </label>

                    {draftBuild.brain === 'twodof' ? (
                      <label className="qgp-slider-row">
                        <span className="qgp-row" style={{ justifyContent: 'space-between', fontSize: '0.84rem' }}>
                          <span>Setpoint weight (β)</span>
                          <span className="qgp-pill mono">{draftBuild.beta}%</span>
                        </span>
                        <span className="qgp-subtext">
                          Turn-in weight · balances gate sharpness vs. wind rejection
                        </span>
                        <input
                          type="range"
                          className="qgp-slider"
                          min={0}
                          max={100}
                          value={draftBuild.beta}
                          onChange={(e) => updateBuildField('beta', Number(e.target.value))}
                        />
                      </label>
                    ) : null}
                  </div>
                </div>

                <div className="qgp-card">
                  <div className="qgp-section-head">
                    <span className="qgp-eyebrow">Preflight</span>
                    <h2>5-zone forecast</h2>
                    <p className="qgp-subtext">See where your build may drift, shake or miss a gate.</p>
                  </div>
                  <div className="qgp-row forecast">
                    {constraints.zoneForecast.map((zf) => (
                      <span key={zf.zone} className={`qgp-pill ${zf.level === 'bad' ? 'danger' : zf.level}`}>
                        <span className="zone-label">
                          {zf.level === 'good' ? 'Safe' : zf.level === 'warn' ? 'Warning' : 'Danger'} ·{' '}
                          {partLabel(zf.name)}:
                        </span>
                        <span className="zone-number" aria-hidden="true">
                          Z{zf.zone}
                        </span>{' '}
                        {zf.verdict === 'FLIES OFF!' ? 'Flies off' : zf.verdict}
                        {zf.level !== 'good' && <span className="zone-fix">→ {forecastFix[zf.verdict]}</span>}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <ClosedLoopStrip build={draftBuild} constraints={constraints} />
            </div>
          ) : (
            <div className="dyno" data-chart={chart}>
              <div className="qgp-tabs mobile" role="tablist" aria-label="Dyno display" onKeyDown={tabKeys}>
                {['3D bench', '2D safe zone'].map((title, i) => (
                  <button
                    key={title}
                    role="tab"
                    className="qgp-tab"
                    aria-selected={chart === !!i}
                    tabIndex={chart === !!i ? 0 : -1}
                    onClick={() => setChart(!!i)}
                  >
                    {title}
                  </button>
                ))}
              </div>
              <QuadCanvas
                state={{
                  mode: 'dyno',
                  build: draftBuild,
                  constraints,
                  playerColor: me.color,
                  dynoTest: activeDynoTest,
                  dynoProgress,
                  weather: room.weather
                }}
                fill
                topLeftLabel="3D bench"
                topRightLabel={activeDynoTest ? displayTag(DYNO_TEST_META[activeDynoTest].title) : 'Hover'}
                bottomLeftLabel="Cyan: target"
                bottomRightLabel={`Tests ${me.dynoPokesLeft}/3`}
                ariaLabel="3D Physical Rooftop Hover Bench Dyno"
              />

              {!chart && latestPin && (
                <div className="mobile" role="status">
                  <span className={`qgp-pill ${latestPin.pass ? 'good' : 'danger'}`}>{latestPin.label}</span>
                </div>
              )}
              <DynoLemonChart constraints={constraints} pins={me.dynoPins} />
              <div className="qgp-card pokes">
                <div className="qgp-section-head">
                  <span className="qgp-eyebrow">Dyno · Ch. 3.1</span>
                  <h2 className="qgp-row">
                    Run a test
                    <span className="qgp-pill mono">{me.dynoPokesLeft}/3 left</span>
                  </h2>
                  <p className="qgp-subtext">
                    Apply a sudden tilt, gust or vibration and compare the response with the target.
                  </p>
                </div>
                <div className="qgp-grid-3">
                  {(['step', 'gust', 'shake'] as const).map((tid) => {
                    const meta = DYNO_TEST_META[tid];
                    return (
                      <button
                        key={tid}
                        type="button"
                        className="qgp-btn"
                        aria-pressed={activeDynoTest === tid}
                        disabled={me.dynoPokesLeft <= 0}
                        onClick={() => void handleDynoPoke(tid)}
                      >
                        <span>{displayTag(meta.title)}</span>
                        <span className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)' }}>
                          {meta.ampLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {!constraints.canArm && (
            <div role="alert" className="qgp-alert-banner danger qgp-row">
              {constraints.algebraicLoopBlocked ? (
                <>
                  <span>Algebraic loop blocked</span>
                  <button
                    className="qgp-btn"
                    onClick={() => {
                      updateBuildField('thruster', 'compact');
                      document
                        .querySelector<HTMLButtonElement>('[aria-label="Garage steps"] [aria-selected="true"]')
                        ?.focus();
                    }}
                  >
                    Switch to 5&quot; props
                  </button>
                </>
              ) : (
                'Over budget · Choose a cheaper part.'
              )}
            </div>
          )}

          <footer className="qgp-card seq-bar">
            <button className="qgp-btn" disabled={!step} onClick={() => setStep(step - 1)}>
              ← Back
            </button>
            <div className="readout">
              <strong className="mono">
                {constraints.spentPoints}/{me.sponsorBudget} pts
              </strong>
              <span className={!constraints.canArm ? 'danger' : me.armed ? 'good' : 'warn'}>
                {!constraints.canArm ? 'Blocked' : me.armed ? 'Armed' : 'Tuning'}
              </span>
            </div>
            {step < 3 ? (
              <button className="qgp-btn qgp-btn-primary" onClick={() => setStep(step + 1)}>
                Next: {['Tune', 'Dyno', 'Arm'][step]} →
              </button>
            ) : (
              <button
                type="button"
                className="qgp-btn qgp-btn-primary"
                disabled={!constraints.canArm}
                onClick={() => void saveBuild(draftBuild, !me.armed)}
              >
                {me.armed ? 'Disarm quad' : 'Lock and arm quad'}
              </button>
            )}
          </footer>
        </section>
      ) : null}

      {/* RACE_HEAT — LIVE 60FPS 3D Chase cam ON PHONE & LAPTOP! */}
      {room.phase === 'RACE_HEAT' ? (
        <section className="qgp-col">
          <div className="qgp-row" style={{ justifyContent: 'space-between' }}>
            <div className="qgp-tabs" role="tablist" onKeyDown={tabKeys} aria-label="Race camera">
              <button
                type="button"
                role="tab"
                aria-selected={camMode === 'chase'}
                tabIndex={camMode === 'chase' ? 0 : -1}
                className="qgp-tab"
                onClick={() => setCamMode('chase')}
              >
                Chase cam
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={camMode === 'broadcast'}
                tabIndex={camMode === 'broadcast' ? 0 : -1}
                className="qgp-tab"
                onClick={() => setCamMode('broadcast')}
              >
                Broadcast wide
              </button>
            </div>
            <span className="qgp-pill mono">
              Rank #{myLiveRank} / {Math.max(1, sortedLive.length)}
            </span>
          </div>

          <QuadCanvas
            state={{
              mode: 'race',
              weather: room.weather,
              drones: currentFrame,
              cameraMode: camMode,
              focusPlayerId: me.id
            }}
            fill
            topLeftLabel={camMode === 'chase' ? `Chase cam · @${me.username}` : 'Broadcast wide'}
            topRightLabel={`Heat ${room.heat} · ${displayTag(room.weather)}`}
            bottomLeftLabel={myPose ? `Zone ${myPose.zone} · ${Math.round(myPose.progress * 100)}%` : 'Launch'}
            bottomRightLabel={myPose ? displayTag(myPose.alert) : 'Nominal'}
            ariaLabel="Live 3D Quadcopter Race Chase View"
          />

          {myPose ? (
            <div className="qgp-grid-3">
              <div className="qgp-card">
                <h2 className="qgp-card-title">Speed and zone</h2>
                <div className="qgp-pill mono">{myPose.speedMps.toFixed(1)} m/s</div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)' }}>
                  Z{myPose.zone} · {TRACK_ZONES[myPose.zone - 1]?.name}
                </div>
              </div>

              <div className="qgp-card">
                <h2 className="qgp-card-title">Error &amp; V(x)</h2>
                <div
                  className="mono"
                  style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent-primary)' }}
                >
                  {myPose.trackingErrorM.toFixed(2)} m
                </div>
                <div className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)' }}>
                  V = {myPose.lyapunovV.toFixed(2)}
                </div>
              </div>

              <div className="qgp-card">
                <h2 className="qgp-card-title">Flight status</h2>
                <FlightStatus pose={myPose} />
                <div style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)', marginTop: 6 }}>
                  Autopilot active
                </div>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ABSTRACTION_REPLAY & PODIUM — Race review */}
      {room.phase === 'ABSTRACTION_REPLAY' || room.phase === 'PODIUM' ? (
        <section className="qgp-col">
          <div className="qgp-section-head">
            <span className="qgp-eyebrow">Heat {room.heat} · Results</span>
            <h2 className="qgp-row">
              Race review · @{me.username}
              <span className="qgp-pill mono">Rank #{myOutcome?.rank ?? '—'}</span>
            </h2>
          </div>
          {showCapstone ? (
            <BookCapstone
              raceProof={
                myOutcome
                  ? `Your quad finished #${myOutcome.rank} (${myOutcome.finishTimeS !== null ? `${myOutcome.finishTimeS.toFixed(2)}s` : 'DNF'}) — ${myOutcome.autopsyHeadline}`
                  : undefined
              }
            />
          ) : (
            <>
              <h3>{myOutcome?.autopsyHeadline ?? 'Heat complete'}</h3>
              <p className="qgp-subtext">
                {myOutcome?.autopsyHint.replaceAll('kp', 'P').replace('<=', '≤') ??
                  'Watch the replay to see where your quad lost time.'}
              </p>

              <div className="qgp-grid-3">
                <div className="qgp-card">
                  <h3 className="qgp-card-title">Finish time</h3>
                  <div className={`qgp-pill mono ${myOutcome?.finishTimeS != null ? 'good' : 'danger'}`}>
                    {myOutcome?.finishTimeS !== null && myOutcome?.finishTimeS !== undefined
                      ? `${myOutcome.finishTimeS.toFixed(2)}s`
                      : 'DNF'}
                  </div>
                </div>
                <div className="qgp-card">
                  <h3 className="qgp-card-title">Fermi simplicity</h3>
                  <div className="qgp-pill mono">+{myOutcome?.simplicityBonusPct ?? 0}%</div>
                  <div className="qgp-pill mono">{myOutcome?.spentPoints ?? constraints.spentPoints} pts spent</div>
                </div>
                <div className="qgp-card">
                  <h3 className="qgp-card-title">Total score</h3>
                  <div
                    className="mono"
                    style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--ink-secondary)' }}
                  >
                    {myOutcome?.totalScore ?? 0}
                  </div>
                </div>
              </div>

              {flow ? (
                <ClosedLoopStrip build={draftBuild} constraints={constraints} />
              ) : myOutcome && myOutcome.lyapunovTrace.length > 1 ? (
                <div className="qgp-card plot">
                  <h3 className="qgp-card-title">
                    <span>V(t) · Measured — / Normalized – –</span>
                    <span className="mono" style={{ color: 'var(--ink-secondary)' }}>
                      Max V = {myOutcome.maxLyapunovV.toFixed(2)}
                    </span>
                  </h3>
                  <svg
                    viewBox="0 0 400 110"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label="Personal Lyapunov energy decay curve over the race"
                    style={{
                      width: '100%',
                      flex: 1,
                      minHeight: 0,
                      display: 'block',
                      background: 'var(--surface-inset)',
                      boxShadow: 'var(--well)',
                      borderRadius: 'var(--radius-inner)'
                    }}
                  >
                    {(() => {
                      const tr = myOutcome.lyapunovTrace;
                      const maxV = Math.max(1, ...tr.map((pt) => Math.max(pt.v, pt.vNorm)));
                      const line = (pick: (pt: (typeof tr)[number]) => number): string =>
                        tr
                          .map((pt, idx) => {
                            const x = 14 + (idx / Math.max(1, tr.length - 1)) * 372;
                            const y = 96 - (Math.min(maxV, pick(pt)) / maxV) * 82;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                      return (
                        <>
                          <polyline
                            fill="none"
                            stroke="var(--accent-primary)"
                            strokeWidth={2}
                            points={line((p) => p.v)}
                          />
                          <polyline
                            fill="none"
                            stroke="var(--ink-secondary)"
                            strokeWidth={1.6}
                            strokeDasharray="4 3"
                            points={line((p) => p.vNorm)}
                          />
                        </>
                      );
                    })()}
                  </svg>
                </div>
              ) : null}
            </>
          )}
          <div className="qgp-row toolbar">
            {!showCapstone && (
              <button className="qgp-btn" aria-pressed={flow} onClick={() => setFlow(!flow)}>
                {flow ? 'Show Lyapunov chart' : 'Build signal flow'}
              </button>
            )}
            <button
              type="button"
              className={showCapstone ? 'qgp-btn' : 'qgp-btn qgp-btn-primary'}
              aria-pressed={showCapstone}
              onClick={() => setShowCapstone(!showCapstone)}
            >
              {showCapstone ? '← Back to race review' : 'Book Capstone · Ch. 1–3 →'}
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}

export default function PlayPage(): React.ReactElement {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="qgp-shell">
          <h1>Loading engineer deck…</h1>
        </main>
      }
    >
      <PlayInner />
    </Suspense>
  );
}

'use client';

/**
 * Game Master Projected Screen (/gm) — All 6 Reading Group Phases:
 * LOBBY -> RECAP_QUIZ (8 custom 3D lessons) -> GARAGE_DYNO (Pit Wall) ->
 * RACE_HEAT (60fps 3D Skydeck) -> ABSTRACTION_REPLAY (Split-Screen Lyapunov + Normalize scale) -> PODIUM.
 */

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { QuadCanvas, tabKeys, buildStatus, displayTag, FlightStatus } from '@/components/QuadCanvas';
import { gainLabel, labelFor } from '@/components/ClosedLoopStrip';
import { QrCodeSvg } from '@/components/QrCodeSvg';
import { BookIdeaStage, visualLabels } from '@/components/BookIdeaStage';
import { BookCapstone } from '@/components/BookCapstone';
import { EquationAnatomy } from '@/components/EquationAnatomy';
import { LESSONS } from '@/curriculum/lessons';
import type { GmAction } from '@/lib/room/store';
import { DEFAULT_BUILD, RACE_TIME_CUT_S, evaluateBuildConstraints } from '@/sim/catalog';
import { TRACK_ZONES, interpolateRaceFrame, simulateRace } from '@/sim/physics';
import type { DronePoseFrame, RoomPhase, RoomState, WeatherMode } from '@/sim/types';

const PHASES: Array<{ id: RoomPhase; label: string }> = [
  { id: 'LOBBY', label: '1. Lobby' },
  { id: 'RECAP_QUIZ', label: '2. Lessons' },
  { id: 'GARAGE_DYNO', label: '3. Garage' },
  { id: 'RACE_HEAT', label: '4. Race' },
  { id: 'ABSTRACTION_REPLAY', label: '5. Replay' },
  { id: 'PODIUM', label: '6. Podium' }
];

const WEATHERS: Array<{ id: WeatherMode; label: string }> = [
  { id: 'CALM', label: 'Calm' },
  { id: 'GALE_WIND', label: 'Gale wind' },
  { id: 'TURBULENCE', label: 'Turbulence' }
];

const PRONOUNCE_MAP: Record<string, string> = {
  'Åström': 'OH-struhm',
  Lyapunov: 'lee-AH-poo-noff',
  'ω₀': 'oh-may-guh-zero',
  'Δt': 'del-tuh tee',
  'V̇': 'V-dot',
  'β': 'bay-tuh',
  'ξ': 'ksee',
  'τ': 'tow',
  bearing: 'tiny spin-ring inside the motor',
  anemometer: 'spinning wind-speed cups',
  tangent: 'straight arrow touching the curve',
  hysteresis: 'hiss-tuh-REE-sis · split trip points',
  feedthrough: 'instant zero-delay pass-through',
  saturation: 'maxed-out 100% ceiling',
  actuator: 'motor / moving muscle',
  MEMS: 'tiny motion-sensor chip',
  IMU: 'motion sensor — the drone’s inner ear',
  ESC: 'motor speed controller',
  stiffness: 'springy snap-back',
};
const PRONOUNCE_RE =
  /(Åström|Lyapunov|ω₀|Δt|V̇|β|ξ|τ|\bbearing\b|\banemometer\b|\btangent\b|\bhysteresis\b|\bfeedthrough\b|\bsaturation\b|\bactuator\b|\bMEMS\b|\bIMU\b|\bESC\b|\bstiffness\b)/gi;

function SpokenScript({ text }: { text: string }): React.ReactElement {
  const sentences = text.trim().split(/(?<!(?:Fig|Ch|Ex|Sec|vs)\.)(?<=[.?!])\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) {
    chunks.push(sentences.slice(i, i + 2).join(' '));
  }
  const seen = new Set<string>();
  const renderInline = (chunk: string): React.ReactNode[] =>
    chunk.split('*').flatMap((seg, sIdx) => {
      const pieces = seg.split(PRONOUNCE_RE).map((tok, tIdx) => {
        const key = PRONOUNCE_MAP[tok] ? tok : tok.toLowerCase();
        const hint = PRONOUNCE_MAP[key];
        if (hint && !seen.has(key)) {
          seen.add(key);
          return (
            <React.Fragment key={`${sIdx}-${tIdx}`}>
              {tok}
              <small className="say-hint"> ({hint})</small>
            </React.Fragment>
          );
        }
        return tok;
      });
      return sIdx % 2 === 1 ? [<em key={`em-${sIdx}`}>{pieces}</em>] : pieces;
    });
  return (
    <div className="speaker-flow">
      {chunks.map((chunk, i) => (
        <p key={i} className="speaker-note">
          {renderInline(chunk)}
        </p>
      ))}
    </div>
  );
}

function GameMasterInner(): React.ReactElement {
  const params = useSearchParams();
  const initialCode = params.get('code')?.toUpperCase() || '';
  const autoDemo = params.get('demo') === '1';

  const [explodedView, setExplodedView] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState('http://localhost:3000');
  const [cameraMode, setCameraMode] = useState<'broadcast' | 'leader' | 'chaos'>('broadcast');
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [replayProgress, setReplayProgress] = useState(0.55);
  const [replayPlaying, setReplayPlaying] = useState(true);
  const [previewPlayerId, setPreviewPlayerId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [retry, setRetry] = useState(0);

  const [page, setPage] = useState(0);
  const [compact, setCompact] = useState(false);
  const [diagnosis, setDiagnosis] = useState<string | null>(null);
  const [noteView, setNoteView] = useState<'script' | 'bullets'>('script');
  const [podiumTab, setPodiumTab] = useState<'standings' | 'capstone'>('standings');
  useEffect(() => setDiagnosis(null), [room?.lessonIndex, room?.lessonRevealed]);
  const [detail, setDetail] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 768px)');
    const sync = () => setCompact(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    setPage(0);
    setDetail(false);
    setPodiumTab('standings');
  }, [room?.phase]);

  const codeRef = useRef<string>(initialCode);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Load existing room or create a fresh one on mount
  useEffect(() => {
    let cancelled = false;
    setError(null);
    setRoom(null);
    const init = async (): Promise<void> => {
      try {
        if (initialCode) {
          const res = await fetch(`/api/rooms/${initialCode}`, { cache: 'no-store' });
          if (cancelled) return;
          if (res.ok) {
            const data = (await res.json()) as { room: RoomState };
            if (!cancelled) {
              codeRef.current = data.room.code;
              setRoom(data.room);
            }
            return;
          }
          if (res.status !== 404) throw new Error(`Could not load room ${initialCode} (${res.status}).`);
        }
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ seedBots: autoDemo, preferredCode: initialCode || undefined })
        });
        const data = (await res.json()) as { room?: RoomState; error?: string };
        if (!res.ok || !data.room) throw new Error(data.error || 'Could not initialize GM room');
        if (!cancelled) {
          codeRef.current = data.room.code;
          setRoom(data.room);
          window.history.replaceState(null, '', `/gm?code=${data.room.code}`);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to connect');
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [initialCode, autoDemo, retry]);

  // Poll room state every 1200ms
  useEffect(() => {
    if (!room?.code) return;
    const activeCode = room.code;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/rooms/${activeCode}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { room: RoomState };
        if (active && data.room) setRoom(data.room);
      } catch {
        // Transient network hiccup; retry on next poll tick.
      }
    }, 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [room?.code]);

  const sendGm = useCallback(async (action: GmAction): Promise<void> => {
    const code = codeRef.current;
    if (!code) return;
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${code}/gm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action)
      });
      const data = (await res.json()) as { room?: RoomState; error?: string };
      if (!res.ok || !data.room) throw new Error(data.error || 'GM action failed');
      setRoom(data.room);
      if (action.type === 'startRace') {
        setFrameIdx(0);
        setPlaying(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action error');
    }
  }, []);

  const playersList = useMemo(() => (room ? Object.values(room.players) : []), [room]);

  // Deterministic race simulation synced across GM & every connected Player device
  const raceSignature = useMemo(() => {
    if (!room || !playersList.length) return null;
    const { phase, heat, raceSeed, weather } = room;
    if (phase !== 'RACE_HEAT' && phase !== 'ABSTRACTION_REPLAY' && phase !== 'PODIUM') return null;
    return JSON.stringify([phase, heat, raceSeed, weather,
      [...playersList]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(({ id, username, color, build, sponsorBudget }) =>
          [id, username, color, build, sponsorBudget])
    ]);
  }, [room, playersList]);
  const raceSim = useMemo(() => {
    if (!room || !raceSignature) return null;
    return simulateRace(playersList, room.weather, room.raceSeed);
    // Polling replaces room and players even when every simulation input is identical.
  }, [raceSignature]);

  // Smooth 60fps interpolated playback loop for RACE_HEAT
  useEffect(() => {
    if (room?.phase !== 'RACE_HEAT' || !raceSim || !playing) return;
    let raf = 0;
    let last = performance.now();
    const stepMs = raceSim.dt * 1000;
    const tick = (now: number): void => {
      const dt = Math.min(100, now - last);
      last = now;
      setFrameIdx((prev) => {
        const next = prev + dt / stepMs;
        if (next >= raceSim.frames.length - 1) {
          setPlaying(false);
          return raceSim.frames.length - 1;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room?.phase, raceSim, playing]);

  // Playback loop for ABSTRACTION_REPLAY
  useEffect(() => {
    if (room?.phase !== 'ABSTRACTION_REPLAY' || !replayPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setReplayProgress((p) => {
        const next = p + dt * 0.085;
        return next > 1 ? 0 : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [room?.phase, replayPlaying]);

  if (!room) {
    return (
      <main id="main-content" className="qgp-shell">
        <div className="qgp-card">
          <h1>Opening Game Master console</h1>
          {error ? (
            <div role="alert" className="qgp-alert-banner danger">
              {error}
              <button type="button" className="qgp-btn" onClick={() => setRetry(n => n + 1)}>
                Retry
              </button>
            </div>
          ) : (
            <p className="qgp-subtext">{initialCode ? 'Opening room…' : 'Creating a room…'}</p>
          )}
        </div>
      </main>
    );
  }

  const joinUrl = `${origin}/play?code=${room.code}`;
  const lesson = LESSONS[room.lessonIndex] ?? LESSONS[0];
  const explained = diagnosis ?? lesson.options.find((option) => option.correct)?.id;
  const currentFrame: DronePoseFrame[] =
    raceSim && raceSim.frames.length > 0 ? interpolateRaceFrame(raceSim.frames, frameIdx) : [];
  const currentTimeS = raceSim ? Number((frameIdx * raceSim.dt).toFixed(1)) : 0;

  const sortedLiveFrame = [...currentFrame].sort((a, b) => {
    if (a.dnf !== b.dnf) return a.dnf ? 1 : -1;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });

  const activeEvents = raceSim ? raceSim.events.filter((e) => e.t <= currentTimeS).slice(-1) : [];

  const outcomes = raceSim?.outcomes ?? [];
  const leftId = room.replayPair?.[0] ?? outcomes[0]?.playerId ?? null;
  const rightId = room.replayPair?.[1] ?? outcomes[1]?.playerId ?? outcomes[0]?.playerId ?? null;
  const replayLeft = outcomes.find((o) => o.playerId === leftId) ?? outcomes[0] ?? null;
  const replayRight = outcomes.find((o) => o.playerId === rightId) ?? outcomes[1] ?? replayLeft;

  const voteCounts: Record<'A' | 'B' | 'C', number> = { A: 0, B: 0, C: 0 };
  const voters = playersList.filter(player => !player.id.startsWith('bot-'));
  for (const p of voters) {
    const ans = p.quizAnswers[room.lessonIndex];
    if (ans === 'A' || ans === 'B' || ans === 'C') voteCounts[ans] += 1;
  }
  const totalVotes = voteCounts.A + voteCounts.B + voteCounts.C;

  const { lessonRung: rung, lessonRevealed: revealed } = room;
  const { bookBeats, visBeats, beat3Poll, beat4Name } = lesson.gmScript;
  const subBeat = room.lessonSubBeat ?? 0;
  const normalizeBeat = lesson.id === 7 && rung === 1;
  const altActive = normalizeBeat ? Boolean(subBeat) : Boolean(room.lessonAltView);
  const visualNext: Partial<Record<number, string>> = {
    0: 'Next: Zoom Worn Motor',
    4: 'Next: Push Past Lemon',
    7: 'Next: Normalize Bowls'
  };
  const book = bookBeats[subBeat];
  const visual = visBeats[subBeat];
  const cue = rung === 0 ? book : visual;
  const backAction: GmAction = rung === 2 && revealed
    ? { type: 'toggleReveal', revealed: false }
    : rung < 2 && subBeat
      ? { type: 'setLessonRung', rung, lessonSubBeat: 0 }
      : rung === 1
        ? { type: 'setLessonRung', rung: 0, lessonSubBeat: 1 }
        : rung === 2
          ? { type: 'setLessonRung', rung: 1, lessonSubBeat: visBeats.length - 1 }
          : { type: 'setLessonRung', rung: 2 };
  const tally = `${totalVotes}/${voters.length} voted`;
  const garage: GmAction = { type: 'setPhase', phase: 'GARAGE_DYNO' };
  const [nextLabel, nextAction]: [string, GmAction] =
    (rung === 0 || (rung === 1 && visBeats.length === 2)) && !subBeat
      ? [
          rung === 0
            ? 'Next: Book Idea 1b'
            : visualNext[lesson.id] ?? 'Next: Visualise 2b',
          { type: 'setLessonRung', rung, lessonSubBeat: 1 },
        ]
      : rung === 0
        ? ['Next: Visualise 3D', { type: 'setLessonRung', rung: 1 }]
        : rung === 1
          ? ['Launch Room Poll (+1 pt)', { type: 'setLessonRung', rung: 2 }]
          : rung === 2 && !revealed
            ? [`Reveal Correct Answer (${tally})`, { type: 'toggleReveal', revealed: true }]
            : rung === 2
              ? ['Next: Equation & Quads', { type: 'setLessonRung', rung: 3 }]
              : lesson.id < LESSONS.length - 1
                ? [`Start Lesson ${lesson.id + 2} of ${LESSONS.length}`, { type: 'setLesson', lessonIndex: lesson.id + 1 }]
                : ['Open Garage & Dyno', garage];
  const pageSize = compact
    ? room.phase === 'PODIUM'
      ? 3
      : room.phase === 'LOBBY'
        ? 2
        : 1
    : room.phase === 'PODIUM'
      ? 6
      : 4;
  const count = room.phase === 'PODIUM' ? outcomes.length : playersList.length;
  const pages = Math.ceil(count / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * pageSize;
  const visiblePlayers = playersList.slice(start, start + pageSize);
  const pager = pages > 1 && (
    <div className="qgp-row pager">
      <button className="qgp-btn" disabled={!current} onClick={() => setPage(current - 1)}>
        ← Prev
      </button>
      <span className="mono">
        {current + 1}/{pages}
      </span>
      <button className="qgp-btn" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>
        Next →
      </button>
    </div>
  );

  const garageFocusPlayer = visiblePlayers.find((p) => p.id === previewPlayerId) ?? visiblePlayers[0] ?? null;
  const garageFocusConstraints = garageFocusPlayer
    ? evaluateBuildConstraints(garageFocusPlayer.build, garageFocusPlayer.sponsorBudget)
    : evaluateBuildConstraints(DEFAULT_BUILD, 14);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus(status => status === 'copied' ? 'idle' : status), 1600);
    } catch {
      setCopyStatus('failed');
    }
  };

  return (
    <main id="main-content" className="qgp-shell gm" data-phase={room.phase}>
      {/* Top Game Master Command Bar */}
      <header className="qgp-topbar">
        <div className="qgp-row">
          <h1>Game Master</h1>
          <span className="qgp-pill mono">Room {room.code}</span>
          <button type="button" className="qgp-btn qgp-btn-sm" aria-live="polite" onClick={handleCopy}>
            {copyStatus === 'failed' ? 'Copy failed — select URL below'
              : copyStatus === 'copied' ? '✓ Link copied' : 'Copy join link'}
          </button>
        </div>

        <div role="tablist" onKeyDown={tabKeys} data-manual aria-label="Game Master phase" className="qgp-tabs">
          {PHASES.map((ph) => (
            <button
              key={ph.id}
              type="button"
              role="tab"
              aria-selected={room.phase === ph.id}
              tabIndex={room.phase === ph.id ? 0 : -1}
              className="qgp-tab"
              onClick={() => {
                if (ph.id === 'RACE_HEAT') {
                  void sendGm({ type: 'startRace' });
                } else {
                  void sendGm({ type: 'setPhase', phase: ph.id });
                }
              }}
            >
              {ph.label}
            </button>
          ))}
        </div>

        <div className="qgp-row">
          {WEATHERS.map((w) => (
            <button
              key={w.id}
              aria-pressed={room.weather === w.id}
              type="button"
              className="qgp-btn qgp-btn-sm"
              onClick={() => void sendGm({ type: 'setWeather', weather: w.id })}
            >
              {w.label}
            </button>
          ))}
          <button type="button" className="qgp-btn qgp-btn-sm" onClick={() => void sendGm({ type: 'addBots' })}>
            +4 AI quads
          </button>
        </div>
      </header>

      {copyStatus === 'failed' && room.phase !== 'LOBBY' ? (
        <p className="mono" style={{ overflowWrap: 'anywhere' }}>{joinUrl}</p>
      ) : null}

      {error ? (
        <div role="alert" className="qgp-alert-banner danger" style={{ marginBottom: 12 }}>
          {error}
        </div>
      ) : null}

      {/* PHASE 1: LOBBY */}
      {room.phase === 'LOBBY' ? (
        <section className="qgp-grid-main">
          <div className="qgp-col">
            <QuadCanvas
              state={{ mode: 'lobby', weather: room.weather, build: DEFAULT_BUILD, playerColor: '#f2b632' }}
              fill
              topLeftLabel={`Room ${room.code}`}
              topRightLabel={`Weather · ${displayTag(room.weather)}`}
              bottomLeftLabel="Formation ready"
              bottomRightLabel="Projector"
              ariaLabel="Skydeck Lobby 3D Formation"
            />
            <div className="qgp-card">
              <div className="qgp-section-head">
                <span className="qgp-eyebrow">Lobby</span>
                <h2>Connected engineers ({playersList.length})</h2>
                <p className="qgp-subtext">Scan the QR code or enter the room code to join.</p>
              </div>
              {pager}
              {playersList.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  Waiting for engineers to join on their phones or laptops — or click <strong>+4 AI quads</strong>{' '}
                  above to test solo immediately.
                </p>
              ) : (
                <div className="qgp-row">
                  {visiblePlayers.map((p) => (
                    <span key={p.id} className="qgp-pill">
                      <span className="led" style={{ color: p.color }} />
                      <span>{p.username}</span>
                      <span className="mono">· Budget {p.sponsorBudget} pts</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="qgp-card qgp-col" style={{ alignItems: 'center', textAlign: 'center' }}>
            <h2 className="qgp-card-title" style={{ width: '100%' }}>
              <span>Scan to join</span>
              <span className="mono">/play</span>
            </h2>
            <div style={{ padding: 10, background: '#fff', borderRadius: 14 }}>
              <QrCodeSvg value={joinUrl} size={196} />
            </div>
            <div>
              <div className="qgp-eyebrow">Room code</div>
              <strong className="mono" style={{ fontSize: 'clamp(1.6rem, 8vw, 2.4rem)', letterSpacing: '.12em' }}>
                {room.code}
              </strong>
            </div>
            <div
              className="mono"
              style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)', wordBreak: 'break-all' }}
            >
              {joinUrl}
            </div>
            <div className="qgp-row" style={{ width: '100%', marginTop: 8 }}>
              <button
                type="button"
                className="qgp-btn qgp-btn-primary"
                style={{ flex: 1 }}
                onClick={() => void sendGm({ type: 'setPhase', phase: 'RECAP_QUIZ' })}
              >
                Start lesson recap
              </button>
              <button
                type="button"
                className="qgp-btn"
                onClick={() => void sendGm({ type: 'setPhase', phase: 'GARAGE_DYNO' })}
              >
                Skip to garage
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* PHASE 2: RECAP_QUIZ (8 Custom 3D Bootstrap-Upwards Lessons) */}
      {room.phase === 'RECAP_QUIZ' ? (
        <section className="teaching" data-detail={detail}>
          <header>
            <select
              className="qgp-input"
              aria-label="Lesson"
              value={lesson.id}
              onChange={(e) => void sendGm({ type: 'setLesson', lessonIndex: Number(e.target.value) })}
            >
              {LESSONS.map((l) => (
                <option value={l.id} key={l.id}>
                  L{l.id + 1}/{LESSONS.length} · {l.chapterTag} · {l.title}
                </option>
              ))}
            </select>
            <button
              className="qgp-btn"
              aria-label="Previous lesson"
              disabled={!lesson.id}
              onClick={() => void sendGm({ type: 'setLesson', lessonIndex: lesson.id - 1 })}
            >
              ←
            </button>
            <button
              className="qgp-btn"
              aria-label="Next lesson"
              disabled={lesson.id === LESSONS.length - 1}
              onClick={() => void sendGm({ type: 'setLesson', lessonIndex: lesson.id + 1 })}
            >
              →
            </button>
            <button
              className="qgp-btn"
              disabled={rung === 0 || rung === 3}
              aria-pressed={altActive}
              onClick={() => void sendGm(normalizeBeat
                ? { type: 'setLessonRung', rung: 1, lessonSubBeat: subBeat ? 0 : 1 }
                : { type: 'toggleAltView' })}
            >
              {lesson.id === 7
                ? altActive ? 'Bowls normalized' : 'Normalize bowls'
                : altActive ? 'Alt 3D synced' : 'Alt 3D angle'}
            </button>
            <button className="qgp-btn" onClick={() => void sendGm(garage)}>
              Skip to Garage
            </button>
            <button className="qgp-btn details" aria-pressed={detail} onClick={() => setDetail(!detail)}>
              {detail ? 'Stage' : 'Details'}
            </button>
          </header>
          {rung === 0 ? (
            <BookIdeaStage lessonId={lesson.id} subBeat={subBeat} compact />
          ) : rung === 3 ? (
            <div className="equation-stage"><EquationAnatomy lessonId={lesson.id} compact={compact} /></div>
          ) : (
            <QuadCanvas
              state={{
                mode: 'lesson',
                lessonIndex: lesson.id,
                lessonRung: rung,
                lessonSubBeat: subBeat,
                lessonRevealed: room.lessonRevealed,
                lessonAltView: !normalizeBeat && altActive,
                weather: room.weather,
                build: DEFAULT_BUILD,
              }}
              interactiveOrbit
              fill
              topLeftLabel={`L${lesson.id + 1} · ${lesson.chapterTag}`}
              topRightLabel={rung === 1
                ? `2${visBeats.length === 2 ? (subBeat ? 'b' : 'a') : ''} · Visualise 3D`
                : rung === 2 ? '3 · Poll' : '4 · Equation'}
              splitLabels={visualLabels(lesson, rung, subBeat)}
              ariaLabel={`3D Interactive Lesson ${lesson.id + 1}: ${lesson.title}`}
            />
          )}

          <aside className="qgp-card deck">
            <div className="beats">
              {(['Book Idea', 'Visualise 3D', 'Poll', 'Equation'] as const).map((label, i) => (
                <button
                  type="button"
                  key={label}
                  aria-current={i === rung ? 'step' : undefined}
                  onClick={() => void sendGm({ type: 'setLessonRung', rung: i as 0 | 1 | 2 | 3 })}
                >
                  {i + 1}. {label}
                </button>
              ))}
            </div>
            <div className="sync" role="status">
              PLAYERS SEE:{' '}
              {rung < 2
                ? cue.label.split(' — ')[0]
                : rung === 2
                  ? `Live Poll ${revealed ? 'REVEALED' : 'OPEN'} (${tally})`
                  : 'Equation & Quads'}
            </div>
            <div key={`${lesson.id}-${rung}-${subBeat}`} className="prompts" data-poll={rung === 2}>
              {rung < 2 && (
                <>
                  <div className="point">
                    <span className="qgp-eyebrow">1 · {rung === 0 ? 'Book idea' : 'Point at 3D'}</span>
                    <span>{rung === 0 ? book.label.split(' — ')[1] : visual.pointAt}</span>
                  </div>
                  <div className="script-box">
                    <div className="script-head">
                      <span className="qgp-eyebrow">2 · Say to the room</span>
                      <div className="script-mode" role="group" aria-label="Speaker note view">
                        <button
                          type="button"
                          aria-pressed={noteView === 'script'}
                          onClick={() => setNoteView('script')}
                        >
                          Script
                        </button>
                        <button
                          type="button"
                          aria-pressed={noteView === 'bullets'}
                          onClick={() => setNoteView('bullets')}
                        >
                          Bullets
                        </button>
                      </div>
                    </div>
                    {noteView === 'script' ? (
                      <SpokenScript text={cue.speakerNote} />
                    ) : (
                      <ul>
                        {cue.sayBullets.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {rung === 0 ? (
                    <div className="ask">
                      <span className="qgp-eyebrow">3 · Ask out loud</span>
                      <span>{book.askRoom}</span>
                    </div>
                  ) : (
                    <div className="caution">
                      <span className="qgp-eyebrow">3 · {visual.caveat ? 'Limit' : 'Observe'}</span>
                      <span>{visual.caveat ?? visual.label.split(' — ')[1]}</span>
                    </div>
                  )}
                </>
              )}
              {rung === 2 && (
                <>
                  <strong className="poll-q">{lesson.rung3Question}</strong>
                  {lesson.options.map((opt) => {
                    const count = voteCounts[opt.id];
                    const percent = Math.round((count * 100) / (totalVotes || 1));
                    return (
                      <button
                        className="vote"
                        key={opt.id}
                        disabled={!revealed}
                        data-correct={revealed && opt.correct}
                        aria-pressed={revealed && explained === opt.id}
                        style={{
                          backgroundImage: `linear-gradient(90deg,#334354 ${percent}%,transparent ${percent}%)`,
                        }}
                        onClick={() => setDiagnosis(opt.id)}
                      >
                        <span>
                          <b>
                            {revealed && opt.correct && '✓ '}
                            {opt.id} ·{' '}
                          </b>
                          {opt.label}
                        </span>
                        <b>
                          {count} · {percent}%
                        </b>
                      </button>
                    );
                  })}
                  {revealed ? (
                    <div className="script-box">
                      <div className="qgp-eyebrow">Answer {explained} · Diagnosis</div>
                      <p className="speaker-note">
                        {lesson.options.find((opt) => opt.id === explained)?.diagnosticFeedback}
                      </p>
                      <div className="caution">
                        <span className="qgp-eyebrow">Watch out for</span>
                        <span>{beat3Poll.watchFor}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="point">
                      <span className="qgp-eyebrow">While they vote</span>
                      <span>{beat3Poll.speakerNote ?? beat3Poll.hostCue}</span>
                    </div>
                  )}
                </>
              )}
              {rung === 3 && (
                <>
                  <div className="concept-head">
                    <span className="qgp-eyebrow">1 · In the book · {lesson.bookTieIn}</span>
                    <h2>{beat4Name.conceptName}</h2>
                  </div>
                  <div className="script-box">
                    <div className="script-head">
                      <span className="qgp-eyebrow">2 · Wrap-up</span>
                      <div className="script-mode" role="group" aria-label="Speaker note view">
                        <button
                          type="button"
                          aria-pressed={noteView === 'script'}
                          onClick={() => setNoteView('script')}
                        >
                          Script
                        </button>
                        <button
                          type="button"
                          aria-pressed={noteView === 'bullets'}
                          onClick={() => setNoteView('bullets')}
                        >
                          Bullets
                        </button>
                      </div>
                    </div>
                    {noteView === 'script' ? (
                      <SpokenScript text={beat4Name.speakerNote} />
                    ) : (
                      <ul>
                        {beat4Name.sayBullets.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="bridge">
                    <span className="qgp-eyebrow">3 · In the Garage next</span>
                    <span>{beat4Name.garageBridge}</span>
                  </div>
                  <small>{lesson.citation}</small>
                </>
              )}
            </div>
            <footer>
              <button
                className="qgp-btn"
                disabled={!rung && !subBeat}
                onClick={() => void sendGm(backAction)}
              >
                ← Back
              </button>
              <button className="qgp-btn qgp-btn-primary" onClick={() => void sendGm(nextAction)}>
                {nextLabel} →
              </button>
            </footer>
          </aside>
        </section>
      ) : null}

      {/* PHASE 3: GARAGE_DYNO (Live Pit Wall) */}
      {room.phase === 'GARAGE_DYNO' ? (
        <section className="qgp-grid-main">
          <div className="qgp-card qgp-col">
            <div className="qgp-section-head">
              <span className="qgp-eyebrow">Garage · Heat {room.heat}</span>
              <h2 className="qgp-row">
                Pit Wall
                <span className="qgp-pill mono">
                  {playersList.filter((p) => p.armed).length}/{playersList.length} armed
                </span>
              </h2>
              <p className="qgp-subtext">Select an engineer to inspect their quad before launching the race.</p>
            </div>

            {playersList.length === 0 ? (
              <div className="qgp-alert-banner warn">
                No quads in garage yet. Have students join <strong>/play?code={room.code}</strong> or click{' '}
                <strong>+4 AI quads</strong>.
              </div>
            ) : (
              <div className="qgp-grid-2">
                {visiblePlayers.map((p) => {
                  const c = evaluateBuildConstraints(p.build, p.sponsorBudget);
                  const viewing = garageFocusPlayer?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="qgp-card pit-card"
                      aria-pressed={viewing}
                      onClick={() => setPreviewPlayerId(p.id)}
                    >
                      <span className="qgp-row toolbar">
                        <strong className="qgp-row">
                          <span className="led" style={{ color: p.color }} />
                          {p.username}
                        </strong>
                        <span className={`qgp-pill ${p.armed ? 'good' : 'warn'}`}>
                          {p.armed ? 'Armed' : 'Tuning'}
                        </span>
                      </span>
                      <span className="spec-grid">
                        <span>
                          <small>Airframe</small>
                          {labelFor('chassis', p.build.chassis)}
                        </span>
                        <span>
                          <small>Controller</small>
                          {labelFor('brain', p.build.brain)}
                        </span>
                        <span className="mono">
                          <small>Budget</small>
                          {c.spentPoints} / {p.sponsorBudget} pts
                        </span>
                        <span className="mono">
                          <small>Gains</small>
                          {gainLabel(p.build)}
                        </span>
                      </span>
                      <span className="qgp-row toolbar pit-footer">
                        <span
                          className={`qgp-pill ${!c.canArm ? 'danger' : c.statusTag === 'SAFE' ? 'good' : 'warn'}`}
                        >
                          {c.algebraicLoopBlocked ? 'Blocked · Loop' : buildStatus[c.statusTag]}
                          {c.canArm && ` · Dyno ${3 - p.dynoPokesLeft}/3`}
                        </span>
                        <span className="inspect">{viewing ? 'Viewing in 3D' : 'Inspect 3D →'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="qgp-row toolbar">
              {pager}
              <button
                type="button"
                className="qgp-btn qgp-btn-primary"
                style={{ flex: 1 }}
                disabled={playersList.length === 0}
                onClick={() => void sendGm({ type: 'startRace' })}
              >
                Launch Heat {room.heat} race
              </button>
            </div>
          </div>

          <div className="qgp-col">
            <div className="qgp-row toolbar">
              <h2>3D inspector</h2>
              <button
                type="button"
                className="qgp-btn"
                aria-pressed={explodedView}
                data-testid="gm-toggle-exploded"
                onClick={() => setExplodedView((v) => !v)}
              >
                Exploded view
              </button>
            </div>
            <QuadCanvas
              state={{
                mode: 'garage',
                exploded: explodedView,
                build: garageFocusPlayer?.build ?? DEFAULT_BUILD,
                constraints: garageFocusConstraints,
                playerColor: garageFocusPlayer?.color ?? '#f2b632',
                weather: room.weather
              }}
              fill
              interactiveOrbit
              topLeftLabel={garageFocusPlayer ? `Inspect · ${garageFocusPlayer.username}` : 'Bench preview'}
              topRightLabel="Drag to orbit"
              bottomLeftLabel={`${garageFocusConstraints.massKg.toFixed(2)} kg · ω₀ ${garageFocusConstraints.omega0.toFixed(1)}`}
              bottomRightLabel={buildStatus[garageFocusConstraints.statusTag]}
              ariaLabel="Live 3D Pit Wall Quadcopter Inspection"
            />
          </div>
        </section>
      ) : null}

      {/* PHASE 4: RACE_HEAT (60fps 5-Zone Skydeck Broadcast) */}
      {room.phase === 'RACE_HEAT' ? (
        <section className="qgp-grid-main">
          <div className="qgp-col">
            <QuadCanvas
              state={{
                mode: 'race',
                weather: room.weather,
                drones: currentFrame,
                cameraMode,
                focusPlayerId: sortedLiveFrame[0]?.playerId ?? null
              }}
              fill
              topLeftLabel={`Heat ${room.heat} · T+${currentTimeS.toFixed(1)}s`}
              topRightLabel={`${displayTag(cameraMode)} cam · ${displayTag(room.weather)}`}
              bottomLeftLabel={`Seed ${room.raceSeed}`}
              bottomRightLabel={
                sortedLiveFrame[0]
                  ? `Leader: ${sortedLiveFrame[0].username} · Z${sortedLiveFrame[0].zone}`
                  : 'Ready'
              }
              ariaLabel="Live 3D 5-Zone Skydeck Quadcopter Race Broadcast"
            />

            <div className="qgp-card">
              <div className="qgp-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <div className="qgp-tabs" role="tablist" aria-label="Race camera" onKeyDown={tabKeys}>
                  {(['broadcast', 'leader', 'chaos'] as const).map((mode, index) => (
                    <button
                      type="button"
                      key={mode}
                      role="tab"
                      className={mode === 'chaos' ? 'qgp-tab danger' : 'qgp-tab'}
                      aria-selected={cameraMode === mode}
                      tabIndex={cameraMode === mode ? 0 : -1}
                      onClick={() => setCameraMode(mode)}
                    >
                      {['Broadcast wide', 'Leader cam', 'Chaos cam'][index]}
                    </button>
                  ))}
                </div>

                <div className="qgp-row">
                  <button type="button" className="qgp-btn qgp-btn-sm" onClick={() => setPlaying((p) => !p)}>
                    {playing ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    className="qgp-btn qgp-btn-sm"
                    onClick={() => {
                      setFrameIdx(0);
                      setPlaying(true);
                    }}
                  >
                    Restart
                  </button>
                  <button
                    type="button"
                    className="qgp-btn qgp-btn-sm qgp-btn-primary"
                    onClick={() => void sendGm({ type: 'setPhase', phase: 'ABSTRACTION_REPLAY' })}
                  >
                    Review replay
                  </button>
                </div>
              </div>

              {raceSim ? (
                <input
                  type="range"
                  className="qgp-slider"
                  aria-label="Race playback timeline scrubber"
                  min={0}
                  max={Math.max(1, raceSim.frames.length - 1)}
                  value={frameIdx}
                  onChange={(e) => {
                    setPlaying(false);
                    setFrameIdx(Number(e.target.value));
                  }}
                />
              ) : null}

              <div className="qgp-row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
                {TRACK_ZONES.map((z) => (
                  <span key={z.zone} className="qgp-pill">
                    Z{z.zone} {z.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="qgp-col">
            <div className="qgp-card">
              <div className="qgp-section-head">
                <span className="qgp-eyebrow">Race telemetry</span>
                <h2 className="qgp-row">
                  Live standings
                  <span className="qgp-pill mono">Time {currentTimeS.toFixed(1)}s</span>
                </h2>
                <p className="qgp-subtext">Track each quad’s position, progress and flight status.</p>
              </div>
              {pager}
              <div className="qgp-col" style={{ gap: 6 }}>
                {sortedLiveFrame.slice(start, start + pageSize).map((d, idx) => (
                  <div
                    key={d.playerId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: 'var(--surface-inset)',
                      boxShadow: 'var(--well)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div className="qgp-row" style={{ gap: 6 }}>
                      <span className="mono" style={{ color: 'var(--ink-secondary)', width: 20 }}>
                        #{start + idx + 1}
                      </span>
                      <span className="led" style={{ color: d.color }} />
                      <strong style={{ fontSize: '0.86rem' }}>{d.username}</strong>
                    </div>
                    <div className="qgp-row" style={{ gap: 6 }}>
                      <span className="mono" style={{ fontSize: '0.8125rem', color: 'var(--ink-secondary)' }}>
                        Z{d.zone} · {Math.round(d.progress * 100)}%
                      </span>
                      <FlightStatus pose={d} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="qgp-card">
              <h2 className="qgp-card-title">Flight events</h2>
              {activeEvents.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                  All quads launched off the Skydeck ramp...
                </p>
              ) : (
                <div className="qgp-col" style={{ gap: 6 }}>
                  {activeEvents.map((ev, i) => (
                    <div
                      key={`${ev.t}-${ev.playerId}-${i}`}
                      className={`qgp-alert-banner ${ev.severity}`}
                      style={{ padding: '7px 9px', fontSize: '0.8125rem' }}
                    >
                      <span className="mono">[{ev.t.toFixed(1)}s]</span> {ev.username}: {ev.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* PHASE 5: ABSTRACTION_REPLAY (Split-Screen Skydeck vs. AR Lyapunov Bowls) */}
      {room.phase === 'ABSTRACTION_REPLAY' ? (
        <section className="qgp-col">
          <div className="qgp-card qgp-col replay">
            <div className="qgp-row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="qgp-section-head">
                <span className="qgp-eyebrow">Replay · Ch. 3.3</span>
                <h2>Flight replay and Lyapunov energy</h2>
                <p className="qgp-subtext">Normalize the scale to compare how quickly different quads recover.</p>
              </div>
            </div>

            <QuadCanvas
              state={{
                mode: 'replay',
                weather: room.weather,
                replayLeft,
                replayRight,
                replayProgress,
                replayNormalized: room.replayNormalized
              }}
              fill
              topLeftLabel="Skydeck"
              topRightLabel={room.replayNormalized ? 'Normalized' : 'Lyapunov V(x)'}
              splitLabels={[
                `Physical: ${replayLeft?.username ?? '—'} vs ${replayRight?.username ?? '—'}`,
                room.replayNormalized ? 'Dimensionless bowls' : 'Mass-scaled bowls'
              ]}
              ariaLabel="Split-Screen Physical Replay vs 3D AR Lyapunov Energy Bowls"
            />

            <div className="qgp-row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
              <div className="qgp-row">
                <button
                  type="button"
                  className="qgp-btn"
                  aria-pressed={room.replayNormalized}
                  onClick={() =>
                    void sendGm({
                      type: 'setReplay',
                      pair: replayLeft && replayRight ? [replayLeft.playerId, replayRight.playerId] : null,
                      normalized: !room.replayNormalized
                    })
                  }
                >
                  {room.replayNormalized ? 'Scale normalized' : 'Normalize scale'}
                </button>
                <button type="button" className="qgp-btn qgp-btn-sm" onClick={() => setReplayPlaying((p) => !p)}>
                  {replayPlaying ? 'Pause' : 'Play'}
                </button>
              </div>
              <div className="qgp-row">
                <label className="qgp-subtext">
                  Compare A:
                  <select
                    className="qgp-input"
                    value={replayLeft?.playerId ?? ''}
                    onChange={(e) =>
                      void sendGm({
                        type: 'setReplay',
                        pair: [e.target.value, replayRight?.playerId ?? e.target.value],
                        normalized: room.replayNormalized
                      })
                    }
                  >
                    {outcomes.map((o) => (
                      <option key={o.playerId} value={o.playerId}>
                        #{o.rank} {o.username}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="qgp-subtext">
                  vs B:
                  <select
                    className="qgp-input"
                    value={replayRight?.playerId ?? ''}
                    onChange={(e) =>
                      void sendGm({
                        type: 'setReplay',
                        pair: [replayLeft?.playerId ?? e.target.value, e.target.value],
                        normalized: room.replayNormalized
                      })
                    }
                  >
                    {outcomes.map((o) => (
                      <option key={o.playerId} value={o.playerId}>
                        #{o.rank} {o.username}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="qgp-row">
                <button
                  type="button"
                  className="qgp-btn"
                  onClick={() => void sendGm({ type: 'startPitStop', weather: 'GALE_WIND' })}
                >
                  Heat 2 pit stop · Gale
                </button>
                <button
                  type="button"
                  className="qgp-btn qgp-btn-primary"
                  onClick={() => void sendGm({ type: 'setPhase', phase: 'PODIUM' })}
                >
                  Reveal podium
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* PHASE 6: PODIUM */}
      {room.phase === 'PODIUM' ? (
        <section className="qgp-col">
          <div className="qgp-row toolbar">
            <div className="qgp-tabs" role="tablist" aria-label="Podium view" onKeyDown={tabKeys}>
              <button
                type="button"
                role="tab"
                className="qgp-tab"
                aria-selected={podiumTab === 'standings'}
                tabIndex={podiumTab === 'standings' ? 0 : -1}
                onClick={() => setPodiumTab('standings')}
              >
                Podium &amp; standings
              </button>
              <button
                type="button"
                role="tab"
                className="qgp-tab"
                aria-selected={podiumTab === 'capstone'}
                tabIndex={podiumTab === 'capstone' ? 0 : -1}
                onClick={() => setPodiumTab('capstone')}
              >
                Book capstone · Ch. 1–3
              </button>
            </div>
            <button
              className="qgp-btn"
              onClick={() => void sendGm({ type: 'setPhase', phase: 'LOBBY' })}
            >
              Return to lobby
            </button>
          </div>

          {podiumTab === 'capstone' ? (
            <BookCapstone
              isGm
              raceProof={
                raceSim?.awards.overallChampion
                  ? `Champion ${raceSim.awards.overallChampion.username} (${raceSim.awards.overallChampion.totalScore} pts) · ${
                      raceSim.awards.fermiSimplicity
                        ? `Fermi Simplicity: ${raceSim.awards.fermiSimplicity.username} (${raceSim.awards.fermiSimplicity.spentPoints} pts)`
                        : `${outcomes.filter((o) => o.finishTimeS !== null).length}/${outcomes.length} finished Heat ${room.heat}`
                    }`
                  : undefined
              }
            />
          ) : (
            <>
              <div className="qgp-grid-3">
                <div className="qgp-card">
                  <h2 className="qgp-card-title">
                    <span>Fastest lap</span>
                    <span className="qgp-eyebrow">Speed</span>
                  </h2>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                    {raceSim?.awards.fastestLap?.username ?? '—'}
                  </div>
                  <div className="mono" style={{ color: 'var(--ink-secondary)', marginTop: 4 }}>
                    {raceSim?.awards.fastestLap?.finishTimeS
                      ? `${raceSim.awards.fastestLap.finishTimeS.toFixed(2)}s`
                      : 'No finisher'}
                  </div>
                </div>

                <div className="qgp-card">
                  <h2 className="qgp-card-title">
                    <span>Fermi simplicity award</span>
                    <span className="qgp-eyebrow">&lt; {RACE_TIME_CUT_S}s cutoff</span>
                  </h2>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                    {raceSim?.awards.fermiSimplicity?.username ?? '—'}
                  </div>
                  <div className="mono" style={{ color: 'var(--ink-primary)', marginTop: 4 }}>
                    {raceSim?.awards.fermiSimplicity
                      ? `${raceSim.awards.fermiSimplicity.spentPoints} pts · +${raceSim.awards.fermiSimplicity.simplicityBonusPct}% bonus`
                      : 'Requires valid finish < 52s'}
                  </div>
                </div>

                <div className="qgp-card">
                  <h2 className="qgp-card-title">
                    <span>Grand Prix champion</span>
                    <span className="qgp-eyebrow">Champion</span>
                  </h2>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                    {raceSim?.awards.overallChampion?.username ?? '—'}
                  </div>
                  <div className="mono" style={{ color: 'var(--accent-gold)', marginTop: 4 }}>
                    {raceSim?.awards.overallChampion ? `${raceSim.awards.overallChampion.totalScore} pts` : '—'}
                  </div>
                </div>
              </div>

              <div className="qgp-card">
                <div className="qgp-section-head">
                  <span className="qgp-eyebrow">Podium · Heat {room.heat}</span>
                  <h2>Standings and diagnosis</h2>
                  <p className="qgp-subtext">
                    Compare finish times, build costs and bonuses to see how each engineer scored.
                  </p>
                </div>
                <div className="qgp-table-wrap">
                  <table className="qgp-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Engineer</th>
                        <th>Time</th>
                        <th>Cost</th>
                        <th>Fermi bonus</th>
                        <th>Avg. error</th>
                        <th>Score</th>
                        <th>Diagnosis</th>
                      </tr>
                    </thead>
                    <tbody>
                      {outcomes.slice(start, start + pageSize).map((o) => (
                        <tr key={o.playerId}>
                          <td data-label="Rank" className="mono">
                            #{o.rank}
                          </td>
                          <td data-label="Engineer">
                            <strong className="qgp-row">
                              <span className="led" style={{ color: o.color }} />
                              {o.username}
                            </strong>
                          </td>
                          <td data-label="Time" className="mono">
                            {o.finishTimeS !== null ? `${o.finishTimeS.toFixed(2)}s` : 'DNF'}
                          </td>
                          <td data-label="Cost" className="mono">
                            {o.spentPoints} pt
                          </td>
                          <td data-label="Fermi bonus" className="mono">
                            <span className="qgp-pill">Bonus +{o.simplicityBonusPct}%</span>
                          </td>
                          <td data-label="Avg. error" className="mono">
                            {o.avgErrorM.toFixed(2)} m
                          </td>
                          <td data-label="Score" className="mono" style={{ fontWeight: 700 }}>
                            {o.totalScore}
                          </td>
                          <td data-label="Diagnosis" style={{ color: 'var(--ink-secondary)' }}>
                            {o.autopsyHeadline}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <footer className="qgp-row toolbar">
                  {pager}
                  <button
                    className="qgp-btn qgp-btn-primary"
                    onClick={() => setPodiumTab('capstone')}
                  >
                    Open Book Capstone (Ch. 1–3) →
                  </button>
                </footer>
              </div>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}

export default function GameMasterPage(): React.ReactElement {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="qgp-shell">
          <h1>Loading Game Master console…</h1>
        </main>
      }
    >
      <GameMasterInner />
    </Suspense>
  );
}

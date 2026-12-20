'use client';

/**
 * Quadcopter Grand Prix — Mission Control Landing Hub.
 * Launch Game Master (/gm), Join as Engineer (/play), or spin up an Instant Solo Demo with 4 AI Quads.
 */

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { QuadCanvas, tabKeys } from '@/components/QuadCanvas';
import { DEFAULT_BUILD } from '@/sim/catalog';

export default function HomePage(): React.ReactElement {
  const [role, setRole] = useState('Host');
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'gm' | 'demo-gm' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const launchRoom = async (seedBots: boolean): Promise<void> => {
    setError(null);
    setBusy(seedBots ? 'demo-gm' : 'gm');
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedBots })
      });
      const data = (await res.json()) as { room?: { code: string }; error?: string };
      if (!res.ok || !data.room) throw new Error(data.error || 'Could not create room');
      router.push(`/gm?code=${data.room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room');
      setBusy(null);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = joinCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    router.push(cleaned ? `/play?code=${cleaned}` : '/play');
  };

  return (
    <main id="main-content" className="qgp-shell home">
      <header className="qgp-row mast">
        <strong>QNX / Skydeck</strong>
        <span>Feedback systems</span>
      </header>
      <div className="qgp-section-head">
        <span className="qgp-eyebrow">Flight school · Chapters 1–3</span>
        <h1>Quadcopter Grand Prix</h1>
        <p className="qgp-subtext">
          Build a flight controller. See how it handles five zones of wind, tight turns and turbulence.
        </p>
      </div>
      <section className="qgp-grid-main">
        <div className="qgp-col">
          <QuadCanvas
            state={{ mode: 'lobby', weather: 'CALM', build: DEFAULT_BUILD, playerColor: '#f2b632' }}
            fill
            topLeftLabel="Skydeck"
            topRightLabel="Formation flight"
            ariaLabel="Live 3D preview of quads flying in formation"
          />
          <ol className="course">
            <li>Earn points in eight lessons</li>
            <li>Build and test your quad</li>
            <li>Race and review the replay</li>
          </ol>
        </div>
        <div className="qgp-card qgp-col entry" data-role={role}>
          <div className="qgp-tabs mobile" role="tablist" aria-label="Choose role" onKeyDown={tabKeys}>
            {['Host', 'Join', 'Solo'].map((item) => (
              <button
                key={item}
                role="tab"
                className="qgp-tab"
                aria-selected={role === item}
                tabIndex={role === item ? 0 : -1}
                onClick={() => setRole(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <section>
            <div className="qgp-section-head">
              <span className="qgp-eyebrow">Game Master</span>
              <h2>Host a room</h2>
              <p className="qgp-subtext">
                Show the QR code on a projector so everyone can join from their own device.
              </p>
            </div>
            <button
              className="qgp-btn qgp-btn-primary"
              disabled={!!busy}
              onClick={() => void launchRoom(false)}
            >
              {busy === 'gm' ? 'Creating room…' : 'Create room as Game Master'}
            </button>
          </section>
          <form onSubmit={handleJoinSubmit}>
            <div className="qgp-section-head">
              <span className="qgp-eyebrow">Pit crew</span>
              <h2>Join a room</h2>
              <p className="qgp-subtext">Enter the code on the projector to build your quad.</p>
            </div>
            <label htmlFor="room-code-input">Room code</label>
            <div className="qgp-row">
              <input
                id="room-code-input"
                className="qgp-input mono"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="SKY7"
                maxLength={6}
              />
              <button className="qgp-btn">Join room</button>
            </div>
          </form>
          <section>
            <div className="qgp-section-head">
              <span className="qgp-eyebrow">Demo</span>
              <h2>Practice solo</h2>
              <p className="qgp-subtext">Run all eight lessons and race four AI quads. To play too, open the player view in a second tab and enter your demo code.</p>
            </div>
            <div className="qgp-row">
              <button className="qgp-btn" disabled={!!busy} onClick={() => void launchRoom(true)}>
                {busy === 'demo-gm' ? 'Starting…' : 'Start solo walkthrough'}
              </button>
              <a className="qgp-btn" href="/play" target="_blank" rel="noopener">
                Open player view ↗
              </a>
            </div>
          </section>
          {error && (
            <div role="alert" className="qgp-alert-banner danger">
              {error}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

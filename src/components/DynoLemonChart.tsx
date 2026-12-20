'use client';

/**
 * Clean 2D Safe Operating Zone (Uncertainty Lemon Fig. 3.5b) + Real vs. Nominal Oscilloscope.
 * Separated cleanly from the physical 3D rooftop hover bench for instant visual clarity.
 */

import React from 'react';
import type { BuildConstraintSummary, DynoPin } from '@/sim/types';

export function DynoLemonChart({
  constraints,
  pins
}: {
  constraints: BuildConstraintSummary;
  pins: DynoPin[];
}): React.ReactElement {
  const W = 420;
  const H = 230;
  const padL = 46;
  const padR = 18;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (normX: number): number => padL + Math.max(0, Math.min(1, normX)) * plotW;
  const toY = (normY: number): number => padT + (1 - Math.max(0, Math.min(1, normY))) * plotH;

  const wallX = toX(constraints.lemonLagWallX);
  const ceilY = toY(constraints.lemonCeilY);
  const floorY = toY(constraints.lemonFloorY);
  const opX = toX(constraints.lemonX);
  const opY = toY(constraints.lemonY);

  // Lemon safe envelope path spanning from left edge to lag wall between floor and ceiling
  const leftX = toX(0.08);
  const midX = (leftX + wallX) * 0.5;
  const midY = (ceilY + floorY) * 0.5;
  const lemonPath = `M ${leftX} ${midY} C ${leftX + (wallX - leftX) * 0.25} ${ceilY + 2} ${leftX + (wallX - leftX) * 0.75} ${ceilY + 2} ${wallX} ${midY} C ${leftX + (wallX - leftX) * 0.75} ${floorY - 2} ${leftX + (wallX - leftX) * 0.25} ${floorY - 2} ${leftX} ${midY} Z`;

  const latestPin = pins.length > 0 ? pins[pins.length - 1] : null;

  // Oscilloscope path helpers
  const oW = 420;
  const oH = 118;
  const oPadX = 16;
  const oPadY = 14;
  const buildPolyline = (pick: (s: { t: number; nominal: number; real: number }) => number): string => {
    if (!latestPin || latestPin.samples.length === 0) return '';
    let minV = -0.5;
    let maxV = 1.25;
    for (const s of latestPin.samples) {
      minV = Math.min(minV, s.nominal, s.real);
      maxV = Math.max(maxV, s.nominal, s.real);
    }
    const span = Math.max(0.5, maxV - minV);
    return latestPin.samples
      .map((s, idx) => {
        const x = oPadX + (idx / Math.max(1, latestPin.samples.length - 1)) * (oW - oPadX * 2);
        const y = oPadY + (1 - (pick(s) - minV) / span) * (oH - oPadY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="charts">
      <div className="qgp-card plot">
        <div className="qgp-section-head">
          <span className="qgp-eyebrow">Dyno · Fig. 3.5b</span>
          <h2 className="qgp-row">
            Safe operating zone
            <span className={`qgp-pill mono ${constraints.lagMargin < 0.03 ? 'warn' : 'good'}`}>
              Lag margin {Math.round(constraints.lagMargin * 100)}%
            </span>
          </h2>
          <p className="qgp-subtext">
            Keep the gold dot inside the outlined area to avoid excess lag, noise or thrust limits.
          </p>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="2D Safe Operating Zone chart showing thrust ceiling, IMU floor, propwash lag wall, and dyno pins"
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
          {/* Grid lines */}
          {[0.25, 0.5, 0.75].map((g) => (
            <g key={g} stroke="rgba(255,255,255,0.06)" strokeWidth={1}>
              <line x1={padL} y1={toY(g)} x2={W - padR} y2={toY(g)} />
              <line x1={toX(g)} y1={padT} x2={toX(g)} y2={H - padB} />
            </g>
          ))}

          {/* Thrust ceiling hazard zone */}
          <rect x={padL} y={padT} width={plotW} height={Math.max(0, ceilY - padT)} fill="rgba(255,255,255,.05)" />
          <line
            x1={padL}
            y1={ceilY}
            x2={W - padR}
            y2={ceilY}
            stroke="var(--ink-secondary)"
            strokeDasharray="5 4"
            strokeWidth={1.5}
          />
          <text x={padL + 6} y={ceilY - 5} fill="var(--ink-secondary)" fontSize="13" fontFamily="var(--font-mono)">
            Thrust limit ({constraints.thrustCeilingN} N)
          </text>

          {/* IMU noise floor band */}
          <rect
            x={padL}
            y={floorY}
            width={plotW}
            height={Math.max(0, H - padB - floorY)}
            fill="rgba(255,255,255,.05)"
          />
          <line
            x1={padL}
            y1={floorY}
            x2={W - padR}
            y2={floorY}
            stroke="var(--ink-secondary)"
            strokeDasharray="4 4"
            strokeWidth={1.2}
          />
          <text
            x={padL + 6}
            y={Math.min(H - padB - 4, floorY + 12)}
            fill="var(--ink-secondary)"
            fontSize="13"
            fontFamily="var(--font-mono)"
          >
            IMU noise
          </text>

          {/* Propwash lag wall */}
          <rect
            x={wallX}
            y={padT}
            width={Math.max(0, W - padR - wallX)}
            height={plotH}
            fill="rgba(255,255,255,.08)"
          />
          <line
            x1={wallX}
            y1={padT}
            x2={wallX}
            y2={H - padB}
            stroke="var(--ink-secondary)"
            strokeDasharray="5 3"
            strokeWidth={1.6}
          />
          <text
            x={wallX - 6}
            y={padT + 13}
            textAnchor="end"
            fill="var(--ink-secondary)"
            fontSize="13"
            fontFamily="var(--font-mono)"
          >
            Lag ({constraints.totalLagMs}ms) →
          </text>

          {/* Safe Operating Zone Lemon */}
          <path d={lemonPath} fill="rgba(242,182,50,.11)" stroke="var(--ink-primary)" strokeWidth={1.6} />
          <text
            x={midX}
            y={midY + 3}
            textAnchor="middle"
            fill="var(--ink-secondary)"
            fontSize="13"
            fontWeight="600"
            opacity="0.8"
          >
            ✓ Safe
          </text>

          {/* Current build operating point */}
          <circle cx={opX} cy={opY} r={6} fill="var(--accent-gold)" stroke="#050507" strokeWidth={2} />

          {/* Dropped Dyno Pins */}
          {pins.map((pin, idx) => {
            const px = toX(pin.x);
            const py = toY(pin.y);
            return (
              <g key={`${pin.testId}-${idx}`}>
                <circle cx={px} cy={py} r={8.5} fill="var(--ink-primary)" stroke="#050507" strokeWidth={2} />
                <text x={px} y={py + 3.5} textAnchor="middle" fill="#050507" fontSize="13" fontWeight="700">
                  {pin.pass ? '✓' : '✗'}
                </text>
              </g>
            );
          })}

          {/* Axes */}
          <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="rgba(255,255,255,0.28)" strokeWidth={1} />
          <line
            x1={padL}
            y1={H - padB}
            x2={W - padR}
            y2={H - padB}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={1}
          />
          <text x={(padL + W - padR) / 2} y={H - 8} textAnchor="middle" fill="var(--ink-secondary)" fontSize="13">
            Command speed / gain →
          </text>
          <text
            x={14}
            y={(padT + H - padB) / 2}
            textAnchor="middle"
            fill="var(--ink-secondary)"
            fontSize="13"
            transform={`rotate(-90 14 ${(padT + H - padB) / 2})`}
          >
            Thrust →
          </text>
        </svg>
      </div>

      <div className="qgp-card plot">
        <div className="qgp-section-head">
          <span className="qgp-eyebrow">Telemetry</span>
          <h2 className="qgp-row">
            Real vs nominal
            <span className={`qgp-pill ${!latestPin ? 'neutral' : latestPin.pass ? 'good' : 'danger'}`}>
              {latestPin
                ? `${latestPin.pass ? '✓ Pass' : '× Fail'} · RMS ${latestPin.rmsError.toFixed(3)}`
                : 'No test yet'}
            </span>
          </h2>
          <p className="qgp-subtext">Compare the quad’s response (solid line) with the target (dashed line).</p>
        </div>

        <svg
          viewBox={`0 0 ${oW} ${oH}`}
          role="img"
          aria-label="Real quadcopter response versus nominal target ghost oscilloscope trace"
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
          <line x1={oPadX} y1={oH / 2} x2={oW - oPadX} y2={oH / 2} stroke="rgba(255,255,255,0.08)" />
          {latestPin ? (
            <>
              <polyline
                fill="none"
                stroke="var(--ink-secondary)"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                points={buildPolyline((s) => s.nominal)}
              />
              <polyline
                fill="none"
                stroke="var(--accent-gold)"
                strokeWidth={2.2}
                points={buildPolyline((s) => s.real)}
              />
            </>
          ) : (
            <text x={oW / 2} y={oH / 2 + 4} textAnchor="middle" fill="var(--ink-tertiary)" fontSize="13">
              Run a test to compare responses
            </text>
          )}
        </svg>

        {latestPin ? (
          <div className={`qgp-alert-banner ${latestPin.pass ? 'good' : 'danger'}`} style={{ marginTop: 8 }}>
            <strong>{latestPin.label}:</strong> {latestPin.reason}
          </div>
        ) : null}
      </div>
    </div>
  );
}

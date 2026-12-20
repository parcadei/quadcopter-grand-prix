'use client';

/**
 * Reusable WebGL2 3D Canvas wrapper mounting Astra's QNX-extracted QuadSceneDirector.
 * Handles ResizeObserver, DPR capping (<=2), touch/pointer orbit, and clean unmount disposal.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  QuadSceneDirector,
  type SceneDirectorState,
  type SceneTelemetrySnapshot,
} from '@/engine/scene_director';

import type { BuildConstraintSummary, DronePoseFrame } from '@/sim/types';

export const buildStatus = {
  SAFE: 'Safe',
  CEILING_WARN: 'Thrust limit',
  FLOOR_WARN: 'IMU noise',
  LAG_WALL: 'Lag risk',
  ALGEBRAIC_LOOP: 'Blocked: zero lag',
  OVER_BUDGET: 'Over budget',
} satisfies Record<BuildConstraintSummary['statusTag'], string>;

export function tabKeys(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const index = tabs.findIndex((tab) => tab === event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
  next.focus();
  // Moving through GM phases must not launch a race.
  if (!event.currentTarget.hasAttribute('data-manual')) next.click();
}

export function displayTag(tag: string) {
  return tag === 'DNF' ? tag : tag.charAt(0).toUpperCase() + tag.slice(1).toLowerCase().replaceAll('_', ' ');
}

const alertColors = {
  NOMINAL: 'good',
  FEEDFORWARD_ACTIVE: 'neutral',
  THRUST_SATURATED: 'danger',
  PROPWASH_OSCILLATION: 'danger',
  FAILSAFE_ENGAGED: 'warn',
  ACRO_BOOST: 'neutral',
  EULER_FLYOFF: 'danger',
  FINISHED: 'good',
  DNF: 'danger',
};

export function FlightStatus({ pose }: { pose: DronePoseFrame }) {
  const alert = pose.dnf ? 'DNF' : pose.finished ? 'FINISHED' : pose.alert;
  return (
    <span className={`qgp-pill ${alertColors[alert]}`}>
      {alert === 'DNF' ? '✕ DNF' : alert === 'FINISHED' ? '✓ Clean finish' : displayTag(alert)}
    </span>
  );
}

interface QuadCanvasProps {
  state: SceneDirectorState;
  fill?: boolean;
  height?: number | string;
  aspectRatio?: string;
  interactiveOrbit?: boolean;
  topLeftLabel?: string;
  topRightLabel?: string;
  bottomLeftLabel?: string;
  bottomRightLabel?: string;
  splitLabels?: [string, string];
  ariaLabel?: string;
}

export function QuadCanvas({
  state,
  fill,
  height,
  aspectRatio = '16 / 9',
  interactiveOrbit = false,
  topLeftLabel,
  topRightLabel,
  bottomLeftLabel,
  bottomRightLabel,
  splitLabels,
  ariaLabel = 'Interactive 3D Quadcopter Skydeck Viewport',
}: QuadCanvasProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const directorRef = useRef<QuadSceneDirector | null>(null);
  const [portrait, setPortrait] = useState(false);
  const stackedSplit = Boolean(splitLabels) && portrait;
  const orbitable =
    interactiveOrbit || state.mode === 'garage' || state.mode === 'lesson' || state.mode === 'dyno';
  const [telemetry, setTelemetry] = useState<SceneTelemetrySnapshot>({
    fps: 60,
    frameMs: 16.6,
    webgl2: true,
    drawCalls: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const director = new QuadSceneDirector(canvas);
    directorRef.current = director;

    const syncSize = (): void => {
      const rect = container.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      director.resize(w, h, dpr);
      setPortrait(canvas.height > canvas.width * 1.05);
    };

    syncSize();
    director.setState(state);
    director.start();

    const ro = new ResizeObserver(() => syncSize());
    ro.observe(container);

    const timer = window.setInterval(() => {
      setTelemetry(director.getTelemetry());
    }, 500);

    return () => {
      window.clearInterval(timer);
      ro.disconnect();
      director.destroy();
      directorRef.current = null;
    };
    // Mount once per canvas instance; live updates happen via setState effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    directorRef.current?.setState(state);
  }, [state]);

  return (
    <div className={fill ? 'viewport fill' : 'viewport'} data-stacked={stackedSplit}>
      <div
        ref={containerRef}
        className="qgp-canvas-frame"
        style={fill ? undefined : height ? { height } : { aspectRatio }}
      >
        <canvas
          ref={canvasRef}
          aria-label={ariaLabel}
          role="img"
          tabIndex={orbitable ? 0 : undefined}
          aria-description={orbitable ? 'Drag or use the arrow keys to orbit.' : undefined}
          onKeyDown={(event) => {
            if (!orbitable || !event.key.startsWith('Arrow')) return;
            event.preventDefault();
            directorRef.current?.rotate(
              event.key === 'ArrowLeft' ? -0.15 : event.key === 'ArrowRight' ? 0.15 : 0,
              event.key === 'ArrowDown' ? -0.1 : event.key === 'ArrowUp' ? 0.1 : 0
            );
          }}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            cursor: orbitable ? 'grab' : 'default',
            touchAction: orbitable ? 'none' : 'auto',
          }}
        />
        <div className="qgp-canvas-hud">
          {splitLabels && <div aria-hidden className="split-divider" />}
          {state.mode === 'garage' && (
            <div
              role="group"
              aria-label="Camera views"
              style={{
                position: 'absolute',
                right: 10,
                bottom: bottomRightLabel || bottomLeftLabel ? 44 : 10,
                display: 'flex',
                background: '#101522b8',
                backdropFilter: 'blur(10px)',
                border: '1px solid #ffffff30',
                borderRadius: 9,
              }}
            >
              {(
                [
                  ['3/4', 0.65, 0.34, 5.2],
                  ['Top', 1.06, 1.54, 5.6],
                  ['Side', 1.06 + Math.PI / 2, 0.05, 5.2],
                  ['Macro', 0.22, 0.28, 3.2],
                ] as const
              ).map(([label, yaw, pitch, dist]) => (
                <button
                  key={label}
                  type="button"
                  style={{
                    pointerEvents: 'auto',
                    padding: '5px 8px',
                    background: 'transparent',
                    color: 'white',
                    fontSize: 12,
                    border: 0,
                    cursor: 'pointer',
                  }}
                  onClick={() => directorRef.current?.preset(yaw, pitch, dist)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="qgp-row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span className="qgp-hud-chip mono">
              <span className="renderer">{telemetry.webgl2 ? 'WebGL2' : 'Fallback'} · </span>
              {Math.round(telemetry.fps)} FPS
              {topLeftLabel ? ` · ${topLeftLabel}` : ''}
            </span>
            {topRightLabel ? <span className="qgp-hud-chip">{topRightLabel}</span> : null}
          </div>

          {bottomLeftLabel || bottomRightLabel ? (
            <div className="qgp-row" style={{ justifyContent: 'space-between', width: '100%' }}>
              {bottomLeftLabel ? <span className="qgp-hud-chip mono">{bottomLeftLabel}</span> : <span />}
              {bottomRightLabel ? <span className="qgp-hud-chip">{bottomRightLabel}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
      {splitLabels && (
        <div className="split-labels">
          <span>
            <b style={{ color: 'var(--accent-gold)', marginRight: 4 }}>A ·</b>
            {splitLabels[0]}
          </span>
          <span>
            <b style={{ color: '#64dcff', marginRight: 4 }}>B ·</b>
            {splitLabels[1]}
          </span>
        </div>
      )}
    </div>
  );
}

import { useId } from 'react';
import type { BuildConstraintSummary, QuadBuild } from '@/sim/types';

export function TuneStepResponse({ build, constraints }: {
  build: QuadBuild;
  constraints: BuildConstraintSummary;
}) {
  const grid = useId();
  const { brain, kp, ki, beta, logic, sensor } = build;
  const { lagMargin, totalLagMs, omega0, ceilingMargin } = constraints;
  const open = brain === 'open';
  const shake = !open && lagMargin < 0.03;
  const gap = brain === 'p' ? 32 - kp * 0.19 : 0;
  const weight = brain === 'twodof' ? beta / 100 : 1;
  const hump = !gap && kp > 65 ? (7 + (kp - 65) * 0.55) * weight : 0;
  const status = open ? 'Open-loop' : shake ? 'Lag shake' : gap ? 'Droop gap' : hump > 2 ? 'Overshoot' : 'On target';
  const hint = open ? 'Open-loop: no feedback — wind pushes quad off target'
    : shake ? `Lag wall (${totalLagMs} ms) — lower P or pick faster props / sensor`
    : gap ? 'Proportional droop gap — swap Controller to PI in Step 1'
    : hump > 2 ? (brain === 'twodof' ? 'Overshoot — lower β or P' : 'Overshoot — lower P or pick 2-DOF')
    : null;

  // Frame mass enters through omega0; props and IMU set delay and thrust headroom.
  const rate = 5 + omega0 * 0.32 + kp / 25 + (gap ? 0 : ki / 24)
    + Math.min(0, ceilingMargin) * 8 + (logic === 'turbo' ? 1 : 0);
  const stepRate = rate * (0.75 + 0.25 * weight);
  const points = Array.from({ length: 60 }, (_, i) => {
    const t = i / 59;
    const u = Math.max(0, t - totalLagMs / 1500);
    const rise = 1 - Math.exp(-stepRate * u);
    const gust = Math.max(0, t - 0.48);
    let y = 110 - (70 - gap) * rise;
    if (open) y = 58 + 60 * t * t;
    else if (shake) y += rise * (4 + 30 * t) * Math.sin(u * (42 - 20 * lagMargin));
    else {
      y -= rise * hump * Math.exp(-(((u - 0.32) / 0.11) ** 2));
      y += (sensor === 'ff' ? 60 : 240) * gust * Math.exp(-rate * gust * 1.5);
    }
    return `${(4 + t * 400).toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');

  return (
    <div className="qgp-card response">
      <div className="qgp-row toolbar">
        <strong>Live response · vs gold target</strong>
        <span role="status" className={`qgp-pill ${open || shake ? 'danger' : hint ? 'warn' : 'good'}`}>{status}</span>
      </div>
      <p className="qgp-subtext">Drag gains to reach the gold line fast without shaking past your {totalLagMs} ms lag wall.</p>
      <svg viewBox="0 0 420 128" role="img" aria-label={hint ?? 'Response settles on the gold target'}>
        <defs>
          <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M16 0H0V16" fill="none" stroke="#263340" />
          </pattern>
        </defs>
        <rect width="420" height="128" fill="#080c11" />
        <rect width="420" height="128" fill={`url(#${grid})`} />
        <path d="M0 40H420" stroke="#ffd66b" strokeWidth="2" strokeDasharray="6 5" />
        <polyline points={points} fill="none" stroke={open || shake ? '#ff6579' : '#51e6ff'} strokeWidth="3" strokeLinejoin="round" />
        {gap > 0 && !shake && (
          <path d={`M407 45l4 -5 4 5M411 40v${gap}m-4 -5 4 5 4 -5`} stroke="#ffd66b" strokeWidth="2" fill="none" />
        )}
      </svg>
      {hint && <p className="qgp-subtext">{hint}</p>}
    </div>
  );
}

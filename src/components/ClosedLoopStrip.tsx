'use client';

/**
 * 4-Block Closed-Loop Control Strip (Ch. 1 & Ch. 3.3 Algebraic Loop Hazard Visualizer).
 */

import React from 'react';
import { PART_SLOTS } from '@/sim/catalog';
import type { BuildConstraintSummary, QuadBuild } from '@/sim/types';

export function partLabel(label: string) {
  return label.replace(/(?<=[ -])[A-Z][a-z]+/g, (word) =>
    word === 'Betaflight' || word === 'Hz' ? word : word.toLowerCase()
  );
}

export function gainLabel(build: QuadBuild) {
  if (build.brain === 'open') return 'Open-loop (no P/I)';
  if (build.brain === 'p') return `P ${build.kp} · I off`;
  return `P ${build.kp} · I ${build.ki}` + (build.brain === 'twodof' ? ` · β ${build.beta}%` : '');
}

export function labelFor(slotId: (typeof PART_SLOTS)[number]['id'], val: string): string {
  const slot = PART_SLOTS.find((s) => s.id === slotId);
  return partLabel(slot?.options.find((o) => o.id === val)?.label ?? 'Unknown part');
}

export function ClosedLoopStrip({
  build,
  constraints
}: {
  build: QuadBuild;
  constraints: BuildConstraintSummary;
}): React.ReactElement {
  const blocked = constraints.algebraicLoopBlocked;

  const blocks = [
    {
      title: '01 Controller',
      value: labelFor('brain', build.brain),
      sub: build.brain === 'open' ? 'No feedback' : <span className="mono">Gains {gainLabel(build)}</span>
    },
    {
      title: '02 Motors',
      value: labelFor('thruster', build.thruster),
      sub: blocked ? (
        <span className="danger">Deadlock at 0 ms</span>
      ) : (
        <span className="mono">{constraints.thrustCeilingN} N cap</span>
      )
    },
    {
      title: '03 Airframe',
      value: labelFor('chassis', build.chassis),
      sub: (
        <span className="mono">
          {constraints.stateCount} states · {constraints.massKg.toFixed(2)} kg
        </span>
      )
    },
    {
      title: '04 Sensor',
      value: labelFor('sensor', build.sensor),
      sub: <span className="mono">{constraints.totalLagMs} ms total lag</span>
    }
  ];

  return (
    <div className="qgp-card loop">
      <div className="qgp-section-head">
        <span className="qgp-eyebrow">Signal flow · Ch. 1</span>
        <h2 className="qgp-row">
          Flight control
          <span className={`qgp-pill ${blocked ? 'danger' : 'neutral'}`}>
            {blocked ? '✕ Blocked at 0 ms' : build.brain === 'open' ? 'Open loop' : 'Closed loop'}
          </span>
        </h2>
        <p className="qgp-subtext">
          Follow the command from the controller to the motors and see what the sensor measures.
        </p>
      </div>
      <div className="signal-flow">
        {blocks.map((b) => (
          <div key={b.title}>
            <small>{b.title}</small>
            <strong>{b.value}</strong>
            <small>{b.sub}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';

interface CapstoneCard {
  id: number;
  chapter: string;
  raceLink: string;
  question: string;
  answer: string;
  concept: string;
}

const CAPSTONE_CARDS: CapstoneCard[] = [
  {
    id: 1,
    chapter: 'Ch. 1.1, 2.3 & 2.5',
    raceLink: 'Zone 1 Headwind · Proportional Droop & Robustness',
    question:
      'Why does a controller that only reacts to right now stay stuck below target in a steady headwind — and why does negative feedback still make worn or mismatched motors behave predictably?',
    answer:
      'A proportional-only controller needs a leftover gap just to keep pushing back against a steady force (proportional droop). Adding integral memory sums past error into stored trim so the gap shrinks to zero. And just like Black’s negative-feedback amplifier, high loop gain cancels out part-to-part mismatches automatically.',
    concept: 'Negative Feedback, Integral Memory & Robustness',
  },
  {
    id: 2,
    chapter: 'Ch. 1.2, 1.6 & 2.4',
    raceLink: 'Zone 2 Slalom & Zone 3 Turbine · 2-DOF & Feedforward',
    question:
      'Why can’t one single gain give you both gentle turns and rock-solid gust rejection — and how does feedforward fight a disturbance before any drift even begins?',
    answer:
      'One knob pulls in two opposite directions: stiffening gain for wind makes stick snaps overshoot (the servo tug-of-war). Two degrees of freedom (2-DOF) softens only the target path (βr − y) while keeping full wind fighting. Feedforward uses an upstream clue — an anemometer or gate preview — to lean early before error exists, leaving feedback to clean up leftovers.',
    concept: 'Two Degrees of Freedom (2-DOF) & Feedforward',
  },
  {
    id: 3,
    chapter: 'Ch. 1.7 & 2.6',
    raceLink: 'Zone 4 Gust · Mode Latches & Hysteresis',
    question:
      'Positive feedback usually blows things up — so how do real flight controllers and biology turn it into reliable switches and steady clocks?',
    answer:
      'Pair positive reinforcement with a physical ceiling and the system locks into two clean resting states (a bistable switch). Separating the trip-up and trip-down thresholds creates a deadband (hysteresis) so small sensor noise cannot chatter the switch; add a slow negative reset and it cycles endlessly as a clock.',
    concept: 'Positive Feedback, Bistable Switches & Hysteresis',
  },
  {
    id: 4,
    chapter: 'Ch. 3.1 (Fig. 3.5b)',
    raceLink: 'Garage & Lemon Dyno · Inside vs. Outside the Box',
    question:
      'Why is a model a lens for a question rather than a tiny copy of reality — and what three physical walls box every model in?',
    answer:
      'No abstraction holds at every scale. You either crack the lid open to write internal state-space equations (inside the box) or poke a sealed system and measure its input–output response (outside the box). Either way, every model only holds inside its Uncertainty Lemon: bounded above by actuator saturation, below by sensor noise, and at high speed by hidden lag.',
    concept: 'Models as Lenses, Black-Box Pokes & Uncertainty Lemon',
  },
  {
    id: 5,
    chapter: 'Ch. 3.2 & 3.3',
    raceLink: 'Zone 5 Hairpin & Garage ESC Trap · Euler & DAEs',
    question:
      'What is the smallest summary needed to predict the next moment, why can a slow clock blow up a smooth turn, and how does real hardware avoid infinite block-diagram deadlocks?',
    answer:
      'State is the minimal summary of the past — like position plus velocity — needed to predict the future. Stepping smooth curves with Forward Euler hops that are too large shoots straight tangents outside the bend and injects fake energy. Instant zero-lag loops freeze software (algebraic loops), whereas real motors spin up over time and rigid links impose simultaneous constraints (DAEs) that actually reduce the number of independent states.',
    concept: 'State Space, Forward Euler & Differential-Algebraic Equations',
  },
  {
    id: 6,
    chapter: 'Ch. 3.3 (Ex. 3.9–3.10) & Joy of Abstraction',
    raceLink: 'Post-Race Replay · Normalize Scale',
    question:
      'How can a tiny 5-inch racing quad and a heavy 7-inch cinema rig share the exact same stability proof even though they weigh different amounts and finish in different real seconds?',
    answer:
      'Normalize the rulers — just like pinching zoom (ξ = x/L) and adjusting playback speed (τ = ω₀t) on two phone videos until both bump curves match pixel for pixel. Peeling away surface units (kg, m, s) reveals one shared Lyapunov energy bowl (V̇ ≤ 0): prove a marble cannot climb out of that abstract bowl once, and every quad sharing that shape is proved stable.',
    concept: 'Normalization, Scaling & Lyapunov Stability',
  },
];

export function BookCapstone({
  raceProof,
  isGm = false,
}: {
  raceProof?: string;
  isGm?: boolean;
}): React.ReactElement {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const card = CAPSTONE_CARDS[index];

  const move = (next: number): void => {
    setIndex(next);
    setRevealed(false);
  };

  return (
    <article className="qgp-card capstone" aria-label="Chapters 1 to 3 Book Capstone">
      <div className="capstone-head">
        <div className="qgp-row">
          <span className="qgp-pill">
            Capstone {index + 1}/{CAPSTONE_CARDS.length}
          </span>
          <span className="qgp-eyebrow">{card.chapter}</span>
        </div>
        <span className="qgp-pill mono">{card.raceLink}</span>
      </div>

      <div className="capstone-body">
        <div className="point">
          <span className="qgp-eyebrow">
            {isGm ? 'Ask the room — can they explain this cold?' : 'Can you explain this from Ch. 1–3 now?'}
          </span>
          <h2>{card.question}</h2>
        </div>

        {revealed ? (
          <div className="script-box">
            <div className="qgp-eyebrow">Book concept · {card.concept}</div>
            <p className="speaker-note">{card.answer}</p>
          </div>
        ) : (
          <button
            type="button"
            className="qgp-btn qgp-btn-primary"
            onClick={() => setRevealed(true)}
          >
            Reveal plain-English answer
          </button>
        )}

        {raceProof ? (
          <div className="bridge">
            <span className="qgp-eyebrow">From your race</span>
            <span>{raceProof}</span>
          </div>
        ) : null}
      </div>

      <footer className="qgp-row toolbar">
        <button
          type="button"
          className="qgp-btn"
          disabled={index === 0}
          onClick={() => move(index - 1)}
        >
          ← Prev question
        </button>
        <div className="qgp-row" role="tablist" aria-label="Capstone questions">
          {CAPSTONE_CARDS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              className="qgp-btn qgp-btn-sm"
              onClick={() => move(i)}
            >
              Q{c.id}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="qgp-btn qgp-btn-primary"
          disabled={index === CAPSTONE_CARDS.length - 1}
          onClick={() => move(index + 1)}
        >
          Next question →
        </button>
      </footer>
    </article>
  );
}

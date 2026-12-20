const plates = [
  {
    legend: 'u · lift command     e · target − height     t · time',
    lhs: 'u(t) =', link: '+',
    terms: [
      ['Kₚ · gain on current gap', 'Kₚ e(t)', 'React to now', 'P alone needs a gap to hold extra lift.'],
      ['Kᵢ · memory gain     τ · past time', 'Kᵢ ∫ e(τ) dτ', 'Remember past gap', 'Stored trim holds lift at zero error.'],
    ],
    takeaway: 'Integral action cancels steady droop when thrust is available.',
  },
  {
    legend: 'u · command     r · target     y · measured position',
    lhs: 'u(t) =', link: '+',
    terms: [
      ['Kₚ · gain     β · target weight', 'Kₚ(βr − y)', 'Softened stick kick', 'β < 1 softens the turn entry.'],
      ['Kᵢ · memory gain     τ · time', 'Kᵢ ∫(r − y) dτ', 'Full wind fighter', 'The full gap drives correction.'],
    ],
    takeaway: 'Soften the pilot’s input without weakening wind rejection.',
  },
  {
    legend: 'u · command     ff · feedforward     fb · feedback',
    lhs: 'u(t) =', link: '+',
    terms: [
      ['Preview · next gate     wind · gust', 'u_ff(preview, wind)', 'Lean early', 'Anticipate using the gate and wind sensor.'],
      ['Error · target − actual', 'u_fb(error)', 'Clean up leftovers', 'Correct for lag and prediction errors.'],
    ],
    takeaway: 'Preview starts the lean. Feedback finishes the correction.',
  },
  {
    legend: 'Hysteresis band · L lower trip · H upper trip · x sensor',
    lhs: '', link: '+',
    terms: [
      ['POSITIVE LATCH', 'L < x < H ⇒ keep', 'Memory with a ceiling', 'The last mode holds between trips.'],
      ['DEADBAND GAP', 'Δ = H − L', 'Stops noise chatter', 'Small jitters cannot cross both trips.'],
    ],
    takeaway: 'Boost at H, return to Failsafe at L, otherwise stay put.',
  },
  {
    legend: 'u · command     | | · magnitude     ω · angular frequency',
    lhs: '', link: '&',
    terms: [
      ['Noise · sensor floor     ceiling · limit', 'Noise < |u(ω)| < Ceiling', 'Amplitude band', 'Above MEMS noise, below saturation.'],
      ['ω lag · delay limit', 'ω < ω_lag', 'Speed wall', 'Hidden lag can destabilize fast moves.'],
    ],
    takeaway: 'Stay inside both the signal range and the speed limit.',
  },
  {
    legend: 'x · state     k · step number     u · control input',
    lhs: 'xₖ₊₁ =', link: '+',
    terms: [
      ['xₖ · snapshot at step k', 'xₖ', 'Current state', 'Start with position and velocity.'],
      ['Δt · step duration     f · rate', 'Δt · f(xₖ, uₖ)', 'Straight tangent hop', 'Long hops overshoot tight turns.'],
    ],
    takeaway: 'Shorter steps refresh the tangent more often.',
  },
  {
    legend: 'x · dynamic state     z · constrained variable',
    lhs: '', link: '&',
    terms: [
      ['ẋ · rate of change     f · dynamics', 'ẋ = f(x, z)', 'Evolves in time', 'Motor spin-up breaks the instant loop.'],
      ['g · mismatch that must vanish', '0 = g(x, z)', 'Rigid constraint', 'Linked parts have fewer free motions.'],
    ],
    takeaway: 'Advance the moving state while satisfying the linkage.',
  },
  {
    legend: 'x · bump height     t · real seconds     ξ · zoomed height     τ · beat time',
    lhs: '', link: '⇒',
    terms: [
      ['L · start height     ω₀ · bounce rate', 'ξ = x/L,  τ = ω₀t', 'Zoom + Playback Speed', 'Match both video clips pixel for pixel.'],
      ['V · bowl height     V̇ · downhill slope', 'V̇(ξ) ≤ 0', 'One Lyapunov Bowl', 'Peel off kg, m, s — one stability proof fits all.'],
    ],
    takeaway: 'Normalize the rulers once, and one energy bowl covers every quad.',
  },
];

export function EquationAnatomy({ lessonId, compact = false }: { lessonId: number; compact?: boolean }) {
  const { legend, lhs, link, terms, takeaway } = plates[lessonId];
  return (
    <figure className="anatomy" data-compact={compact} aria-label="Equation anatomy">
      <div className="symbols">{legend}</div>
      <div className="equation">
        {terms.map(([key, formula, title, description], i) => (
          <div className="term" key={title}>
            <span>{key}</span>
            <svg aria-hidden="true" viewBox="0 0 100 12" preserveAspectRatio="none">
              <path d="M32 0H45L50 6V12" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="expression">
              <span>{i ? link : lhs}</span>
              <b>{formula.split(/_(ff|fb|lag)/).map((part, j) => j % 2 ? <sub key={j}>{part}</sub> : part)}</b>
            </div>
            <svg aria-hidden="true" viewBox="0 0 100 12" preserveAspectRatio="none">
              <path d="M4 1V6H96V1M50 6V12" vectorEffect="non-scaling-stroke" />
            </svg>
            <strong>[0{i + 1}] {title}</strong>
            <span>{description}</span>
          </div>
        ))}
      </div>
      <figcaption>{takeaway}</figcaption>
    </figure>
  );
}

import { LESSONS, type LessonDefinition } from '@/curriculum/lessons';

export function visualLabels(lesson: LessonDefinition, rung: number, subBeat: number): [string, string] {
  if (lesson.id === 4 && rung === 1 && !subBeat) return ['Inside · State space', 'Outside · Black-box poke'];
  if (lesson.id === 0 && rung === 1 && subBeat) return ['P only · Headwind', 'PI · Worn motor trim'];
  if (lesson.id === 7 && rung === 1 && !subBeat) return ['Two quads: light racer vs. heavy cinema rig', 'Raw units: two separate energy bowls'];
  if (lesson.id === 7 && rung === 1 && subBeat) return ['Same two quads: unchanged real hardware', 'Normalized (ξ, τ): bowls merge into ONE shape'];
  return [lesson.sceneLeftLabel, lesson.sceneRightLabel];
}

const gold = '#ffce75',
  cyan = '#64dcff',
  mint = '#63edbf',
  ink = '#e9eff8',
  dim = '#52677b';
function line(d: string, stroke = gold, fill = 'none', dash?: string) {
  return <path d={d} stroke={stroke} fill={fill} strokeDasharray={dash} />;
}
function label(x: number, y: number, value: string, fill = ink) {
  return (
    <text x={x} y={y} fill={fill} stroke="none" textAnchor="middle">
      {value}
    </text>
  );
}
function dot(x: number, y: number, fill = gold, r = 6) {
  return <circle cx={x} cy={y} r={r} fill={fill} stroke="#09101a" />;
}
function box(x: number, y: number, w: number, text: string, color = gold) {
  return (
    <g>
      <rect x={x - w / 2} y={y - 23} width={w} height="46" rx="6" stroke={color} fill="#0d1721" />
      {label(x, y + 6, text, color)}
    </g>
  );
}

function diagram(key: string) {
  switch (key) {
    case 'hill':
      return (
        <>
          {line('M28 107H154L311 34H450', dim)}
          <g transform="translate(230 67) rotate(-25)">
            {line('M-36 -7V-22L-19 -25L-9 -39H14L27 -24L38 -19V-7Z', cyan, '#12334a')}
            {dot(-21, -6, cyan, 8)}
            {dot(22, -6, cyan, 8)}
          </g>
          {label(90, 85, 'Flat')}
          {label(380, 77, 'Uphill')}
          {line('M30 140H450', gold, 'none', '6 6')}
          {label(90, 129, 'Target speed', gold)}
          {line('M30 140H150C210 140 187 268 300 268H450', cyan)}
          {line('M150 140C216 140 190 208 268 187S380 182 450 182', mint)}
          {label(364, 212, 'P only · droop', mint)}
          {label(336, 296, 'Fixed pedal · open loop', cyan)}
        </>
      );
    case 'memory':
      return (
        <>
          {label(118, 31, 'Integral memory', cyan)}
          {line('M60 58V152H176V58', cyan)}
          {line('M67 91H169V145H67Z', cyan, '#174557')}
          {label(118, 125, 'Σ gap × Δt')}
          {line('M177 109H228l-10 -8m10 8l-10 8')}
          {line('M248 74H454', gold, 'none', '6 6')}
          {line('M248 74Q305 196 372 74H454', mint)}
          {label(357, 53, 'Target restored', mint)}
          {label(355, 160, 'Trim stays on')}
          {line('M29 225H450M393 225V271H83V225l-7 10m7 -10l7 10', mint)}
          {box(240, 225, 210, 'Black’s amplifier')}
          {label(61, 215, '−', mint)}
          {label(240, 298, 'Subtract a share of the output', mint)}
        </>
      );
    case 'tug':
      return (
        <>
          {label(116, 48, 'Gust push', cyan)}
          {label(365, 48, 'Stick snap', mint)}
          {line('M25 120H55Q71 49 88 120T125 120H201', cyan)}
          {line('M278 136H311C320 136 320 39 356 85S394 102 451 102', mint)}
          {line('M48 199H432M65 185L48 199L65 213M415 185L432 199L415 213')}
          <circle cx="240" cy="199" r="53" stroke={gold} fill="#211e19" />
          {line('M240 199l24 -34')}
          {dot(240, 199)}
          {label(93, 245, 'Softer')}
          {label(386, 245, 'Stiffer')}
          {label(240, 287, 'One gain controls both', gold)}
        </>
      );
    case 'paths':
      return (
        <>
          {label(240, 26, 'Two doors · one dimmer on the stick only', gold)}
          <rect x="20" y="42" width="440" height="106" rx="10" stroke={gold} fill="#14130f" />
          {label(82, 66, 'TOP DOOR', gold)}
          {label(82, 92, 'Stick snap', ink)}
          {line('M36 126H62V104H116', gold)}
          {line('M126 112H164l-8 -6m8 6l-8 6', gold)}
          {box(226, 104, 118, 'Dimmer β', gold)}
          {line('M286 104H324l-8 -6m8 6l-8 6', mint)}
          {line('M334 126C358 126 368 104 442 104', mint)}
          {label(392, 82, 'Smooth turn', mint)}
          <rect x="20" y="164" width="440" height="106" rx="10" stroke={cyan} fill="#0c1721" />
          {label(98, 188, 'BOTTOM DOOR', cyan)}
          {label(82, 214, 'Wind gust', ink)}
          {line('M36 248H62Q78 214 96 248H116', cyan)}
          {line('M126 232H164l-8 -6m8 6l-8 6', cyan)}
          {box(226, 226, 128, '100% Muscle', cyan)}
          {line('M291 226H324l-8 -6m8 6l-8 6', cyan)}
          {line('M334 244H360Q372 232 384 244H442', cyan)}
          {label(392, 204, 'Gust crushed', cyan)}
          {label(240, 304, 'β softens only your stick · wind skips β completely', gold)}
        </>
      );
    case 'preview':
      return (
        <>
          {label(240, 34, 'Fig. 1.3 · When can we act?')}
          {line('M250 75V269', gold, 'none', '6 5')}
          {label(250, 65, 'Gust', gold)}
          {line('M32 126H250Q307 234 357 126H451', cyan)}
          {dot(309, 179, cyan)}
          {label(119, 109, 'Feedback', cyan)}
          {label(379, 208, 'After error', cyan)}
          {line('M32 254H119Q198 167 250 254H451', mint)}
          {dot(119, 254, mint)}
          {label(110, 206, 'Feedforward', mint)}
          {label(115, 287, 'Before gust', mint)}
          {label(405, 287, 'Time →')}
        </>
      );
    case 'sum':
      return (
        <>
          {label(131, 53, 'Wind preview', gold)}
          {label(131, 214, 'Remaining drift', cyan)}
          {line('M235 103H317V138')}
          {line('M235 258H317V183', cyan)}
          {box(131, 103, 206, 'u_ff · lean early')}
          {box(131, 258, 206, 'u_fb · correct', cyan)}
          {line('M339 160H391l-12 -8m12 8l-12 8', mint)}
          {box(317, 160, 47, '+', mint)}
          {box(433, 160, 72, 'u', mint)}
          {label(135, 162, 'Two clues, one command')}
        </>
      );
    case 'latch':
      return (
        <>
          {box(240, 57, 208, '+ Reinforcement')}
          {line('M344 57H385V109H96V57H136l-10 -7m10 7l-10 7')}
          {label(240, 99, 'Limited output', gold)}
          {line('M28 140C96 384 174 227 219 174Q240 150 261 174C306 227 384 384 452 140', cyan)}
          {dot(118, 264, mint, 11)}
          {dot(362, 264, mint, 11)}
          {label(119, 302, 'OFF · stable', mint)}
          {label(361, 302, 'ON · stable', mint)}
          {label(240, 222, 'Latch')}
        </>
      );
    case 'clock':
      return (
        <>
          {label(240, 30, 'Thermostat · hold between trips')}
          {line('M104 64H444V141H104Z', dim, '#102329')}
          {label(60, 70, '20°C', gold)}
          {label(60, 147, '19°C', cyan)}
          {line('M110 141H342V64l-8 10m8 -10l8 10', gold)}
          {line('M437 64H185V141l-8 -10m8 10l8 -10', cyan)}
          {label(262, 107, 'Hold')}
          {label(391, 99, 'Off', gold)}
          {label(139, 114, 'On', cyan)}
          {label(240, 197, 'Clock · charge, discharge, repeat', mint)}
          {line('M36 222H444M36 291H444', dim, 'none', '6 6')}
          {line('M36 291q18 -69 68 -69q18 69 68 69q18 -69 68 -69q18 69 68 69q18 -69 68 -69q18 69 68 69', mint)}
        </>
      );
    case 'lens':
      return (
        <>
          <g transform="translate(78 91) rotate(-18)" stroke={cyan} strokeWidth="1.3">
            <circle r="59" fill="#0b2635" />
            {[19, 42, 59].map((rx) => (
              <ellipse key={rx} rx={rx} ry="59" />
            ))}
            <ellipse rx="59" ry="15" />
            <ellipse cy="-29" rx="51" ry="12" />
            <ellipse cy="29" rx="51" ry="12" />
            {line('M0 -59V59', cyan)}
          </g>
          {line('M137 91H209')}
          {line('M179 35L222 141H154Z', gold, '#392f1c')}
          {line('M155 141L187 115L179 35M187 115L222 141')}
          {line('M188 91L266 39', cyan)}
          {line('M188 91L266 133', mint)}
          {label(76, 177, 'Reality', cyan)}
          {label(197, 177, 'Model lens', gold)}
          {label(364, 34, 'Hover lens', cyan)}
          {label(364, 59, 'Weight + lift')}
          {label(364, 124, 'Turn lens', mint)}
          {label(364, 149, '+ motor delay')}
          {line('M18 194H462M240 211V307', dim)}
          {label(121, 221, 'Inside the box', cyan)}
          {label(358, 221, 'Outside the box', mint)}
          {line('M44 234H197V276H44ZM70 255L120 243L166 265L70 255', cyan)}
          {dot(70, 255, cyan)}
          {dot(120, 243, cyan)}
          {dot(166, 265, cyan)}
          {line('M262 258H275V239H285V258H310M391 258Q407 219 420 256T459 254', mint)}
          {line('M311 235H391V275H311Z', mint, '#030509')}
          {label(351, 262, '?')}
          {label(121, 304, 'State space')}
          {label(358, 304, 'Black-box poke')}
        </>
      );
    case 'lemon':
      return (
        <>
          {label(218, 36, 'Thrust ceiling', gold)}
          {line('M35 160Q192 -36 383 160Q192 356 35 160Z', gold, '#29251a')}
          {line('M36 62H387M36 258H387M383 53V266', dim, 'none', '5 5')}
          {dot(204, 157, mint)}
          {label(204, 133, 'Model fits', mint)}
          {label(429, 153, 'Lag', cyan)}
          {label(429, 176, 'wall', cyan)}
          {label(203, 286, 'MEMS noise floor', gold)}
          {label(399, 311, 'Frequency →')}
        </>
      );
    case 'photo':
      return (
        <>
          {label(123, 49, 'Frozen photo', cyan)}
          {label(355, 49, 'Add velocity', mint)}
          {[122, 356].map((x) => (
            <g key={x} transform={`translate(${x} 140)`}>
              {line('M-92 -68H92V68H-92Z', dim)}
              {line('M-35 -21L35 21M-35 21L35 -21', cyan)}
              {[-35, 35].map((a) => (
                <g key={a}>
                  <ellipse cx={a} cy="-21" rx="21" ry="8" stroke={cyan} />
                  <ellipse cx={a} cy="21" rx="21" ry="8" stroke={cyan} />
                </g>
              ))}
              {dot(0, 0)}
            </g>
          ))}
          {line('M356 140L429 90L411 92M429 90L422 107', mint)}
          {box(240, 267, 341, 'State x = [ position, velocity ]')}
        </>
      );
    case 'tangent':
      return (
        <>
          {line('M42 241H445M42 40V241', dim)}
          {line('M52 222Q235 9 411 210', cyan)}
          {line('M52 222L208 40')}
          {dot(52, 222)}
          {dot(208, 40)}
          {label(318, 47, 'Euler prediction', gold)}
          {label(311, 176, 'Continuous path', cyan)}
          {line('M208 40V242', dim, 'none', '5 5')}
          {dot(208, 117, cyan)}
          {line('M52 255V270H208V255')}
          {label(132, 298, 'One tick Δt', gold)}
          {label(389, 267, 'Time →')}
        </>
      );
    case 'circle':
      return (
        <>
          {line('M92 129C92 15 388 15 388 129l-10 -14m10 14l10 -14')}
          {line('M388 175C388 293 92 293 92 175l-10 14m10 -14l10 14', cyan)}
          {box(92, 152, 118, 'Alice · a')}
          {box(388, 152, 118, 'Bob · b', cyan)}
          {label(240, 94, 'b needs a', gold)}
          {label(240, 219, 'a needs b', cyan)}
          {label(240, 158, 'Zero lag')}
          {label(240, 302, 'Direct feedthrough · who goes first?')}
        </>
      );
    case 'arm':
      return (
        <>
          {label(122, 53, 'Motor spin-up', cyan)}
          {label(356, 53, 'Rigid arm', mint)}
          {line('M34 85V216H214M34 100H211', dim)}
          {line('M34 216C51 109 97 100 211 100', cyan)}
          {label(135, 197, 'Time →')}
          {line('M268 196L427 109L435 125L276 212Z', mint, '#153536')}
          {dot(272, 204, mint, 16)}
          {dot(431, 117, mint, 16)}
          {label(323, 120, 'Fixed L', mint)}
          {label(125, 258, 'Speed evolves')}
          {label(359, 258, 'Ends linked')}
          {label(240, 299, 'DAE · fewer independent coordinates', gold)}
        </>
      );
    case 'rulers':
      return (
        <>
          {label(116, 28, '5" Racer · 1×', cyan)}
          {label(364, 28, '7" Heavy · 1×', mint)}
          <rect x="22" y="38" width="188" height="82" rx="8" stroke={cyan} fill="#0b1822" />
          <rect x="270" y="38" width="188" height="82" rx="8" stroke={mint} fill="#0b1d1c" />
          {line('M34 94H198', dim, 'none', '4 4')}
          {line('M282 94H446', dim, 'none', '4 4')}
          {line('M34 52C52 52 58 110 76 110S96 76 114 76S134 98 156 94H198', cyan)}
          {line('M282 46C318 46 332 114 368 114S416 74 446 88', mint)}
          {label(240, 86, '≠', dim)}
          {box(122, 166, 200, 'Zoom · ξ = x/L', gold)}
          {box(358, 166, 200, 'Speed · τ = ω₀t', gold)}
          {line('M122 120V143M358 120V143M122 189V214M358 189V214', dim)}
          <rect x="64" y="214" width="352" height="72" rx="8" stroke={gold} fill="#0d1721" />
          {line('M82 260H398', dim, 'none', '5 5')}
          {line('M82 224C122 224 136 276 176 276S224 242 266 242S314 264 358 260H398', cyan)}
          {line('M82 224C122 224 136 276 176 276S224 242 266 242S314 264 358 260H398', mint, 'none', '8 6')}
          {label(240, 310, 'Pixel-for-pixel match · Normalization', gold)}
        </>
      );
    case 'bowl':
      return (
        <>
          {label(106, 30, 'Peel off units')}
          {label(360, 30, 'One Lyapunov bowl', gold)}
          {[
            [76, 'kg · mass'],
            [126, 'm · meters'],
            [176, 's · seconds'],
          ].map(([y, text]) => (
            <g key={String(text)}>
              <rect x="30" y={Number(y) - 19} width="152" height="38" rx="6" stroke={dim} fill="#0c131c" />
              {label(106, Number(y) + 6, String(text), dim)}
              {line(`M42 ${Number(y) + 12}L170 ${Number(y) - 12}`, gold)}
            </g>
          ))}
          {label(106, 224, 'Different real clocks', cyan)}
          {label(224, 132, '→', gold)}
          <ellipse cx="360" cy="80" rx="86" ry="22" stroke={gold} />
          {line('M274 80Q360 326 446 80', gold)}
          <ellipse cx="360" cy="164" rx="48" ry="12" stroke={dim} />
          {line('M286 108Q360 300 434 108', cyan)}
          {line('M286 108Q360 300 434 108', mint, 'none', '7 6')}
          {dot(360, 198, mint, 9)}
          {label(360, 248, 'V̇(ξ) ≤ 0 · never climbs', mint)}
          {label(240, 304, 'Joy of Abstraction · one proof fits all', gold)}
        </>
      );
    default:
      throw new Error('Unknown book visual: ' + key);
  }
}

export function BookIdeaStage({
  lessonId,
  subBeat,
  compact = false,
}: {
  lessonId: number;
  subBeat: number;
  compact?: boolean;
}) {
  const lesson = LESSONS[lessonId];
  const beat = lesson.gmScript.bookBeats[subBeat];
  return (
    <figure className="book-stage" data-compact={compact}>
      <figcaption>
        <span className="qgp-pill">1{subBeat ? 'b' : 'a'} · Book Idea</span> L{lessonId + 1} / {lesson.chapterTag}
      </figcaption>
      <h2>{beat.label.split(' — ')[1]}</h2>
      <svg
        key={beat.visualKey}
        role="img"
        aria-label={beat.label}
        viewBox="0 0 480 320"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <desc>{beat.sayBullets.join(' ')}</desc>
        {diagram(beat.visualKey)}
      </svg>
      <p>{beat.askRoom}</p>
    </figure>
  );
}

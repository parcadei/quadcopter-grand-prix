export interface LessonQuestionOption {
  id: 'A' | 'B' | 'C';
  label: string;
  correct: boolean;
  diagnosticFeedback: string;
}

export interface LessonDefinition {
  id: number;
  gmScript: {
    bookBeats: Array<{
      label: string;
      speakerNote: string;
      sayBullets: [string, string, string];
      visualKey: string;
      askRoom?: string;
    }>;
    visBeats: Array<{
      label: string;
      pointAt: string;
      speakerNote: string;
      sayBullets: [string, string, string];
      caveat?: string;
    }>;
    beat3Poll: { hostCue: string; watchFor: string; speakerNote?: string };
    beat4Name: {
      conceptName: string;
      formula: string;
      speakerNote: string;
      sayBullets: [string, string, string];
      garageBridge: string;
    };
  };
  chapterTag: string;
  bookTieIn: string;
  title: string;
  dayZeroHook: string;
  fastTrackHook: string;
  sceneLeftLabel: string;
  sceneRightLabel: string;
  altViewLabel: string;
  rung2Prose: string;
  rung2StopMapping: string;
  rung3Question: string;
  options: [LessonQuestionOption, LessonQuestionOption, LessonQuestionOption];
  rung4RetiredFormalism: string;
  rung4TransferBridge: string;
  citation: string;
  quote: string;
}

export const LESSONS: readonly LessonDefinition[] = [
  {
    id: 0,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Open-Loop vs. Negative Feedback & Droop (Ch. 1.1 & 2.3)',
          speakerNote:
            'In Chapters 1 and 2, Åström and Murray ask a simple question: how do you hold steady when the world keeps pushing on you? Picture driving up a hill with your foot frozen on the gas. The hill slows you down and nothing reacts — that is open-loop control. Now turn on cruise control so the engine pushes harder whenever you slow down. Pushing back against a drop is negative feedback. Here is the sneaky trap: if cruise control only pushes harder when there is a gap right now, then climbing back to full speed wipes the gap to zero. That drops your extra push to zero too, so the hill shoves you right back down. You stay a little slow just to keep pushing — proportional droop.',
          sayBullets: [
            'A fixed pedal cannot answer a hill.',
            'Cruise control pushes back as speed falls.',
            'Without a gap the extra push disappears.',
          ],
          visualKey: 'hill',
          askRoom: 'Why stay a little slow?',
        },
        {
          label: '1b · Book Idea — Integral Memory & Making Good Systems from Cheap Parts (Ch. 2.3 & 2.5)',
          speakerNote:
            'How do cruise control and James Watt’s steam engines beat that droop? Give the controller a separate throttle dial. While you are still slow or low, that dial clicks up one notch at a time: plus one, plus two, plus three. When you climb back to target and the gap hits zero, the dial stops clicking higher. It stays parked at plus three instead of snapping back to zero. That saved plus three keeps holding the hill back even with zero gap — engineers call that integral action. Harold Black found a bonus in Chapter 2.5: feed part of a sloppy amplifier’s output back to subtract from its input, and extra jumps cancel themselves out, so cheap parts act steady.',
          sayBullets: [
            'Keep a running total of the gap.',
            'Hold the trim when speed recovers.',
            'Black used feedback to tame uneven amplifiers.',
          ],
          visualKey: 'memory',
          askRoom: 'What stays when the gap disappears?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Headwind Climb at the Gate (Drone A: P-Only vs. Drone B: PI)',
          pointAt:
            'Point at the dashed gold height line inside the gate: Drone A parks stubbornly below gold once the headwind hits; Drone B dips, remembers the gap, and climbs flush onto center.',
          speakerNote:
            'Watch the gold line inside the gate when the headwind hits. Both drones drop at first, then stop falling and tell two different stories. Drone A only pushes harder when there is a gap right now. If Drone A climbed back to the gold line, its gap would hit zero, its extra push would drop to zero, and the wind would shove it right back down. So Drone A gets stuck low. Now watch Drone B. Picture a separate throttle dial clicking up plus one, plus two, plus three while it sits low. When Drone B reaches the gold line, the dial stops clicking higher, yet stays parked at plus three — holding the wind back even at zero gap.',
          sayBullets: [
            'Both drones are aiming for the exact same gold target line inside the gate.',
            'The wind shoves both of them down — then watch what happens once they stop falling.',
            'Drone A settles low and stays there, while Drone B finishes the climb back to center.',
          ],
          caveat:
            'Where the picture stops: even the smartest integral memory hits a wall if the motors max out at 100% throttle.',
        },
        {
          label: '2b · Visualise It — Zoom Into a Worn Motor (Ch. 2.5 Robustness)',
          pointAt:
            'Camera glides in onto the 4 motors: notice the taller amber trim bar on one worn motor keeping the whole frame dead level.',
          speakerNote:
            'Now zoom in on the four motors. Imagine one corner has a worn bearing, so it gives less lift for the same command. The controller never knows the bearing is bad. It only watches how level the drone actually sits, spots that one corner sagging low, and feeds that exact motor more power. It keeps turning that corner up until the whole frame sits flat again. That is why negative feedback makes uneven, real-world parts behave like clean ones.',
          sayBullets: ['One corner loses lift.', 'Watch its amber command rise.', 'The frame stays level.'],
        },
      ],
      beat3Poll: {
        hostCue: 'Ask the room why Drone A stays parked below the line even though it’s flying steadily.',
        watchFor:
          'People often confuse hovering steadily with being on target — steady just means forces balance.',
      },
      beat4Name: {
        speakerNote:
          'Think about that worn motor. The controller never finds out *why* that corner is weak. It only sees the corner sagging low and asks that motor for more power until the drone sits level. Harold Black did the same thing with uneven amplifiers by subtracting output from input. Our drone pairs two pushes together. The proportional push reacts only to today’s gap, so it dies out at the gold line. The integral dial clicks up while you are low and stays parked at plus three to hold steady wind back at zero gap — as long as the motors still have power to spare.',
        conceptName: 'Proportional + Integral (PI) Feedback',
        formula: 'u(t) = [Kₚ · e(t)]  +  [Kᵢ · ∫ e(τ) dτ]',
        sayBullets: [
          'P-only control always trades away a little accuracy to hold back a steady push (proportional droop).',
          'Adding integral memory builds up the trim you need so steady error can actually hit zero.',
          'Watch out in the Garage: if your motors hit their ceiling, no controller math can invent more thrust.',
        ],
        garageBridge:
          'In the Garage, you’ll pick between P-Only Stabilizer (cheap, droops on Zone 1 Headwind Ramp) and PI Attitude Core (erases steady droop) — and tune your Kₚ and Kᵢ sliders.',
      },
    },
    chapterTag: 'Ch. 1.1, 1.6, 2.3 & 2.5',
    bookTieIn:
      "Cruise control climbing a hill, James Watt's steam governor & Harold Black's negative-feedback amplifier",
    title: 'Negative Feedback, Proportional Droop, Integral Memory & Robustness',
    dayZeroHook:
      'You lift your quad to a hover, and a side gust pushes it down. If the motors only ever run the throttle you set before takeoff, the quad keeps sinking until you notice and correct. Why does waiting to react always leave a gap, and what changes when the quad senses its own height and trims the motors for you?',
    fastTrackHook:
      'A fixed-throttle quad sags under every gust; closing the loop turns that gap into a correction. Where does the correction come from, and why does memory matter?',
    sceneLeftLabel: 'P only: quad settles below target',
    sceneRightLabel: 'PI: accumulated error restores target altitude',
    altViewLabel: 'Side profile · target altitude',
    rung2Prose:
      'Watch the gold line inside the gate when the headwind hits. Both drones drop at first, then stop falling and tell two different stories. Drone A only pushes harder when there is a gap right now. If Drone A climbed back to the gold line, its gap would hit zero, its extra push would drop to zero, and the wind would shove it right back down. So Drone A gets stuck low. Now watch Drone B. Picture a separate throttle dial clicking up plus one, plus two, plus three while it sits low. When Drone B reaches the gold line, the dial stops clicking higher, yet stays parked at plus three — holding the wind back even at zero gap. Zoom in on a worn motor: the controller sees that corner sagging and adds power without knowing why it is weak.',
    rung2StopMapping:
      'Where the picture stops: even the smartest integral memory hits a wall if the motors max out at 100% throttle.',
    rung3Question:
      'Your quad hovers steadily in a constant wind with a proportional-only height controller, settling slightly below target. Why?',
    options: [
      {
        id: 'A',
        label: 'The height sensor is broken and reports zero error.',
        correct: false,
        diagnosticFeedback:
          'A broken sensor would drift wildly; steady flight below target means forces balance at a nonzero gap.',
      },
      {
        id: 'B',
        label: 'Proportional control needs a nonzero error to produce the extra thrust that cancels the wind.',
        correct: true,
        diagnosticFeedback:
          'Spot on — with P-only control, zero gap means zero extra push, so it must droop to fight steady wind.',
      },
      {
        id: 'C',
        label: 'The wind is too strong for any controller to reject.',
        correct: false,
        diagnosticFeedback:
          'Adding integral memory drives steady error to zero as long as the motors still have thrust left.',
      },
    ],
    rung4RetiredFormalism:
      'Fixed throttle is open-loop control. Both panes show negative feedback: proportional action alone versus proportional action with integral memory. The steady offset under proportional-only control is called proportional droop, and the integral term removes it by integrating error over time: u(t) = K_p e(t) + K_i ∫ e(τ) dτ.',
    rung4TransferBridge:
      'In the Garage, you’ll pick between P-Only Stabilizer (cheap, droops on Zone 1 Headwind Ramp) and PI Attitude Core (erases steady droop) — and tune your Kₚ and Kᵢ sliders.',
    citation: 'Åström & Murray, Ch. 1.1 p. 13 & Ch. 2.3 pp. 53–55',
    quote: 'Feedback is a powerful tool that can be used to compensate for uncertainty in a system.',
  },
  {
    id: 1,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Why One Knob Forces a Tug-of-War (Ch. 2.4)',
          speakerNote:
            'In Section 2.4, Åström and Murray spot a nasty tug-of-war once your drone has to fight wind AND fly to new gates. That new-target job is the servo problem. When a gust shoves you sideways, you want hard, instant pushback. When you flick the stick toward a new gate, you want a smooth turn without swinging past the corner. With just one knob, cranking it up to crush wind makes your sudden stick jump look like a huge fake error. So the motors slam too hard and fling you wide. Turn that knob down for calm turns, and gusts shove you off line.',
          sayBullets: [
            'Stiff control fights gusts.',
            'It also makes stick steps abrupt.',
            'One dial sets both responses.',
          ],
          visualKey: 'tug',
          askRoom: 'Which job suffers if we soften the dial?',
        },
        {
          label: '1b · Book Idea — Two Doors, One Dimmer Switch for β (Fig. 2.11)',
          speakerNote:
            'Look at the two separate doors into the controller from Figure 2.11 in Chapter 2. On the top door, whenever you snap the stick hard toward a new gate, your stick command first passes through a dimmer switch called β — say 50% — turning a sharp step into a gentle kick so you don’t overshoot. On the bottom door, any outside gust shoving the drone bypasses that dimmer completely and hits the motors at 100% full muscle. Meanwhile, the separate memory dial still watches the full gap so you still finish dead-on target. Giving your stick its own dimmer while keeping full muscle for wind is called two-degree-of-freedom control, or 2-DOF.',
          sayBullets: [
            'Top door: stick snap goes through dimmer β (smooth turn).',
            'Bottom door: wind gust skips β (100% full muscle).',
            'Memory dial still finishes dead-on target.',
          ],
          visualKey: 'paths',
          askRoom: 'Which door completely skips the dimmer switch?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Slalom Overshoot vs. Clean 2-DOF Carving',
          pointAt:
            'Camera elevates above the Zone 2 slalom gates: compare the yellow ribbon swinging wide past the cyan ideal centerline on Drone A vs. Drone B hugging every gate cleanly.',
          speakerNote:
            'Look down from above at the glowing cyan path through the gates. Both drones keep the exact same strong pushback against wind. In Pane A, one shared knob treats every sudden gate jump like a giant fake error, so the motors slam too hard and the yellow ribbon swings wide past the turn. In Pane B, turning down the dimmer switch β on the stick door shrinks that first kick, so Drone B hugs the cyan path cleanly. Meanwhile, real wind hitting the drone skips the dimmer and still gets pushed back at full 100% strength.',
          sayBullets: [
            'Watch the glowing flight trails as the drones change direction between gates.',
            'Drone A pushes hard enough to fight wind, so it flings itself past every new turn.',
            'Drone B stays rock-solid in wind and still carves clean, tight corners.',
          ],
          caveat:
            'Where the picture stops: splitting the paths happens inside flight-controller code — both paths still share the exact same motors and thrust ceiling.',
        },
      ],
      beat3Poll: {
        hostCue: 'Have the room pick the architecture that breaks the tug-of-war between gusts and turns.',
        watchFor: 'Turning one gain higher or lower always helps one job by hurting the other.',
      },
      beat4Name: {
        speakerNote:
          'This fix is super simple: send your pilot stick and the real wind through two different doors. Turn down a dimmer switch called β on the stick door so a sudden flick stops slamming the motors and swinging you past the gate. Leave the real-motion door wide open, so gusts still hit 100% of your strong pushback. Keep the full gap inside your parked memory dial so you still finish dead on the line. Splitting wind pushback from stick feel gives you two degrees of freedom — 2-DOF control.',
        conceptName: 'Two-Degree-of-Freedom Control',
        formula: 'u(t) = [Kₚ(βr − y)]  +  [Kᵢ ∫ (r − y) dτ]',
        sayBullets: [
          'Feedback stays stiff against outside gusts while setpoint weight β softens the initial stick kick.',
          'Because the memory term still tracks the full error, you reach the exact target without overshoot.',
          'In the Garage, β lets you dial in crisp gate turns without touching your gust defense.',
        ],
        garageBridge:
          "In the Garage, unlocking 2-DOF Betaflight unlocks the β Setpoint Weight slider so you can crush Zone 2's FPV Slalom Gates without losing stability in Zone 3 wind.",
      },
    },
    chapterTag: 'Ch. 2.4',
    bookTieIn:
      'Ch. 2.4 Fig. 2.11 — Disturbance attenuation vs. the servo problem (reference tracking) and setpoint weight β',
    title: 'The Servo Tug-of-War & Two Degrees of Freedom (2-DOF)',
    dayZeroHook:
      'You tune one gain on your quad until it shrugs off a crosswind, but now the quad swings past each turn and takes time to settle. Turn the gain down and turns feel crisp, yet the wind pushes the quad off course again. Why does a single knob pit wind rejection against turn response, and how do two separate paths end the tug-of-war?',
    fastTrackHook:
      'One gain cannot both crush disturbances and track stick commands crisply; splitting the paths into feedback and reference shaping resolves the conflict.',
    sceneLeftLabel: 'Single gain: rejects wind but overshoots the turn',
    sceneRightLabel: 'Split paths: feedback rejects wind, feedforward shapes stick response',
    altViewLabel: 'Overhead · slalom path',
    rung2Prose:
      'Look down from above at the glowing cyan path through the gates. Both drones keep the exact same strong pushback against wind. In Pane A, one shared knob treats every sudden gate jump like a giant fake error, so the motors slam too hard and the yellow ribbon swings wide past the turn. In Pane B, turning down the dimmer switch β on the stick door shrinks that first kick, so Drone B hugs the cyan path cleanly. Meanwhile, real wind hitting the drone skips the dimmer and still gets pushed back at full 100% strength.',
    rung2StopMapping:
      'Where the picture stops: splitting the paths happens inside flight-controller code — both paths still share the exact same motors and thrust ceiling.',
    rung3Question:
      'You want a quad that shrugs off gusts AND snaps cleanly to new stick angles without overshooting. What matches the 2-DOF idea?',
    options: [
      {
        id: 'A',
        label: 'Crank the single feedback gain higher until gusts vanish.',
        correct: false,
        diagnosticFeedback: 'One higher gain also amplifies stick jumps, making turns overshoot even harder.',
      },
      {
        id: 'B',
        label:
          'Keep feedback tuned for wind rejection and add a separate reference-shaping path for stick commands.',
        correct: true,
        diagnosticFeedback: 'Exactly — separate knobs let you tune gust defense and crisp turns independently.',
      },
      {
        id: 'C',
        label: 'Remove feedback completely and fly purely on stick commands.',
        correct: false,
        diagnosticFeedback: 'Without feedback the quad can’t sense or reject gusts at all.',
      },
    ],
    rung4RetiredFormalism:
      'This is a Two-Degree-of-Freedom (2-DOF) controller: the feedback path is tuned to attenuate disturbances, and a feedforward or setpoint-weight path shapes the reference response. A common form weights the reference by β: u = K_p(β r − y) + K_i ∫(r − y) dτ, so β < 1 softens stick response without weakening disturbance rejection.',
    rung4TransferBridge:
      "In the Garage, unlocking 2-DOF Betaflight unlocks the β Setpoint Weight slider so you can crush Zone 2's FPV Slalom Gates without losing stability in Zone 3 wind.",
    citation: 'Åström & Murray, Ch. 2.4 p. 59',
    quote:
      'The feedback controller is designed to attenuate disturbances, while the feedforward controller shapes the response to reference signals.',
  },
  {
    id: 2,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Feedback Always Plays Catch-Up; Feedforward Looks Ahead (Ch. 1.2)',
          speakerNote:
            'In Section 1.2, Åström and Murray compare two ways to time your push. Feedback always arrives late. It only subtracts where you are from where you want to be, so while you are still on track its answer is zero. A gust has to shove you off course before feedback even wakes up. Now picture a wind gauge sitting upstream that feels the gust before your drone gets there — like checking a weather app before stepping outside. Acting on that early heads-up while your error is still zero is called feedforward.',
          sayBullets: [
            'Correction needs an error.',
            'Wind readings can arrive before drift.',
            'Timing changes what we can do.',
          ],
          visualKey: 'preview',
          askRoom: 'When can we know about the gust?',
        },
        {
          label: '1b · Book Idea — Why You Always Pair Feedforward With Feedback',
          speakerNote:
            'Here is the catch: feedforward never looks back to check how the drone actually flew. It takes a wind reading from down the tunnel, makes a best guess at how hard to lean, and fires. If the radio message arrives a blink late, or the air swirls before reaching the props, feedforward cannot tell it guessed wrong. That small miss quietly piles up into drift. Real drones always pair both tools together: feedforward blocks most of the big gust right when it hits, and feedback sweeps up whatever little wobble slips through.',
          sayBullets: ['Estimate the push.', 'Lean early to cancel most of it.', 'Correct whatever remains.'],
          visualKey: 'sum',
          askRoom: 'What if the wind meter reads low?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Zone 3 Wind-Tunnel Turbine & Stationary Anemometer',
          pointAt:
            'Spot the spinning cup anemometer on the wind mast, the gold radio pulse shooting to Drone B, and the sideways drift bar growing on Drone A.',
          speakerNote:
            'Look at the spinning cups sitting beside the Zone 3 wind tunnel — a stationary cup anemometer. Cameras cannot see clear air, so the drone uses two real early clues: its camera spots the solid gates ahead, and those cups radio wind speed before the drone enters the jet. In Pane A, feedback outputs zero until the wind shoves Drone A sideways and creates an error. In Pane B, that gold radio pulse tells Drone B to lean just as the air arrives, canceling most of the shove so feedback only cleans up the tiny leftover wobble.',
          sayBullets: [
            'Spot the spinning wind meter on the mast and the big turbine fan behind the drones.',
            'Watch the gold radio pulse hit Drone B before it enters the wind stream.',
            'Compare when each drone tilts: Drone A waits to drift, while Drone B leans as the gust hits.',
          ],
          caveat:
            'Where the picture stops: real radio telemetry has delay and measures wind at the mast rather than right at the propellers.',
        },
      ],
      beat3Poll: {
        hostCue: 'Ask the room which pair of real sensors gives genuine advance warning before the drift starts.',
        watchFor:
          'A gyro only feels the quad tilting after the gust has already hit — and a camera can’t see empty air.',
      },
      beat4Name: {
        speakerNote:
          'Feedback is always late because target minus actual equals zero until a gust knocks you off course. Using gate preview and that stationary cup anemometer to lean the moment wind arrives is feedforward control — you block most of the shove before you drift. Still, feedforward never checks whether its guess worked, so radio delay or surprise swirls slowly turn into drift if it flies alone. Put both together and you win twice: feedforward handles the big shove early, and feedback wipes out whatever tiny gap stays behind.',
        conceptName: 'Feedforward + Feedback',
        formula: 'u(t) = [u_ff(preview, wind)]  +  [u_fb(error)]',
        sayBullets: [
          'Feedforward acts before the error exists by measuring the disturbance or path ahead.',
          'Because predictions and radio links are never perfect, feedback still cleans up the leftovers.',
          'Together they beat either one alone — fast anticipation plus guaranteed error cleanup.',
        ],
        garageBridge:
          "In the Garage, fitting the Path + Wind Link sensor slot gives your quad feedforward pre-lean through Zone 3's Crosswind Turbine Fan.",
      },
    },
    chapterTag: 'Ch. 1.2 & 1.6',
    bookTieIn: 'Ch. 1.2 Fig. 1.3 — Reactive feedback vs. proactive feedforward from a measured disturbance',
    title: 'Feedforward: Acting Before the Disturbance Arrives',
    dayZeroHook:
      "Your quad flies through a gate, and a crosswind fan ahead is about to blast it sideways. Waiting for the quad to drift means it already missed the line. What if the quad could lean into the gust before it arrives, using the upcoming gate path preview and a wind-speed reading from the fan's own stationary cup anemometer?",
    fastTrackHook:
      'Feedback corrects after the drift; feedforward leans before it, using gate-path preview and a stationary fan anemometer beacon.',
    sceneLeftLabel: 'Feedback only: quad drifts, then corrects after the gust',
    sceneRightLabel: 'Feedforward + feedback: quad leans early using gate preview and anemometer telemetry',
    altViewLabel: 'Overhead · wind corridor and anemometer',
    rung2Prose:
      'Look at the spinning cups sitting beside the Zone 3 wind tunnel — a stationary cup anemometer. Cameras cannot see clear air, so the drone uses two real early clues: its camera spots the solid gates ahead, and those cups radio wind speed before the drone enters the jet. In Pane A, feedback outputs zero until the wind shoves Drone A sideways and creates an error. In Pane B, that gold radio pulse tells Drone B to lean just as the air arrives, canceling most of the shove so feedback only cleans up the tiny leftover wobble.',
    rung2StopMapping:
      'Where the picture stops: real radio telemetry has delay and measures wind at the mast rather than right at the propellers.',
    rung3Question:
      'Approaching the Zone 3 Crosswind Turbine Fan, which pair of signals actually supports leaning BEFORE the gust pushes you?',
    options: [
      {
        id: 'A',
        label: "The FPV gate-path preview and the fan's stationary cup anemometer telemetry.",
        correct: true,
        diagnosticFeedback:
          'Exactly — the camera previews solid gates and the stationary anemometer broadcasts wind speed ahead.',
      },
      {
        id: 'B',
        label: "Only the quad's onboard gyro after it starts tilting.",
        correct: false,
        diagnosticFeedback:
          'A gyro only detects motion after the gust already hit — that’s reactive feedback, not feedforward.',
      },
      {
        id: 'C',
        label: 'Pointing the camera at the empty air between gates to watch the wind.',
        correct: false,
        diagnosticFeedback: 'Cameras track solid landmarks; they can’t see invisible wind.',
      },
    ],
    rung4RetiredFormalism:
      'This is feedforward control: a measured disturbance or reference preview drives a proactive command before the error appears. In equation form, u(t) = u_ff(t) + u_fb(t), where u_ff uses the previewed path and anemometer wind estimate, and u_fb corrects residual error.',
    rung4TransferBridge:
      "In the Garage, fitting the Path + Wind Link sensor slot gives your quad feedforward pre-lean through Zone 3's Crosswind Turbine Fan.",
    citation: 'Åström & Murray, Ch. 1.2 pp. 14–16 & Ch. 1.6',
    quote:
      'Feedforward is a proactive strategy that responds to measured disturbances before they affect the process output.',
  },
  {
    id: 3,
    chapterTag: 'Ch. 1.7 & 2.6',
    bookTieIn:
      'Ch. 1.7 (Feedback + Logic) & Ch. 2.6 (Positive feedback with a ceiling: bistable latches, thermostats & clocks)',
    title: 'Positive Feedback, Bistable Switches, Hysteresis & Clocks',
    dayZeroHook: 'Why does one pair of jets keep sputtering while the other stays lit?',
    fastTrackHook: 'Can remembering the last mode keep a noisy sensor from flipping the switch?',
    sceneLeftLabel: 'One threshold · chatter',
    sceneRightLabel: 'Two thresholds · latched',
    altViewLabel: 'Inspect belly ring',
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Positive Feedback + a Ceiling Creates Memory (Ch. 2.6)',
          speakerNote:
            'So far negative feedback pushed back against change to stay calm. Section 2.6 flips that sign. Nudge the system past center and it pushes harder the same way, creating an even bigger push — positive feedback, like a mic squealing near a speaker. Now add a ceiling and a floor so it cannot grow forever. The push slams flat against the ceiling and pins itself there. Small bumps back cannot beat that push, so it stays stuck at whichever end you tipped it to. That gives you a bistable switch — one bit of memory.',
          sayBullets: [
            'Reinforce a small change.',
            'Limits stop runaway growth.',
            'Either end can hold the switch.',
          ],
          visualKey: 'latch',
          askRoom: 'Where does it settle after a nudge?',
        },
        {
          label: '1b · Book Idea — Hysteresis Stops Chatter & Makes Clocks (Ch. 1.7 & 2.6)',
          speakerNote:
            'Now mix that latch with on-off rules from Section 1.7. A home thermostat does not flip at one number. It turns heat ON below 19 degrees and OFF above 20. With only one mark, tiny sensor jitter bounces back and forth across that mark and clicks the switch nonstop. Splitting the ON mark and OFF mark creates a gap called hysteresis. Once heat clicks ON below 19, little wiggles near 19 cannot jump all the way to 20, so the switch stays calm. Hook up a slow tank that fills one way and drains the other, and you build a clock.',
          sayBullets: [
            'Heat below nineteen and stop above twenty.',
            'Remember the last choice between marks.',
            'Charging and discharging make a clock.',
          ],
          visualKey: 'clock',
          askRoom: 'Is the heat on at nineteen and a half?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Chattering Threshold vs. Latched Mode Switch',
          pointAt:
            'Zoom tight onto the quad’s belly green Angle Failsafe ring and twin rear Boost jets as the yellow sensor light jitters near the mark.',
          speakerNote:
            'Watch the yellow sensor dot jiggle near the trip line. In Pane A, there is only one line, so every tiny wiggle crosses above and below that exact same number. Drone A flickers nonstop between its green safety ring and twin boost jets. In Pane B, latching sets two gold lines, high and low. Once the dot crosses the high line and snaps boost jets ON, small dips back near that high line still sit way above the low line. Drone B ignores the jitter and stays cleanly latched.',
          sayBullets: [
            'Follow the moving light.',
            'Compare the two tails.',
            'Listen for a reason to change modes.',
          ],
          caveat:
            'Where the picture stops: a wider hysteresis band blocks bigger noise wiggles, but also adds delay before a genuine mode change.',
        },
      ],
      beat3Poll: {
        hostCue: 'Compare the same reading on the way up and down.',
        speakerNote:
          'Picture the boost jets burning just after the dot crossed the high gold line. Now I slide the dot back until it sits dead center between both lines. Before you vote, picture coming into that exact same middle spot from below while the green safety ring glows. One photo of the sensor shows the exact same number both times. Tell your neighbor what extra clue you need just to know which light should turn on.',
        watchFor: 'The middle of the band is not a third mode.',
      },
      beat4Name: {
        conceptName: 'Bistable switches, hysteresis & clocks',
        formula: '[x ≥ H → Boost,  x ≤ L → Failsafe]   |   [L < x < H → Hold Last Mode]',
        speakerNote:
          'When a tiny nudge pushes harder the same way until it slams into a ceiling, it gets stuck at one of two ends — a bistable switch. Splitting the turn-ON line from the turn-OFF line gives you hysteresis. Once it trips high, tiny wiggles near the high line cannot reach all the way down to the low line, so buzzing stops. Add a slow part that charges in one mode and drains in the other. Each crossing flips direction again, turning that same two-line switch into a steady clock.',
        sayBullets: [
          'Positive feedback reinforces a choice.',
          'Limits keep the output bounded.',
          'Repeated charging and discharging can set a clock period.',
        ],
        garageBridge:
          'In the Garage, Slot 5 (Mode Logic) lets you pick Angle Failsafe (latched recovery dome) or Acro Boost (twin afterburners) on top of your continuous flight controller.',
      },
    },
    rung2Prose:
      'Watch the yellow sensor dot jiggle near the trip line. In Pane A, there is only one line, so every tiny wiggle crosses above and below that exact same number. Drone A flickers nonstop between its green safety ring and twin boost jets. In Pane B, latching sets two gold lines, high and low. Once the dot crosses the high line and snaps boost jets ON, small dips back near that high line still sit way above the low line. Drone B ignores the jitter and stays cleanly latched.',
    rung2StopMapping:
      'Where the picture stops: a wider hysteresis band blocks bigger noise wiggles, but also adds delay before a genuine mode change.',
    rung3Question:
      'Acro Boost is currently ON. The sensor reading dips below the upper threshold, but stays above the lower threshold. What happens with hysteresis?',
    options: [
      {
        id: 'A',
        label: 'It immediately snaps back to Angle Failsafe.',
        correct: false,
        diagnosticFeedback:
          'That only happens with a single noisy threshold; the lower trip mark hasn’t been crossed.',
      },
      {
        id: 'B',
        label: 'It stays latched in Acro Boost until the reading drops past the lower threshold.',
        correct: true,
        diagnosticFeedback:
          'Exactly — inside the hysteresis band, memory of the previous mode holds the switch steady.',
      },
      {
        id: 'C',
        label: 'It blends both modes at 50% power.',
        correct: false,
        diagnosticFeedback:
          'A bistable switch latches cleanly into one of two stable states rather than blending them.',
      },
    ],
    rung4RetiredFormalism:
      'A bounded positive feedback latch has two stable states. Hysteresis separates their switching thresholds.',
    rung4TransferBridge:
      'In the Garage, Slot 5 (Mode Logic) lets you pick Angle Failsafe (latched recovery dome) or Acro Boost (twin afterburners) on top of your continuous flight controller.',
    citation: 'Åström & Murray, Ch. 1.7 & 2.6',
    quote: 'Classroom paraphrase: Between the thresholds, the last choice matters.',
  },
  {
    id: 4,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — A Model Is a Lens: Two Ways to Look at a System (Ch. 3.1)',
          speakerNote:
            'Chapter 3 starts with a reality check: no math model is a tiny copy of a real drone. Details that look invisible during a calm hover — like the blink it takes a motor to speed up — suddenly take over during a hard turn. So every model is just a lens built for one question. Crack the shell open to watch how inside parts store energy and push each other, and you build a state-space model. Keep the lid shut, poke the throttle, and watch the output — an input–output model.',
          sayBullets: [
            'Choose details to suit the question.',
            'Follow hidden motion from inside.',
            'Measure responses from outside.',
          ],
          visualKey: 'lens',
          askRoom: 'What matters more in a turn than in hover?',
        },
        {
          label: '1b · Book Idea — Why Every Model Lives Inside an Uncertainty Lemon (Fig. 3.5b)',
          speakerNote:
            'Every detail you ignore builds a wall where your simple straight-line math shortcut stops matching real flight. Ask for 120% thrust at the top wall, and motors max out at 100% — they cannot give more. Drop too tiny at the bottom wall, and prop buzz static hides the real signal so the drone chases fake bumps. Shake commands too fast at the fast-speed wall, and motor spin-up delay delivers each push late — turning help into anti-push that shakes you harder. Draw those three walls together and you get Figure 3.5b: the uncertainty lemon.',
          sayBullets: [
            'Noise hides weak signals.',
            'Strong commands run out of thrust.',
            'Fast commands outrun the motors.',
          ],
          visualKey: 'lemon',
          askRoom: 'Which wall stops a full-power climb?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Inside the Box (Exploded Drone) vs. Outside the Box (Poked Cube)',
          pointAt:
            '2a: Pane A explodes the drone apart showing glowing internal socket pins (State Space); Pane B seals it in a glass box poked by a gold step pulse (Input–Output).',
          speakerNote:
            'Compare both lenses side by side. In Pane A, we pop the shell open so you can trace glowing pins wiring sensors, brains, and motors together. That is an inside-the-box view, where you predict flight by watching how the parts push on each other. In Pane B, we keep the glass lid shut, poke the throttle with one gold jump, and record how high the drone climbs — catching real surprises our inside drawing left out.',
          sayBullets: [
            'Follow the internal states.',
            'Pulse the sealed box.',
            'Measure the response without seeing its parts.',
          ],
        },
        {
          label: '2b · Visualise It — Breaching the Uncertainty Lemon',
          pointAt:
            '2b: Each drone sits inside the glowing gold Uncertainty Lemon beside its cyan ghost — watch Drone B hit full throttle and turn red as it pulls away from its ghost.',
          speakerNote:
            'Both drones hover calmly inside the glowing gold lemon, staying glued to their blue ghost copy. Now ask for a hard, fast climb. Watch Drone B smack into the top wall: its motors hit 100% max power and simply cannot deliver the extra lift the ghost expects. Fast commands also hit motor spin-up delay, so pushes arrive late and shake Drone B harder. The shell turns red and splits from the ghost — proving Drone B just stepped outside the safe zone.',
          sayBullets: [
            'Compare each hovering drone with its prediction ghost.',
            'Watch Drone B’s motors run out of thrust during the climb.',
            'The red shell marks where the prediction stops matching flight.',
          ],
          caveat:
            'Where the picture stops: real boundaries aren’t a sharp glass wall — they shrink fuzzily as batteries drain or props get bent.',
        },
      ],
      beat3Poll: {
        hostCue: 'Ask why a model that works beautifully in hover breaks down at full throttle.',
        watchFor:
          'A model failing at the limit doesn’t mean it’s useless everywhere — it means you left its safe zone.',
      },
      beat4Name: {
        speakerNote:
          'Draw push size against shake speed, and those three walls pinch into the almond shape in Figure 3.5b — the uncertainty lemon. Above the top wall, motors cap at 100% power and fall short. Below the bottom wall, sensor static drowns tiny signals in buzz. Past the fast-speed wall, motor delay makes rapid pushes arrive late, turning help into wobble-feeding anti-push. Inside the lemon, your simple math shortcut matches real flight closely. That is why engineers poke real drones near those edges on a test stand before race day.',
        conceptName: 'The Uncertainty Lemon & Model Validity',
        formula: '[Noise Floor < |u(ω)| < Thrust Ceiling]   &   [ω < ω_lag]',
        sayBullets: [
          'Every model is an approximation with a finite safe operating zone (the uncertainty lemon).',
          'Actuator ceilings, sensor noise floors, and hidden high-speed lag form its three walls.',
          'Before racing, you’ll poke your quad on the Lemon Dyno to verify you stay inside the safe zone.',
        ],
        garageBridge:
          'In the Garage, you’ll get 3 black-box pokes on the Lemon Dyno (Step, Gust, Shake) to test whether your real quad stays inside its Uncertainty Lemon before racing!',
      },
    },
    chapterTag: 'Ch. 3.1 (Fig. 3.5b)',
    bookTieIn:
      "Ch. 3.1 — Models are lenses (not copies), State Space vs. Input–Output, and Fig. 3.5b Uncertainty Lemon (+ Khalil's ball)",
    title: 'Models as a Lens: Inside vs. Outside the Box & The Uncertainty Lemon',
    dayZeroHook:
      'Your quad flies beautifully in a calm hover, then clips full throttle on a climb and suddenly the motors cannot push any harder. Push the gain higher and vibration from the props starts shaking the sensor readings. Where does your clean model stop being true, and how do you draw its safe operating zone?',
    fastTrackHook:
      'A model is only trustworthy inside a bounded operating zone set by thrust ceiling, sensor noise floor, and actuator lag.',
    sceneLeftLabel: 'Inside the zone: model matches flight, gains behave predictably',
    sceneRightLabel: 'Outside the zone: thrust saturates, vibration corrupts IMU, lag destabilizes',
    altViewLabel: 'Macro · lag boundary',
    rung2Prose:
      'Compare both lenses side by side. In Pane A, we pop the shell open to trace glowing pins wiring sensors, brains, and motors together — an inside-the-box view. In Pane B, we keep the glass lid shut, poke the throttle with a gold jump, and record the climb. Then inside the glowing gold lemon, both drones match their blue ghost during calm hover. On a hard, fast climb, Drone B caps at 100% thrust and runs into motor delay so pushes arrive late — turning red as it pulls away from its ghost.',
    rung2StopMapping:
      'Where the picture stops: real boundaries aren’t a sharp glass wall — they shrink fuzzily as batteries drain or props get bent.',
    rung3Question:
      "Your quad's model predicts hover beautifully, but fails completely during a full-throttle climb. Which explanation fits Chapter 3.1?",
    options: [
      {
        id: 'A',
        label: 'The model is wrong everywhere and useless.',
        correct: false,
        diagnosticFeedback:
          'It still works inside hover; failure at full throttle points to crossing a boundary, not a useless model.',
      },
      {
        id: 'B',
        label: "Full throttle pushes the quad past the thrust ceiling where the linear model's assumptions break.",
        correct: true,
        diagnosticFeedback: 'Spot on — motor saturation is the top wall of the uncertainty lemon.',
      },
      {
        id: 'C',
        label: "Only the control gain sets the valid zone; battery and motors don't matter.",
        correct: false,
        diagnosticFeedback: 'Battery voltage and motor limits directly move the saturation wall.',
      },
    ],
    rung4RetiredFormalism:
      'This bounded region is the uncertainty lemon (Åström & Murray Fig. 3.5b), and Khalil calls a related idea the ball of uncertainty: a model is valid only within a set of operating conditions bounded by saturation, noise, and lag. Formally, the model holds for states and inputs inside a compact set, not globally.',
    rung4TransferBridge:
      'In the Garage, you’ll get 3 black-box pokes on the Lemon Dyno (Step, Gust, Shake) to test whether your real quad stays inside its Uncertainty Lemon before racing!',
    citation: 'Åström & Murray, Ch. 2.3 & 3.1 pp. 79–81 (Fig. 3.5b); Khalil, Nonlinear Systems p. 494',
    quote:
      'The uncertainty lemon is one way to conceptualize the uncertainty of a system. It illustrates the set of operating conditions over which a model is valid.',
  },
  {
    id: 5,
    gmScript: {
      bookBeats: [
        {
          label: "1a · Book Idea — What 'State' Actually Means (Ch. 3.2)",
          speakerNote:
            'Section 3.2 defines state simply: it is the smallest snapshot of the past you need to predict the next moment. Freeze a race video into one still photo. Two drones can sit at the exact same spot in that photo while one dives down and the other climbs up — so position alone cannot predict what happens next. Add speed and direction, and suddenly both futures separate clearly without watching earlier frames. Engineers collect those must-know numbers into a state, updating smoothly as forces push.',
          sayBullets: [
            'A photo records position.',
            'Velocity tells us where we are headed.',
            'Keep just enough to predict the next moment.',
          ],
          visualKey: 'photo',
          askRoom: 'Can identical photos lead to different futures?',
        },
        {
          label: '1b · Book Idea — Turning Smooth Curves Into Computer Steps (Forward Euler)',
          speakerNote:
            'Real motion curves smoothly, yet a drone’s computer wakes up in separate clock ticks. The simplest stepping rule grabs your current direction and marches straight along that flat line for one tick Δt — called forward Euler. Picture a circle: any straight line leaving a curved rim lands *outside* the circle, farther from the center than before. Take a big slow tick, and you jump way outside where the curve bends even harder. Your next straight hop jumps farther out still, spiraling wider and wider until the math blows up.',
          sayBullets: [
            'Physics bends continuously.',
            'Follow the slope for one tick.',
            'Shorter ticks catch turns sooner.',
          ],
          visualKey: 'tangent',
          askRoom: 'Where will the long hop land?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — 10 Hz Giant Hops vs. 500 Hz Tight Curve',
          pointAt:
            'Overhead view on Zone 5 Banked Hairpin: trace the long straight yellow 10 Hz tangent arrows shooting outside the smooth green 500 Hz arc.',
          speakerNote:
            'Both flight computers run the exact same drone on the exact same banked turn. Only their clock speeds differ. In Pane A at 10 updates a second, Drone A marches straight ahead for a whole tenth of a second on each tick. Because a straight line off a curve always lands outside the circle, every big hop throws Drone A farther out, stacking errors until it spirals wide. In Pane B at 500 updates a second, turning every two milliseconds keeps Drone B’s short hops hugging the real bend.',
          sayBullets: [
            'Both drones start at the exact same spot with the exact same hardware.',
            'Watch the glowing dots on Drone A: each straight hop flies outside the curved turn.',
            'On Drone B, tiny frequent updates keep bending along the real corner.',
          ],
          caveat:
            'Where the picture stops: real flight controllers also filter noisy gyros, so total effective lag is slightly more than just the clock tick.',
        },
      ],
      beat3Poll: {
        hostCue: 'Ask the room why switching from 10 updates per second to 500 fixes the corner wobble.',
        watchFor: 'The motors didn’t get stronger — only the time step between predictions shrank.',
      },
      beat4Name: {
        speakerNote:
          'Marching forward by adding current slope times one clock tick — xₖ₊₁ = xₖ + Δt f(xₖ, uₖ) — is forward Euler. Picture why it fails on tight turns: every straight line leaving a curve lands outside the circle, farther from center than where it started. With slow 10 Hz ticks (100 milliseconds), each miss is big enough that the next steeper hop misses even wider, spiraling outward. Speeding the clock up to 500 Hz (2 milliseconds) chops each straight hop tiny so it hugs the real turn.',
        conceptName: 'State Space & Forward Euler Integration',
        formula: 'x_{k+1} = [x_k]  +  [Δt · f(x_k, u_k)]',
        sayBullets: [
          'Coarse time steps (10 Hz) shoot straight past tight turns and inject artificial instability.',
          'Shrinking Δt to 500 Hz (2 ms) refreshes the direction before tangent error can spiral.',
          'Always match your loop clock to the fastest curve your quad has to fly.',
        ],
        garageBridge:
          "In the Garage, Slot 6 (Loop Clock) forces you to pick between Slow 10 Hz (free, risks Euler fly-off in Zone 5's Banked Hairpin!) and Race 500 Hz.",
      },
    },
    chapterTag: 'Ch. 3.2',
    bookTieIn:
      'Ch. 3.2 — State vector x, continuous ODEs ẋ = f(x,u), and discrete-time Forward Euler pitfalls (pp. 91–93)',
    title: 'State Variables, Continuous Physics & Discrete Steps (Forward Euler)',
    dayZeroHook:
      "Your quad's flight computer updates its estimate every tenth of a second. On a gentle hover that seems fine, but on a tight gate turn the predicted path shoots past the corner and the quad wobbles. Why does a slow update rate make a smooth curve look like a series of overshoots, and what changes at five hundred updates per second?",
    fastTrackHook:
      'A coarse time step makes a tangent line overshoot a tight curve; faster sampling keeps the prediction on the path.',
    sceneLeftLabel: '10 Hz update: tangent step overshoots the tight turn',
    sceneRightLabel: '500 Hz update: small tangent steps hug the curve',
    altViewLabel: 'Overhead · trajectory map',
    rung2Prose:
      'Both flight computers run the exact same drone on the exact same banked turn. Only their clock speeds differ. In Pane A at 10 updates a second, Drone A marches straight ahead for a whole tenth of a second on each tick. Because a straight line off a curve always lands outside the circle, every big hop throws Drone A farther out, stacking errors until it spirals wide. In Pane B at 500 updates a second, turning every two milliseconds keeps Drone B’s short hops hugging the real bend.',
    rung2StopMapping:
      'Where the picture stops: real flight controllers also filter noisy gyros, so total effective lag is slightly more than just the clock tick.',
    rung3Question:
      'A quad wobbles wildly on tight turns at 10 Hz, then flies smoothly at 500 Hz on the exact same hardware. Why?',
    options: [
      {
        id: 'A',
        label: 'At 10 Hz each straight tangent step is too long for the fast turn dynamics, so it overshoots.',
        correct: true,
        diagnosticFeedback: 'Exactly — shrinking Δt keeps the tangent approximation inside the stable region.',
      },
      {
        id: 'B',
        label: 'The 500 Hz controller gives the motors more horsepower.',
        correct: false,
        diagnosticFeedback: 'Same motors and battery — only the step size relative to turn speed changed.',
      },
      {
        id: 'C',
        label: '10 Hz averages over more time so it should be more accurate.',
        correct: false,
        diagnosticFeedback: 'Long steps don’t average a bend; they project a straight line right past it.',
      },
    ],
    rung4RetiredFormalism:
      'This is discrete-time sampling and Forward Euler integration: x_{k+1} = x_k + Δt · f(x_k, u_k). When Δt is too large relative to the fastest dynamics, the Euler tangent overshoots and can even destabilize the simulation; shrinking Δt keeps the step inside the stable region.',
    rung4TransferBridge:
      "In the Garage, Slot 6 (Loop Clock) forces you to pick between Slow 10 Hz (free, risks Euler fly-off in Zone 5's Banked Hairpin!) and Race 500 Hz.",
    citation: 'Åström & Murray, Ch. 3.2 pp. 91–93',
    quote:
      'A common pitfall in numerical simulation is choosing a step size that is too large relative to the fastest dynamics of the system.',
  },
  {
    id: 6,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Why Block Arrows Can Deadlock in a Circle (Ch. 3.3 Eq. 3.21)',
          speakerNote:
            'Section 3.3 warns about drawing physics only as one-way arrows. Suppose Block A needs Block B’s answer at the exact same instant Block B needs A’s answer. It is like telling Alice to write double Bob’s number while Bob writes half of Alice’s number right now — neither has a starting value to plug in. When a block passes input straight to output with zero wait — direct feedthrough — closing that circle creates an algebraic loop. Any step-by-step program freezes solid on step one.',
          sayBullets: [
            'Alice needs Bob’s answer.',
            'Bob needs Alice’s at that instant.',
            'Neither can go first alone.',
          ],
          visualKey: 'circle',
          askRoom: 'Would a faster clock help?',
        },
        {
          label: '1b · Book Idea — How Real Hardware Resolves It: Dynamics & DAEs',
          speakerNote:
            'Real drones never freeze like that, for two simple reasons. First, a real motor cannot jump speed instantly. Its spin speed right now carries over from the instant before, so your command only changes *next* instant’s speed — breaking the circle with a real starting number. Second, bolt two ends together with a stiff carbon arm. Once you know end one’s spot and the arm’s angle, end two’s spot is locked — you cannot move them apart. Mixing motion rules with locked links gives differential-algebraic equations, or DAEs, cutting extra states.',
          sayBullets: [
            'Motor speed carries over.',
            'An arm fixes the distance between ends.',
            'Solve linked positions together.',
          ],
          visualKey: 'arm',
          askRoom: 'Can both ends move independently?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Deadlocked Zero-Lag Trap vs. Dynamic Hardware',
          pointAt:
            'Tight close-up: Drone A sits locked and sparking red on the pad (Zero-Lag ESC loop); Drone B spins up smoothly through a figure-eight.',
          speakerNote:
            'Look closely at both launch pads. Drone A uses an impossible zero-wait motor where thrust asks for acceleration at the exact same instant acceleration asks for thrust. Neither has a starting number, so those red sparks warn that the math program froze on step one. Drone B uses a real motor whose current spin speed carries over from the instant before, giving a real starting number. Its stiff carbon arm locks both linked ends together cleanly, so Drone B lifts right off.',
          sayBullets: [
            'Watch Drone B smoothly pitch and weave while Drone A never leaves the pad.',
            'Drone A is not broken mechanically — its calculation is stuck waiting on itself.',
            'Think about how real motors and carbon arms move together without ever freezing.',
          ],
          caveat:
            'Where the picture stops: the sparks mark a broken causal simulation model, not an actual electrical fire.',
        },
      ],
      beat3Poll: {
        hostCue: 'Have the room pick the fix that breaks the circular deadlock instead of hiding it.',
        watchFor:
          'Changing the clock speed doesn’t help when two values depend on each other at the exact same instant.',
      },
      beat4Name: {
        speakerNote:
          'When two zero-wait blocks demand each other’s answer at the exact same instant, neither has a starting number. That freeze is an algebraic loop. Real motors break it immediately because today’s spin speed carries over from the instant before, so commands change only the *next* instant. Now bolt two parts together with a stiff carbon arm: knowing end one and the angle locks end two completely, so they cannot move apart. Combining motion rules with locked links gives differential-algebraic equations — DAEs — removing one extra state.',
        conceptName: 'Algebraic Loops & DAEs',
        formula: '[ẋ = f(x, z)]   &   [0 = g(x, z)]',
        sayBullets: [
          'Never wire a zero-lag instant loop — break it with real actuator dynamics or a coupled solver.',
          'Physical constraints link variables simultaneously into Differential-Algebraic Equations (DAEs).',
          'In the Garage, a rigid paired chassis uses a DAE constraint to eliminate a redundant state.',
        ],
        garageBridge:
          'In the Garage, watch out for the Zero-Lag ESC trap (instant algebraic-loop DNF!) — and notice how Paired-ch. DAE chassis drops your state count by 1.',
      },
    },
    chapterTag: 'Ch. 3.1 & 3.3',
    bookTieIn:
      'Ch. 3.1 p. 79 & Ch. 3.3 Eq. 3.21 — Direct feedthrough algebraic loops vs. constrained Differential-Algebraic Equations (DAEs)',
    title: 'Algebraic Loops vs. Real Physical Constraints (DAEs)',
    dayZeroHook:
      "You wire a block that computes motor thrust from the quad's acceleration, and another block that computes acceleration from motor thrust. Each one waits for the other's answer before it can produce its own, so the simulation freezes. Why can software deadlock on an instant loop while real linked hardware still moves?",
    fastTrackHook:
      'An instant dependency loop has no solution; real mechanical coupling resolves it through dynamics and reduces the state count.',
    sceneLeftLabel: 'Instant loop: thrust needs acceleration, acceleration needs thrust, deadlock',
    sceneRightLabel: 'Linked hardware: motor and arm move together through dynamics, no deadlock',
    altViewLabel: 'Reverse angle · motor response',
    rung2Prose:
      'Look closely at both launch pads. Drone A uses an impossible zero-wait motor where thrust asks for acceleration at the exact same instant acceleration asks for thrust. Neither has a starting number, so those red sparks warn that the math program froze on step one. Drone B uses a real motor whose current spin speed carries over from the instant before, giving a real starting number. Its stiff carbon arm locks both linked ends together cleanly, so Drone B lifts right off.',
    rung2StopMapping:
      'Where the picture stops: the sparks mark a broken causal simulation model, not an actual electrical fire.',
    rung3Question:
      "A simulation freezes because one block's output feeds instantaneously back into its own input with zero delay. What's the real fix?",
    options: [
      {
        id: 'A',
        label: 'Break the instant loop by adding real dynamics or solving the coupled constraint simultaneously.',
        correct: true,
        diagnosticFeedback:
          'Exactly — actuator dynamics give a causal start, and coupled DAE solvers handle rigid links.',
      },
      {
        id: 'B',
        label: 'Increase the simulation step size Δt until it runs.',
        correct: false,
        diagnosticFeedback:
          'Changing the clock tick doesn’t resolve two variables waiting on each other at the same instant.',
      },
      {
        id: 'C',
        label: "Delete the sensor block so there's no loop.",
        correct: false,
        diagnosticFeedback: 'Deleting the sensor removes real physics instead of fixing the causality bug.',
      },
    ],
    rung4RetiredFormalism:
      "Pane A shows an algebraic loop: a block's output depends instantaneously on its own input with no intervening dynamics. Pane B shows a differential-algebraic equation (DAE), where a constraint links variables and reduces the number of independent states the solver must integrate.",
    rung4TransferBridge:
      'In the Garage, watch out for the Zero-Lag ESC trap (instant algebraic-loop DNF!) — and notice how Paired-ch. DAE chassis drops your state count by 1.',
    citation: 'Åström & Murray, Ch. 3.1 p. 79 & Ch. 3.3 p. 97',
    quote:
      'An algebraic loop occurs when the output of a block depends instantaneously on its own input, with no intervening dynamics.',
  },
  {
    id: 7,
    gmScript: {
      bookBeats: [
        {
          label: '1a · Book Idea — Two Phone Videos, Two Dials (Ch. 3.3 Ex. 3.9–3.10)',
          speakerNote:
            'Picture filming two very different drones getting bumped on your phone — a light five-inch racer and a heavy seven-inch cinema rig. At normal zoom and normal speed they look totally different: the heavy rig swings wider and bounces slower. Now turn just two dials on the heavy clip. Pinch-zoom height so both bumps start the same size on screen (ξ = x/L). Speed up playback so both bounce on the same beat (τ = ω₀t). Dividing out each drone’s size and beat cancels mass and stiffness, so both curves match pixel for pixel: normalization.',
          sayBullets: [
            'Play a 5" racer and a 7" rig side by side at 1×.',
            'Zoom height (ξ = x/L) and speed playback (τ = ω₀t).',
            'Overlay them: both curves match pixel for pixel.',
          ],
          visualKey: 'rulers',
          askRoom: 'Does speeding up the video change the real quad?',
        },
        {
          label: '1b · Book Idea — Peeling Off Units Into One Energy Bowl (Joy of Abstraction)',
          speakerNote:
            'Speeding up a video never makes the heavy drone finish a real race in fewer real seconds — that is where the phone trick stops. What it *does* reveal is Eugenia Cheng’s Joy of Abstraction: peel away human labels like kilograms, meters, and seconds until only the pure shape of motion stays. Because both drones share that same equation, one bowl proves both safe. Draw an energy bowl that sits at zero when calm, rises everywhere else, and never climbs uphill (V̇ ≤ 0). A bigger wobble needs higher energy, so the marble stays trapped — a Lyapunov proof.',
          sayBullets: [
            'Video speed doesn’t make the real rig fly faster.',
            'Peel off kg, m, and s to keep only the shape.',
            'One Lyapunov bowl (V̇ ≤ 0) proves both quads stable.',
          ],
          visualKey: 'bowl',
          askRoom: 'Why prove stability once instead of per quad?',
        },
      ],
      visBeats: [
        {
          label: '2a · Visualise It — Two Quads, Two Separate Bowls (Raw Units)',
          pointAt:
            'Pane A shows the light racer & heavy camera quad bobbing at different rhythms; Pane B shows their two separate glowing bowls in raw units before scaling.',
          speakerNote:
            'Watch both drones inside Pane A — a light five-inch racer and a heavy seven-inch cinema rig bobbing on different beats after a bump. Inside Pane B, each glowing marble rolls inside its own raw energy bowl. Measured in human kilograms, meters, and seconds, the heavy drone’s extra weight and slower swing draw a totally separate bowl shape. Next, watch what happens when we swap those human rulers for each drone’s own zoom and beat dials.',
          sayBullets: [
            'In Pane A, a light racer and a heavy cinema quad bounce at completely different speeds.',
            'In Pane B, raw units keep their two glowing energy bowls separate.',
            'Tap Next: Normalize Bowls to apply ξ = x/L and τ = ω₀t live.',
          ],
          caveat:
            'Where the picture stops: both quads are still physically different weights — we haven’t changed a single screw yet.',
        },
        {
          label: '2b · Visualise It — Normalized Axes: Two Bowls Merge Into One',
          pointAt:
            'Watch Pane B as the two separate bowls slide cleanly right on top of each other into one single shared Lyapunov bowl!',
          speakerNote:
            'There it goes. Inside Pane B, dividing height by each drone’s swing size (ξ = x/L) and time by its bounce beat (τ = ω₀t) cancels raw weight and speed out of the math. Both bowls slide cleanly on top of each other into one shared shape. Nothing changed on the real drones in Pane A — the heavy rig still takes more real seconds to settle. Yet because energy can never climb uphill inside this single Lyapunov bowl (V̇ ≤ 0), one proof keeps both drones safe.',
          sayBullets: [
            'Zooming height (ξ = x/L) and matching beat (τ = ω₀t) merges both bowls into one.',
            'Both glowing marbles now trace the exact same abstract stability shape.',
            'One Lyapunov proof (V̇ ≤ 0) now covers every quad sharing that normalized form.',
          ],
          caveat:
            'Where the picture stops: sharing one abstract shape doesn’t mean the heavy quad finishes the race in the same number of real clock seconds!',
        },
      ],
      beat3Poll: {
        hostCue: 'Ask what it actually means when two different quads collapse onto the same normalized curve.',
        watchFor: 'Scaling units never changes the physical hardware — it reveals shared structure underneath.',
      },
      beat4Name: {
        speakerNote:
          'Matching each drone’s height zoom (ξ = x/L) and bounce beat (τ = ω₀t) cancels kilograms, meters, and seconds so both machines share one simple equation. Speeding up a video never makes the heavy drone finish in fewer real seconds — what it gives us is one shared safety proof. Because energy inside this bowl sits lowest at rest and can never climb uphill (V̇ ≤ 0), a bigger wobble is forbidden: the marble cannot escape, so neither drone can blow up. That shared Lyapunov bowl is Cheng’s Joy of Abstraction.',
        conceptName: 'Normalization & Lyapunov Stability',
        formula: '[τ = ω₀t,  ξ = x/L]   ⇒   [V̇(ξ) ≤ 0]',
        sayBullets: [
          'Normalization strips away units so wildly different quads reveal their shared dynamics.',
          'A Lyapunov bowl V(x) turns stability into geometry: if energy can’t climb, the quad stays bounded.',
          'Now let’s open the Garage — you’re ready to build, tune, test on the Lemon Dyno, and race!',
        ],
        garageBridge:
          "You’re ready for the Garage! Build your quad, poke it on the Lemon Dyno, race the 5-zone Skydeck, and toggle 'Normalize Scale' in the post-race Replay to watch any two players' bowls merge.",
      },
    },
    chapterTag: 'Ch. 3.3 (Ex. 3.9–3.10) & Joy of Abstraction',
    bookTieIn:
      "Ch. 3.3 Ex. 3.9–3.10 (Normalization & scaling) + Eugenia Cheng's The Joy of Abstraction (shared structural shape)",
    title: 'Normalization, Scaling & One Shared Stability Shape',
    dayZeroHook:
      'You have a light racing quad and a heavy camera quad. Their masses differ, their motor strengths differ, and their speeds differ, yet when you plot their recovery from a bump, the curves look like the same bowl seen at different zoom levels. Why do different quads share one stability shape, and how does scaling reveal it?',
    fastTrackHook:
      'Scale time and state and different quads collapse onto one stability bowl; abstraction reveals the shared structure.',
    sceneLeftLabel: 'Two quads: different mass and thrust, separate-looking recovery curves',
    sceneRightLabel: 'Scaled view: both recovery curves collapse onto one energy bowl',
    altViewLabel: 'Overlay: unscaled curves vs. normalized curves sharing one bowl',
    rung2Prose:
      'Watch both drones inside Pane A — totally different weights, totally different bounce speeds. Inside Pane B, each glowing marble rolls inside its own energy bowl. Swap human units for each drone’s natural zoom and beat dials, and both separate bowls slide right on top of each other — showing both drones obey the exact same safety shape.',
    rung2StopMapping:
      'Where the picture stops: sharing one abstract shape doesn’t mean the heavy quad finishes the race in the same number of real clock seconds!',
    rung3Question:
      'A light racer and a heavy camera quad have different raw recovery curves, but collapse onto the exact same shape after scaling time and position. What does that reveal?',
    options: [
      {
        id: 'A',
        label: 'Both quads share the same underlying stability structure once units are normalized.',
        correct: true,
        diagnosticFeedback:
          'Spot on — removing units exposes the shared dynamics so one stability proof covers both.',
      },
      {
        id: 'B',
        label: 'The heavy quad is unstable because its unscaled curve looks wider.',
        correct: false,
        diagnosticFeedback: 'A wider raw curve just reflects different mass and thrust units, not instability.',
      },
      {
        id: 'C',
        label: 'Scaling turns the two drones into identical physical hardware.',
        correct: false,
        diagnosticFeedback:
          'Scaling changes your rulers, not the hardware — it reveals shared mathematical structure.',
      },
    ],
    rung4RetiredFormalism:
      "This is normalization and state-space stability analysis: choosing scaled time and state variables reduces parameters and reveals a Lyapunov energy bowl V(x) whose level sets show stability. Different masses collapse onto the same normalized dynamics, as in Åström & Murray Ex. 3.9–3.10 and Cheng's abstraction lens.",
    rung4TransferBridge:
      "You’re ready for the Garage! Build your quad, poke it on the Lemon Dyno, race the 5-zone Skydeck, and toggle 'Normalize Scale' in the post-race Replay to watch any two players' bowls merge.",
    citation: 'Åström & Murray, Ch. 3.3 Ex. 3.9–3.10; Cheng, The Joy of Abstraction',
    quote:
      'By choosing appropriate scales for time and state variables, we can reduce the number of parameters and reveal the essential structure of the dynamics.',
  },
];

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export function gradeLessonAnswer(
  lessonIndex: number,
  optionId: string,
): { valid: boolean; correct: boolean; feedback: string; wordCount: number } {
  const lesson = Number.isInteger(lessonIndex) ? LESSONS[lessonIndex] : undefined;

  if (!lesson) {
    const feedback = 'No lesson exists at that index.';
    return {
      valid: false,
      correct: false,
      feedback,
      wordCount: countWords(feedback),
    };
  }

  const normalized = optionId.trim().toUpperCase();
  const option = lesson.options.find((candidate) => candidate.id === normalized);

  if (!option) {
    const feedback = 'Choose option A, B, or C.';
    return {
      valid: false,
      correct: false,
      feedback,
      wordCount: countWords(feedback),
    };
  }

  return {
    valid: true,
    correct: option.correct,
    feedback: option.diagnosticFeedback,
    wordCount: countWords(option.diagnosticFeedback),
  };
}

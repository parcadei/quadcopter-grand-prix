# Quadcopter Grand Prix

Can your quad hold its line in a crosswind without overshooting the next gate?
This interactive 3D WebGL2 reading group turns Chapters 1–3 of Åström & Murray’s
*Feedback Systems* and Eugenia Cheng’s *The Joy of Abstraction* into a race.
Predict what a controller will do, build one, then use the replay to explain what happened.

## Quick start · solo walkthrough

Use Node.js 22 with npm and a WebGL2-capable browser. From the cloned project folder:

```sh
npm install && npm run dev
```

No account, database, or environment variables needed. Keep the terminal running.

1. Open [Game Master](http://localhost:3000/gm?demo=1). The lobby starts with four AI quads. Keep this tab open: **the Game Master advances the session**.
2. Open [Player](http://localhost:3000/play) in another tab. Enter the lobby’s four-character code and a callsign. **Practice with 4 AI quads** starts a separate garage session instead of joining the walkthrough.
3. In Game Master, select **Lessons**. Step through the demonstrations, answer each quiz in Player, then reveal the answer as host. Each correct answer earns one extra build point.
4. Switch to **Garage**. In Player, pick parts, test on the dyno and arm your quad. Start the race as host, compare flights in **Replay**, then open **Book Capstone** from **Podium**.

For a group without bots, choose **Host a room** on the [home page](http://localhost:3000/).
Players choose **Join a room**. On phones, use a reachable server address, not localhost.

## Live group · Vercel + free Upstash Redis

1. Import the repository into Vercel as a Next.js project. Keep the default build settings.
2. Connect a free Redis database to the project using the [Upstash integration](https://upstash.com/docs/redis/howto/vercelintegration). Check that Production has both
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (read/write), or the equivalent
   `KV_REST_API_URL` and `KV_REST_API_TOKEN`. See [.env.example](.env.example). Keep tokens server-side.
3. Redeploy, open **/gm** on the deployed site and project the QR code. Have players scan it or open **/play** and enter the code. Confirm a phone appears in the lobby before starting.

For a group of 20+ phones, every server instance needs the same database. Each room uses a Redis hash with separate fields for host state and individual players. Each field write is atomic, so different players can update without replacing the whole roster. Use one host and distinct callsigns; the room code is for coordination, not authentication. Check your plan’s request limits before a long session.

## Reading route · eight-lesson DAG

The arrows show how ideas build on each other, not locked prerequisites.
Follow 1–8 in order for a first session.

| Stage | Builds on | Question to try |
| --- | --- | --- |
| 1 · Negative feedback | Start | Why does proportional control leave a gap, and what does integral memory fix? |
| 2 · Servo design | 1 | Can tracking and gust rejection use different knobs? |
| 3 · Feedforward | 2 | What if the quad sees the gust coming? |
| 4 · Positive feedback | 1 | How can hysteresis stop a switch from chattering? |
| 5 · Models and uncertainty | 3, 4 | What does a black-box test miss? |
| 6 · State and time | 5 | How does an Euler step approximate continuous motion? |
| 7 · Loops and constraints | 6 | Is the apparent loop a physical constraint? |
| 8 · Scaling and stability | 6, 7 | Can two different quads share one stability argument? |
| Skydeck race | Garage build | Test five zones: headwind climb → slalom gates → crosswind fan → propwash → banked hairpin. |
| Replay and capstone | Race + 8 | Compare normalized flights. What structure survives a change of scale, and where does the model break down? |

## Scripts and verification

Run these from the project root:

```sh
npx tsc --noEmit
npm test
npx vite-node tests/skydeck.check.ts
npm run build
```

The Skydeck check exits silently on success. To serve the production build, run `npm start`.

Optional TLA+ room-state diagnostic:

```sh
npx tla tests/RoomState.tla -config tests/RoomState.cfg -noTE
```

The current model reports a counterexample to `InvSponsorBudgetMonotonic`.
It allows a revised answer to reduce the modeled budget. The application instead
keeps the higher budget. This is a model diagnostic, not a passing release check.

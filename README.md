# Bravo Airways v2

A multiplayer airline management sim. Run a US or Canadian airline from January 1981 to December 2031,
one month per turn, against your friends — schedule every aircraft tail by tail, build banks at your hubs,
fight for gates, slots and international rights, and survive deregulation, fuel shocks and each other.

- 601 airports in shared metro markets (375 US, 96 Canada, 130 international), 97 Essential Air Service / remote communities
- 85 mainline aircraft types with real performance, plus hassle-free regional flying
- Tail-level timetables with tools: auto-assign round trips, align a hub to bank times, auto-draft a network
- Seat maps by cabin (First / Business / Premium Economy / Economy) on real floor area
- Numeric policies instead of tiers: turn minutes, fare rules, product, loyalty spend, lounges, labor offers
- A non-player "Rest of Industry" in every market that retreats as the player airlines grow
- New / used / lease aircraft markets, sealed-bid docket for slots, rights and EAS contracts, player trades
- Deputies that run your airline while you are away (pricing, load factors, growth, fleet renewal, solvency); co-managed airlines; decade standings with awards
- Airports that change through the decades: Stapleton gives way to Denver International (late), Mirabel holds Montreal's overseas flights until 1997, O'Hare and Atlanta add runways, and busy hubs where airlines bank into the same hour run into runway delays
- A globe map, IATA/ICAO codes at a toggle, tooltips and a searchable handbook on every screen, tail-fin badges and aircraft silhouettes
- Tools for bulk work: draft a network with a preview and undo, reserve spares per type, replace a type across timetables, compare aircraft in groups
- "Book a flight": a traveller's flight search across every airline in the game (fares by cabin and brand, advance-purchase pricing, fare calendar, round trips), to see what your rivals really sell
- "Flight tracker": a live radar map of every airline's aircraft in the air on a typical day, with flight details, each aircraft's day, and airport departure and arrival boards. Flights to and from US airports fly real FAA airways, departure procedures, arrival routes and preferred routes (server/data/airways.json.gz; rebuild from a newer FAA edition with `node tools/build_airways.mjs`, instructions at the top of that file), and North Atlantic flights one fixed set of tracks

See `docs/DESIGN.md` for the full design and `docs/reviews/` for the outside design reviews.

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000, register, create a game and found an airline.
New games default to **test mode**: an **End month** button advances time. Switch a game to the
2-hour clock in its settings (Game → Host tools) when you are ready to play for real.

Game data is saved under `./data` (or `DATA_DIR`).

## Deploy on Railway

1. Push this folder to a GitHub repository and create a Railway project from it. Railway detects Node and runs `npm start`.
2. Give it somewhere to keep saves — either:
   - add the **PostgreSQL** plugin (the app uses `DATABASE_URL` automatically), or
   - attach a **Volume** to the service (the app uses `RAILWAY_VOLUME_MOUNT_PATH`; or set `DATA_DIR` to the mount path).
3. Turn **off** "App Sleeping / Serverless" for the service: the 2-hour clock needs the process to stay awake.
   (If the service does restart, the clock is stored with the game: one overdue month runs and the countdown restarts.)
4. Set `ADMIN_USERS` to your account name (comma-separate several), then register that name on the site.
5. Generate a public domain for the service and share the URL. Each game has a join code.

Environment variables: `PORT` (set by Railway), `DATABASE_URL` or `DATA_DIR` (optional), `ADMIN_USERS` (recommended).

### Site administration

An administrator sees an **Admin** button in the lobby (`#/admin`): every account (when it joined, when it was last seen, its games and airlines) and every game (date, state, clock, host, airlines and their managers, who is connected).

- **Accounts:** reset a password (a new one is shown to you once and the account is signed out everywhere), sign out everywhere, disable or enable, make or remove an administrator, delete. A deleted or disabled player's airlines keep running; an airline with no managers left is run by its deputies, and games they hosted pass to you.
- **Games:** look in (join as a member without founding an airline), pause, resume, advance 1 or 12 months, change the host, hand an airline to its deputies, remove a manager from an airline, delete a game with its snapshots (type its name to confirm).
- Every action is recorded in the Activity list with who did it.

Who is an administrator: the names in `ADMIN_USERS`, plus anyone an administrator promotes. With `ADMIN_USERS` unset and nobody promoted, the oldest account is the administrator, which is convenient locally but means that on a fresh public server whoever registers first gets it.

## Tools

```bash
npm run sim                       # headless balance run: 4 scripted airlines, 5 years
node tools/balance.mjs --years=20 --n=10 --mode=echoes -v
npm test                          # engine test suite
node tools/smoke.mjs http://localhost:3000   # end-to-end API test against a running server
node tools/seed-demo.mjs http://localhost:3000 4   # local demo game with three airlines (prints throwaway sign-in details)
node tools/build_airports.mjs     # rebuild server/data/airports.json from tools/airports_src.mjs (needs the OpenFlights file)
```

`npm run sweep` checks each airline type from a dozen headquarters (run it before changing demand, costs or starting fleets).

## Layout

```
server/index.js        web server, accounts, lobby, clock, persistence glue
server/store.js        Postgres or file storage
server/sim/            the simulation engine (pure, deterministic, runs headless)
server/data/           airports, aircraft, historical series
client/                the web client (ES modules, no build step)
tools/                 balance harness, smoke test, data build
docs/                  design, API, outside reviews
```

Airport coordinates come from OpenFlights (Open Database License).

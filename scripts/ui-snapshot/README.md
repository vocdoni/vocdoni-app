# Offline UI snapshot

A no-regression check for visual work (theme tokens, recipes, refactors that should change nothing
on screen). It renders the app's main screens against a local fake of the SaaS API, saves a
screenshot and the computed styles of every visible element, and compares two runs.

Nothing leaves the machine: the mock listens on `127.0.0.1` only, its data is invented, and the
browser blocks every request to a host other than localhost.

## Commands

```bash
# 1. Baseline, e.g. on main
pnpm ui:snapshot -- --label before

# 2. Your change, same machine
pnpm ui:snapshot -- --label after

# 3. Compare. Exit code 0 = no difference, 1 = something changed.
pnpm ui:diff -- before after
```

`pnpm ui:snapshot` options:

| option                  | default       | what it does                                                                                                                           |
| ----------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `--label <name>`        | required      | output folder: `.ui-snapshot/<name>/` (git-ignored; replaced on each run)                                                              |
| `--routes a,b`          | all           | only these route slugs (see `routes.mjs`); their states come along                                                                     |
| `--viewports 1440,390`  | `1440,390`    | widths; height is 900 (844 below 768)                                                                                                  |
| `--modes light,dark`    | `light,dark`  | colour modes                                                                                                                           |
| `--primary-color <hex>` | unset         | starts the app with `PRIMARY_COLOR`, to see a brand colour change                                                                      |
| `--url <base>`          | spawn the app | use an app you started yourself on localhost (see below)                                                                               |
| `--no-warmup`           | warm-up on    | skip the warm-up pass (faster, but see "How determinism works")                                                                        |
| `--build`               | off           | serves a production build instead of the dev server (no warm-up; see below)                                                            |
| `--jobs <n>`            | `1`           | renders `n` captures at a time (1 to 8), each in its own browser context; above 1 needs `--build` or `--url`                           |
| `--theme stress`        | `stock`       | renders with the stress theme and lists leaks (see "Stress theme")                                                                     |
| `--a11y`                | off           | runs axe-core on every capture (see "Accessibility (axe)")                                                                             |
| `--checks-only`         | off           | needs `--a11y` or `--theme stress`; skips the style JSON and screenshots, keeps over-baseline PNGs (routes full page, states viewport) |
| `--lang ca`             | `en`          | opens `/<lang><path>`, for side-by-side checks against Catalan boards (stock theme, no `--a11y`)                                       |

`pnpm ui:diff -- <labelA> <labelB>` options: `--ignore width,height` drops properties from the
comparison; `--limit <n>` caps the elements printed per capture (default 50; totals always count
everything).

A full run covers 638 captures (76 routes and their states, at 2 widths and 2 modes). Measured on a
4-CPU-class run when there were 564, the axe leg took about 17 minutes one capture at a time (1040 s) and about
5 minutes with `--jobs 4` (321 s). `ui:diff` reported no capture different between the two, so the parallel run
is as deterministic as the serial one. `--jobs` above 4 is not measured.

`--jobs` and `--checks-only` do not change the exit codes. CI runs both legs with `--jobs 4 --checks-only`, so
their artifacts hold `summary.json`, the reports and the PNGs of the captures over their baseline only. Compare
runs with `ui:diff` on full output: a `--checks-only` run has no style JSON to compare.

### What the snapshot does

1. Starts the mock (`mock-saas.mjs`) on `127.0.0.1:3999`.
2. Starts the dev server (`pnpm exec vike dev`, the same server as `pnpm dev`) on `127.0.0.1:3000` only, with `SAAS_URL` pointing at the mock, every
   third-party integration (Plausible, PostHog, Crisp, Stripe, Cal.com) switched off, and
   `PRIMARY_COLOR` when given. The values go in the process env, which wins over any `.env` file.
   If port 3000 is taken it stops with a message instead of letting vite move to another port;
   set `UI_SNAPSHOT_PORT=3005` (or any free port) to use another one.
   When `node_modules` is a symlink into another checkout (a shared worktree install), vite would
   refuse to serve the font files from there; the script then runs `pnpm exec vike dev`, the same
   server, with that path allowed through `VITE_CONFIG`.
   With `--build`, it runs `pnpm exec vike build` once into `.ui-snapshot-build/<label>/` (the same
   env, and the stress alias through `VITE_CONFIG` with `--theme stress`), then serves that build with
   the app's own server (`server/index.mjs`, `NODE_ENV=production`) on `127.0.0.1:3000`. That server
   gets `SSR_CACHE=off`, so every page renders on every request. The build is removed when the run
   ends; `build.log` and `server.log` go to the output folder. Nothing compiles on demand, so
   there is no warm-up and no reload to report.
3. Opens the app once and refuses to go on unless the app really talks to the mock.
4. Opens each route with Playwright (Chromium) and saves, per route × width × mode:
   - `<route>-<width>-<mode>.png`: full-page screenshot.
   - `<route>-<width>-<mode>.json`: computed styles of every visible element.
   - States (dialogs, menus, validation errors) are saved as `<route>--<state>-<width>-<mode>.*`,
     viewport-only.
5. Writes `summary.json` (commit, browser version, per capture the final URL, console errors,
   failed requests and blocked hosts; requests the mock had no handler for), `mock-requests.log`
   and `dev-server.log`, then stops the browser, the dev server and the mock, also on errors and
   Ctrl-C.

Logged-in pages get a fake session in localStorage (the key comes from
`src/providers/ApiClientProvider.tsx`); no form is ever submitted.

### The style JSON

Each visible element is keyed by a path from `body`: tag names, `:n` (nth-of-type) when the parent
has several children with that tag, and `[scope.part]` from Chakra's `data-scope`/`data-part`, e.g.
`body>div>div:2>button[dialog.trigger]`. An `svg` is recorded as a whole, not its shapes.

Saved properties: `color`, `background-color`, `background-image`, `border-color`, `border-width`,
`border-style`, `border-radius`, `box-shadow`, `outline`, `font-family`, `font-size`,
`font-weight`, `line-height`, `letter-spacing`, `text-transform`, `padding`, `margin`, `gap`,
`opacity`, `z-index`, `fill`, `stroke`, plus the rounded width and height. Shorthands cover the
four sides. Rows point into a table of distinct style tuples to keep the files small.

## How determinism works

Two runs on the same commit and machine must give `0` differences. What makes that hold:

- **Fixed clock**: the browser runs with `page.clock.setFixedTime` at 2026-06-15 10:00 UTC, inside
  the ongoing mock vote; timezone `Europe/Madrid` (also for the dev server), locale `en-US`.
- **Fixed data**: the mock uses fixed dates, never "now".
- **Seeded `Math.random`**: the auth pages' testimonial picks the same one every run.
- **No motion**: `reducedMotion: 'reduce'`, injected CSS that turns off transitions, animations,
  smooth scrolling and the caret, and Playwright's own `animations: 'disabled'` on screenshots.
- **No network**: requests to any non-localhost host are blocked and listed in `summary.json`.
  External images get a transparent pixel, iframes a blank page, scripts an empty file (so
  embeds like the YouTube player stay idle instead of throwing), everything else is aborted.
- **Settled pages**: network idle, no visible spinner or skeleton, `document.fonts.ready`, and the
  DOM size, page height and text length unchanged on three polls in a row.
- **Build mode**: `--build` serves a production build, so no dependency is optimized on demand and nothing
  reloads. It logs fewer console errors than the dev server (React's development warnings are gone); the
  captures themselves are the same kind of render.
- **Warm-up**: vite optimizes dependencies the first time a route needs them and reloads the page
  when it does. A warm-up pass visits each route once (its states are skipped: a dialog rarely loads
  a module its route did not), and repeats while vite keeps reloading. Reloads during the capture
  are listed in `summary.json` (`devServerReloadsDuringCapture`), so a module a state needs still
  shows up there.

Compare runs from the same machine and browser: `ui:diff` warns when the browser versions differ.
The browser is Playwright's bundled Chromium, or Chrome when that is not installed; force one with
`UI_SNAPSHOT_CHANNEL=chrome` (or `chromium`, `msedge`).

## Stress theme

```bash
pnpm ui:snapshot -- --label stress --theme stress
```

`src/theme/test-themes/stress.ts` keeps the app's tokens and recipes and moves every value they resolve
to: each semantic colour (surface layers, states, statuses, charts, palette slots) gets its own saturated
colour, shadows are coloured, fonts are named `Stress …`, and radii, font sizes and spacing are one pixel
off the stock scale. The dev server swaps it in for `~theme/system` with a vite
alias, so the app code is untouched. Whatever still shows a stock value on screen bypasses the theme.

After each capture the script lists, per visible element: text not in a `Stress` font, a stock font size,
radius, padding or gap, a grey colour, background, border or shadow, and a palette step (`gray.500`)
read directly. `stress-report.json` holds the counts with examples. The run fails on any count above
`stress-baseline.json`, the leaks known on the branch it was written on; after a fix, lower it with
`--update-stress-baseline` (a `--routes` run updates only its captures). Elements that keep stock values on
purpose are listed with a reason in `STRESS_EXCEPTIONS` (`stress.mjs`). CI runs it on pull requests that
touch `src/`, `server/`, the snapshot scripts, dependencies, `vite.config.ts`, `public/` or the workflow (the
`Stress theme` leg of the `ui-snapshot` job in `.github/workflows/test.yml`) and keeps `summary.json`,
`stress-report.json` and the PNGs of the captures over the baseline as the `stress` artifact. The job runs
both legs with `--build --jobs 4 --checks-only`.

With your own dev server, start it with the alias and pass `--url`; the run stops if the stress theme is
not the one rendering:

```bash
SAAS_URL=http://127.0.0.1:3999 \
  VITE_CONFIG="{\"resolve\":{\"alias\":{\"~theme/system\":\"$PWD/src/theme/test-themes/stress.ts\"}}}" pnpm dev
```

## Accessibility (axe)

```bash
pnpm ui:snapshot -- --label a11y --a11y
```

After each capture (stock theme and palette only: `--a11y` with `--theme stress` or `--primary-color` stops) the script
runs axe-core on the page and lists the violations of the WCAG 2.2 A and AA rules, by rule with a node count and a few
examples. Only violations are listed, not "needs review" items or best-practice rules. `a11y-report.json` holds the
result per capture. axe is read from `node_modules`, so nothing is fetched. Colour contrast is only checked reliably in
a real browser, which is why this runs inside the snapshot.

The run fails on any count above `a11y-baseline.json`. To write or refresh it from CI, download the `a11y` artifact of a
PR run and run `node scripts/ui-snapshot/a11y.mjs --baseline-from <artifact>/a11y-report.json`. Prefer that over the
local update: fonts and layout change the colour-contrast results, and `--update-a11y-baseline` writes this machine's
counts. It locks in any increase too, so after a local run check the logged increases (`file  rule: old -> new`) before
committing. A `--routes`, `--viewports` or `--modes` run updates only its captures. A full run also drops the entries of
files it does not expect (the current routes at the default viewports and modes), and skips that when a capture failed.
`--baseline-from` prunes the same way. A deliberate case goes with a reason in
`A11Y_EXCEPTIONS` (`a11y.mjs`); violations still waiting for a fix belong in the baseline.
CI runs it as the `Accessibility (axe)` leg of the same job, with `--build --jobs 4 --checks-only`, and fails like
the stress leg. The `a11y` artifact holds `summary.json`, `a11y-report.json` and the screenshots of the captures
over the baseline; the rule table lands in the job summary. If axe itself fails on a page, the capture is kept and
the report lists an `axe-error` entry for it.

## Use your own dev server

```bash
SAAS_URL=http://127.0.0.1:3999 pnpm dev            # another terminal; the mock starts with the snapshot
pnpm ui:snapshot -- --label mine --url http://localhost:3000
```

Only localhost URLs are accepted, and the run stops if the app is not configured with the mock as
its `SAAS_URL`. Third-party keys from your `.env` stay active in this mode (they are blocked at the
network level anyway), so a self-started server can render slightly differently from a spawned one:
compare like with like.

## Add a route

Add an entry to `ROUTES` in `routes.mjs`:

```js
{ slug: 'settings-billing', path: '/admin/settings/billing' },               // logged in
{ slug: 'some-public-page', path: '/some/page', auth: false },              // logged out
{
  slug: 'memberbase-members',
  path: '/admin/memberbase/members',
  states: [
    // click the menu, then its item, then capture
    {
      slug: 'add-member',
      open: [[['button', /^Add members$/]], [['menuitem', /^Add one member by hand/], ['button', /^Add one member by hand/]]],
    },
  ],
},
```

`path` has no language prefix (the snapshot opens `/en<path>`, or `/<lang><path>` with `--lang`). Two more
fields set up a route's data: `storage` (localStorage entries written before the app loads, such as a vote's
pause memory) and `mock` (a mock path answered with this JSON instead, such as an empty `/processes` for the
empty votes list). Each state step clicks the first
visible match among its candidates (`[role, name]` or `['css', selector]`); use `viewports: [1440]`
when the trigger only exists on desktop. A step waits up to 8 s for a candidate to appear, as a
dialog's next step does after a request. Other steps do not click: `['file', selector, name, type]` gives a file
input, which can be hidden, a file made on the spot (a picture for an image type, a line of text for any other) and
scrolls to it, and the rest are under [Voter flow](#voter-flow). If the screen needs data the mock lacks, add a handler in
`mock-saas.mjs` (`summary.json` lists every request the mock could not answer under
`mockUnmatched`). Take a new baseline after adding routes: `ui:diff` counts a capture that exists on
one side only as a difference.

## The images of a vote's options

`create-images` opens a draft of its own (`P_DRAFT_IMAGES`, reached by id only) whose options have an image, a small
one, with its warning, and none. `failed` picks a picture for the last one while the mock answers `/storage` without
URLs, and `file-not-taken` offers a PDF to the first, which keeps its image. The mock's storage keeps nothing: it
answers one URL per file sent, all of the same picture.

## Board states

The `vote-*`, `processes-empty` routes and the `processes-all` states render every state of the Fil
vote boards (`v4/V4Vote*`, `v4m/M4Vote*`) with the boards' data: Catalan titles, a census of 312 and the boards'
tallies (`mock-saas.mjs`, "board votes"). All at once: ready, live, paused, ended, canceled; question by question:
before the start, one open, two open, paused as a whole, all closed, ended with a never-opened question, canceled
and the 16-question demo; the Papereta tab of a live, an ended and a question-by-question vote; the end, cancel, close-question and delete-draft confirmations and the vote and row menus. Only the
ready, paused and canceled ones join the votes list; the rest are reached by id. Run them in Catalan to compare
with the boards:

```bash
UI_SNAPSHOT_PORT=3009 pnpm ui:snapshot -- --label boards --viewports 1440,768,390 --modes light --lang ca \
  --routes processes-all,processes-empty,vote-aao-live,vote-qbq-live
```

The mock answers question status changes as the API does: a batch that targets a question already over gets a 400
and changes nothing, and ending a question stamps its end time and final tally. Two switches show the failure paths
by hand: `MOCK_STATUS_BUSY=1` answers every status change with 503 (another change holds the lock) and
`MOCK_SLOW_JOB_MS=150000` keeps a status job pending that long (the "still working" message after two minutes).
The list endpoint pages by `page` and `limit` and, as the API, carries no per-question results.

## Voter flow

The `voter-*` routes render every screen of the voter page (spec AC3) with the boards' questions (`mock-saas.mjs`,
"voter flow votes"). A state walks the flow from identify with four more step kinds: `['fill', selector, value]`
types into a field, `['wait', selector]` waits for a visible match and clicks nothing, `['mock', pathname, body]` answers a mock path with that JSON from then on (in this page only) and
`['refocus']` fires the page's focus event, so react-query refetches what is stale. The auth-only censuses accept the
member number `A-1001`; any other number is a failed match. The main vote (`voter-live`) has a fictional description
and the secret one (`voter-secret`) an inline header image, so identify shows both. Each route's own capture is its
first screen: on a live vote, identify with the agenda. Identifying lands on the walk's first question left to vote;
"Vote" casts that question alone, and "Abstain on this question" and "Next" move on without casting.

| route            | states                                                                                                                                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `voter-live`     | `question-single`, `question-multiple`, `question-ranked`: the three questions, the first answered; `voted-first`: question 1 cast, on question 2; `read-only-voted`: back on question 1; `summary-some-voted`: one voted, two abstained; `summary-voted`: all three cast; `paused-mid-ballot` |
| `voter-sending`  | `sending`: question 1 cast, the relay never settles                                                                                                                                                                                                                                            |
| `voter-locked`   | `locked`: question 1 cast, a relay that refuses the vote                                                                                                                                                                                                                                       |
| `voter-secret`   | `question`; `cast-failed`: no published keys, so the SDK refuses the cast                                                                                                                                                                                                                      |
| `voter-weighted` | `question-weighted`: question 1 answered, with the weight                                                                                                                                                                                                                                      |

Run them at the boards' three widths, in Catalan to compare:

```bash
UI_SNAPSHOT_PORT=3009 pnpm ui:snapshot -- --label voter --viewports 1440,768,390 --modes light --lang ca \
  --routes voter-live,voter-sending,voter-secret,voter-2fa,voter-weighted,voter-voted,voter-not-in,voter-checking,voter-upcoming,voter-closed,voter-paused,voter-canceled,voter-results,voter-results-final,voter-results-counting,voter-results-secret
```

`voter-checking` leaves the membership check unanswered on purpose: its capture waits out the settle timeouts (about
30 s per width) and logs "network never idle". `paused-mid-ballot` pauses the vote in the browser's copy of the
process read (`['mock', …]`) and refocuses the page.

Question by question (boards V4VoterWideLive / M4VoterLive and the QbQ cases of V4VoterWideMore): every vote below uses
the boards' questions on the voter census (member `A-1001`), so each route is identify, then the walk from the question
the voter lands on (the summary when none is left to vote).

| route                      | vote                   | states                                                                                                                                                                                                  | board frame       |
| -------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `voter-qbq-ready`          | `V_QBQ_READY`          | `not-started`: nothing opened yet                                                                                                                                                                       | not started       |
| `voter-qbq-live`           | `V_QBQ_LIVE`           | `identify-mismatch`, `question` (question 3), `question-chosen`, `read-only-closed` (question 2), `not-opened` (question 4), `summary-some-voted`, `voted` (the summary), `missed`, `paused-mid-ballot` | 1 to 3c, M2       |
| `voter-qbq-between`        | `V_QBQ_BETWEEN`        | `none-open`: three closed, none open                                                                                                                                                                    | between questions |
| `voter-qbq-many`           | `V_QBQ_MANY`           | `question` (1440), `unfolded` (1440): twenty questions, the agenda folded then shown; `summary`: the walk to its end                                                                                    | 1b                |
| `voter-qbq-weighted`       | `V_QBQ_WEIGHTED`       | `question-weighted`: a weighted census                                                                                                                                                                  | weighted          |
| `voter-qbq-paused`         | `V_QBQ_HELD`           | `paused`: paused as a whole on a question the member voted                                                                                                                                              | M1                |
| `voter-qbq-ended`          | `V_QBQ_ENDED`          | `already-voted`: through "Comprova el teu vot"                                                                                                                                                          | closed            |
| `voter-qbq-upcoming`       | `V_QBQ_UPCOMING`       | every question paused before the start date                                                                                                                                                             | not started       |
| `voter-qbq-anon-signed`    | `V_QBQ_ANON_SIGNED`    | `authorised`: anonymous census, signed from another device                                                                                                                                              | anonymous         |
| `voter-qbq-results`        | `V_QBQ_RESULTS`        | `summary`: every question voted or closed, with the results; `closed-voted`: question 3 closed with its public result, and the member voted it                                                          | 3e                |
| `voter-qbq-results-missed` | `V_QBQ_RESULTS_MISSED` | `missed-result`: the same, and the member did not vote question 3                                                                                                                                       | 3d                |
| `voter-qbq-together`       | `V_QBQ_TOGETHER`       | `set`: every question on one screen, questions 2 and 3 open and unanswered; `answered`: both answered, cast armed (`roomAll`, `together`)                                                               | together          |
| `voter-qbq-all`            | `V_QBQ_ALL`            | `all`: the same with one question voted: the voted one tagged, the closed and paused ones muted                                                                                                         | D6                |
| `voter-qbq-done`           | `V_QBQ_DONE`           | `summary-all-voted`: nothing left to vote, the summary with every question voted                                                                                                                        | D2                |
| `voter-qbq-done-together`  | `V_QBQ_DONE_TOGETHER`  | `voted`: nothing left to cast, the voted view of a together vote                                                                                                                                        | D2                |

```bash
UI_SNAPSHOT_PORT=3009 pnpm ui:snapshot -- --label qbq --viewports 1440,768,390 --modes light,dark --lang ca \
  --routes voter-qbq-ready,voter-qbq-live,voter-qbq-between,voter-qbq-many,voter-qbq-weighted,voter-qbq-paused,voter-qbq-ended,voter-qbq-upcoming,voter-qbq-anon-signed,voter-qbq-results,voter-qbq-results-missed,voter-qbq-together,voter-qbq-all,voter-qbq-done,voter-qbq-done-together
```

The captures that cast (`voted`, `voted-first`, `summary-voted`, `sending`, `voter-anon-cast`) cast one question at a
time: they need the SDK release with vocdoni-integrator-sdk#154 (the `only` option). `missed` and `paused-mid-ballot` serve the process read again (question 3 closed, or the whole vote
paused), refocus the page (hidden, then visible, so react-query sees a change) and wait for the screen they lead to
(`['wait', selector]`, a step that clicks nothing), so the question turns read-only in place with no reload. `question-chosen` and
`question-weighted` wait for the primary to arm (800 ms). A question-by-question vote that has not started has every
question paused, as the backend reports it: the page says "not started", not "open until".

The results routes use the boards' tallies (221 voters). `voter-results` opens the provisional results from identify,
`voter-results-final` the final ones from the closed screen. `voter-results-counting` is a public vote that has
ended with its tally not final yet: the last live bars under the "may still change" line (board 10b). `voter-results-secret` is an ended secret vote whose
tally is not published: `counting` identifies through "Comprova el teu vot" (the mock answers it as voted) and opens
the results; `hidden` then answers the process read as extended (open and secret again) and refocuses, which is the
only way the page reaches the hidden state without a link (plan Open question 1).

The anonymous-census routes (boards V4VoterWideMore 12 to 14b) use censuses with `anonymous: true`, which the mock
answers as the backend does: `/check` never says `hasVoted`, `/sign-info` lists consumed questions with no address or
nullifier, and `/blind-point`, `/blind-sign` and `/votes/verify` stand in for the blind CSP and the chain.

| route               | vote            | states                                                                                                                                          |
| ------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `voter-anon-cast`   | `V_ANON`        | `summary` (12): the three questions cast through the blind CSP, the summary with every code in full, its keep-the-codes warning, copy, download |
| `voter-anon-signed` | `V_ANON_SIGNED` | `authorised` (13): identified, signed from another device, no codes; `verify` (14): its link opened                                             |
| `voter-anon-ended`  | `V_ANON_ENDED`  | the closed screen; `verify` (14) from it; `verify-short-code` (14b): `a3f1…9c2e` typed and submitted, so the error shows                        |

```bash
pnpm ui:snapshot -- --label anon --lang ca --viewports 1440 --modes light \
  --routes voter-anon-cast,voter-anon-signed,voter-anon-ended
```

## Known limits

- **Mock data, no backend.** Screens show what the mock returns: one admin user, two organizations (the second, a cooperative with the branding add-on's logo and colour, only behind
  the vote-branded and vote-brand-off routes)
  on the professional plan, four votes (draft, ongoing, ended with results, question by question),
  the Fil boards' votes (below), ten members, two censuses, a team of three. Screens or states that need other data (empty states, errors, other
  plans, a vote in progress) are not covered. Writes answer `200 {}` and change nothing.
- **Public SSR pages log one hydration error.** `/processes/:id` is server-rendered by the dev
  server with the real clock while the browser runs on the fixed one, so relative dates ("in over 4
  years" vs "3 months ago") differ and React re-renders that tree on the client. What gets captured
  is the client render, which is deterministic.
- **Four more expected console errors**: the admin results page reads each ended question's end
  date from the public vochain gateway (`api-dev.vocdoni.net`), which is blocked, and the app
  logs `[ProcessCreate] Validation failed` on purpose in the `publish-errors` state. The three
  `create-draft--publish-*` states log one browser warning about `:first-child` in SSR (from the
  publish dialog's styles). `create-images--failed` logs the upload that failed.
- **Publish dialog states stop before publishing.** They open the review of the valid draft
  (summary, cost panel, wallet step). The mock's balance covers the price, so the card step never
  shows (Stripe is off), and the outcome step is not captured: reaching it means a publish, which
  the snapshot never sends.
- **Blocked third parties render as placeholders**: the tutorial video is an empty frame, the
  "Schedule a call" dialog says booking is unavailable, Stripe never loads.
- **Full-page captures of fixed elements**: a `100vh` sidebar ends at the viewport height, and
  sticky or fixed bars (mobile vote bar, chat button) appear where the viewport was.
- Desktop-only states: the user menu, the end-vote confirmation and the voter authentication
  dialog sit behind other menus at phone width and are captured at 1440 only.
- Computed styles do not see text content, pseudo-elements or anything inside an `svg`; the
  screenshots do. The diff prints how many screenshots are byte-identical, for information only:
  a few differ between identical runs by some anti-aliased pixels.

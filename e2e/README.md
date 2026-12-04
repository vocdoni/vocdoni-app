# End-to-end tests

Playwright specs that drive a real browser through the app's **email-driven
journeys**, against a disposable full stack (mongo + vocone with its Postgres
database + saas-backend + MailHog) started from `integration/docker-compose.ci.yml`.

They are **not** part of `pnpm test` — that stays a fast, unit-only run. These
need docker, a live chain and a few minutes.

## Why this exists

The generic voting lifecycle (org → members → census → publish → vote →
tallies) is already covered by
[integrator-sdk](https://github.com/vocdoni/integrator-sdk)'s integration suite.
What had no coverage anywhere is what _this app_ owns: the signup/auth UX and
the voter-facing 2FA journey. Both hinge on emails — OTP codes and verification
links — which were invisible in dev and unassertable in CI.

The MailHog inbox in the stack fixes that in both directions: the suite reads
codes out of it programmatically, and **you can browse it at
<http://localhost:8025>** while debugging a 2FA flow by hand.

## Running

The one-liner — boots the stack, builds the app, runs the suite, and
stops the containers again:

```bash
pnpm test:e2e:stack
```

It cleans up after itself, with two deliberate exceptions:

- **If the suite fails, the stack stays up**, and it tells you so. The inbox and
  the container logs are the evidence you need to diagnose the failure; tearing
  them down would destroy exactly that. Stop it with
  `scripts/integration-stack.sh down` when you are done.
- **It stops containers but keeps volumes**, so vocone's chain (`vocone_chain`)
  persists across local runs.
  `scripts/integration-stack.sh down` is the explicit full clean (`down -v`),
  and is what CI uses.

Set `INTEGRATION_KEEP_STACK=1` to always leave it running.

With the Stripe sandbox keys set (`INTEGRATION_STRIPE_SECRET_KEY` and
`INTEGRATION_STRIPE_PUBLIC_KEY`), the same command runs the whole suite in Stripe
mode, the checkout spec included. See [Pay-per-process checkout](#pay-per-process-checkout).

To iterate (keep one stack, run the suite repeatedly):

```bash
scripts/integration-stack.sh up          # prints SAAS_URL and MAILHOG_URL
SAAS_URL=http://localhost:8080 pnpm build
pnpm test:e2e                            # ...as often as you like
pnpm test:e2e -- --headed                # watch it happen
pnpm test:e2e:ui                         # Playwright's UI mode
```

Every spec runs twice, once per project in `playwright.config.ts`: `chromium`
and `mobile-chrome` (the `Pixel 7` preset — 412x839, `isMobile`, `hasTouch`, on
chromium). Both are part of the same `pnpm test:e2e`; add
`--project=mobile-chrome` to iterate on one.

Below `md` the create wizard's Settings panel is a drawer that starts closed
and, open, covers the Publish button — `flows.ts` opens and closes it around
that block, and no-ops at `md` and up.

Playwright starts the app itself (`pnpm serve:ssr` on `:3000`) via its
`webServer` config, so a build must exist first. `SAAS_URL` is read by the SSR
server at boot — the same build works against any backend, with no rebuild.

It deliberately **never reuses a server already listening on the port**, and
fails loudly instead. That is not pedantry: the SSR bundle is loaded into memory
at boot while client assets are served from disk under content-hashed names, so
a server left running across a `pnpm build` serves HTML referencing chunks that
no longer exist. The page still renders but never hydrates, and every click
silently does nothing — indistinguishable from an app bug. Always let Playwright
own the server; it boots in about a second.

If `8080`, `8025` or `3000` are taken (by this stack or by an unrelated dev
server), set `INTEGRATION_HOST_PORT`, `INTEGRATION_MAILHOG_PORT` or
`INTEGRATION_APP_PORT` before `up`.

## When everything suddenly fails

Check the stack is actually alive before debugging the suite —
`docker compose -f integration/docker-compose.ci.yml ps` and
`curl localhost:8080/ping`. A stopped backend surfaces as the _UI_ not
responding (a submit that never navigates), not as an obvious connection error,
because the failing request is made by the page.

If a vote is relayed but never lands (the voted view opens with no vote id,
the public count stays at 0, and `curl localhost:8080/jobs/<jobId>` reports
`census origin not compatible`), the cached `vocdoni-sequencer:main` image is older
than the feature under test. `docker compose -f integration/docker-compose.ci.yml pull`
and boot again: `up` reuses whatever `:main` docker already has, and only CI
pulls fresh every run. The same goes for `saas-backend:main`: an image from before
plans were retired fails signup with `no default plan available`.

## What it covers

| Spec                                 | Journey                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signup-otp.e2e.ts`                  | Register → read the verification code out of the emailed message (and check its link points back at this app) → verify → create an organization → land in `/admin`. Plus the negative case: a wrong code is rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `csp-2fa-voting.e2e.ts`              | The whole organizer→voter chain: signup → organization → CSV memberbase import → create a process with `memberNumber` credentials and an **email 2FA** census → publish on-chain → then, in a separate browser context, identify as a voter, receive the OTP, submit it and cast a ballot. Plus: a non-member gets no OTP mailed to them.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `weighted-question-matrix.e2e.ts`    | The manual QA "creating processes matrix", folded into one journey: a **weighted** census (memberbase weight column → voting power) and one process mixing single+extended, multi+plain and multi+extended questions — each question its own on-chain election, voted in one batch. Asserts the voter sees their weight and that public tallies count it (7, not 1) per selected choice.                                                                                                                                                                                                                                                                                                                                                            |
| `anonymous-voting.e2e.ts`            | The CSP + 2FA journey again, with **anonymous ballots** switched on in the wizard: the CSP blind-signs a ballot it never sees (a `blindPoint` → `blindSign` proof) instead of signing the voter's address. Asserts the one-time receipt notice after casting, and that a never-authenticated observer sees the ballot counted on-chain.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `member-password-voting.e2e.ts`      | A census authenticated by `memberNumber` + **member password**, no 2FA: the passwords come in through the CSV import, a wrong password gets the generic not-in-census error, the right one logs in and votes. Asserts no request from either browser carries a plaintext password (the app sends only the org-salted hash).                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `check-vote-after-end.e2e.ts`        | A plain CSP + email 2FA vote closing five minutes after publishing: a member votes and notes the receipt codes, then a storage-less context (another device) waits for the closed screen, clicks "Check your vote", identifies again and must see the same codes on the already-voted screen. A refusal from the backend names the step and the HTTP error. About ten minutes, so it sets its own timeout.                                                                                                                                                                                                                                                                                                                                          |
| `question-by-question-voting.e2e.ts` | A question-by-question vote (D: "I open them", only the open questions shown, one per screen, auth-only `memberNumber` census), organiser and voter in two contexts: the voter identifies first and sees the not-started room, then follows the organiser with no reload through every room frame (open question, cast with exactly one ballot in the `sign-batch` request, the closed question's result, skip, back and "Vote now", missed, cast again), the closed screen and the results; a second context checks the receipt (two codes) and an observer reads the per-question counts. It fails if the app runs with `QUESTION_BY_QUESTION=false`, which makes the layout dialog read-only. Each wait on the voter's poll is up to 90 seconds. |
| `voter-layouts-paused.e2e.ts`        | The paused layouts, each to the voted view with one code per question: D (one per screen, only the open questions: nothing to browse before one opens, each cast in turn), E (every question browsable read-only with "Next question" and "Previous question" in `roomRead`; a question that opens is reached from the action bar), F (one screen, only the open questions: two open questions in `roomAll`, the third added when it opens) and G (every question on one screen with the closed ones disabled, one cast per open set).                                                                                                                                                                                                              |
| `voter-journey-one-screen.e2e.ts`    | C: a two-question email 2FA census with every question on one screen, open at the start: welcome, both questions on one screen (`roomSet`), one cast and the voted view with two codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `voter-layouts-matrix.e2e.ts`        | The rest of the matrix: the dialog for all eight choices (the third question is asked only for C, C with every question shown and D to G, and every choice survives saving; B saves as A) and C with every question shown (`roomSet`, one cast, one code per question). A question closing in a vote that is not paused has no organiser control, so the A to D, B to E and C to F or G changes are not covered here.                                                                                                                                                                                                                                                                                                                               |
| `voter-journey-all-at-once.e2e.ts`   | A: the all-at-once voter journey on a two-question email 2FA census, one question per screen: welcome, both questions, review, "Change" on the first question, cast and the voted view (one code per question, paged); a reload and a second identification for the voted view and the provisional results; the paused screen for a second member and its move to welcome on resume; the end, the closed screen and the final results.                                                                                                                                                                                                                                                                                                              |
| `payg-checkout.e2e.ts`               | Opt-in (Stripe mode, see below): a census above the free size is refused at Publish for lack of balance → pay through Stripe Checkout Elements in the test sandbox → the backend credits the wallet, debits the process and publishes it. Also a wallet top-up from the billing page, checked against the ledger.                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Everything runs through the UI. Nothing is provisioned behind the app's back, so
a break anywhere along that chain fails here.

The voter side drives the guided voter page (one screen at a time) through structural handles:
`[data-testid="voter-screen"][data-screen="<kind>"]` is the screen on display (`identify`, `code`, `welcome`,
`question`, `review`, `voted`, `results`...), `voter-continue` and `voter-cast` are the ballot's two buttons,
`vote-receipt` is the voted view (shown once nothing is left to cast) and `voter-show-results` the identify screen's
link to the live count
(`process-vote-count`, read by the observers). Questions are readable only after identifying, so the extended-info
and weight assertions sit on the question and review screens. The create helper sets "How voters see the questions" in its
dialog (`voter-layout-edit` opens it): one question per screen unless a spec passes `oneByOne: false`, questions open
at the start unless it passes `startPaused`, and only the open questions shown unless it passes
`showAllQuestions: true`. The dialog needs `QUESTION_BY_QUESTION` on, as `playwright.config.ts` pins it. One per
screen, the voted view shows one code at a time: `votedCodes` pages through them with "Next question". Together the
specs cover every combination of the spec: A `voter-journey-all-at-once`, C `voter-journey-one-screen`, D
`question-by-question-voting` and, with D to G each reaching the voted view, `voter-layouts-paused`; C with every
question shown is in `voter-layouts-matrix`. B cannot be saved from the dialog.

## Pay-per-process checkout

`payg-checkout.e2e.ts` tops up an organization's wallet through the app's
pay-per-process checkout, paying with Stripe Checkout Elements in Stripe's test
sandbox. The census is larger than the free allowance, so the wizard's Publish
is refused for lack of balance. The test pays, then asserts that the backend
credited the wallet, debited the process and published it.
A second test tops the wallet up from the billing page (`Top up`, EUR 50) and polls
until the backend's balance and ledger show the credit.

It needs the stack in Stripe mode, which `pnpm test:e2e:stack` picks up from the
environment. The rest of the suite runs in the same mode (see
[integration/README.md](../integration/README.md#stripe-mode-opt-in)).

```bash
INTEGRATION_STRIPE_SECRET_KEY=sk_test_... \
INTEGRATION_STRIPE_PUBLIC_KEY=pk_test_... \
pnpm test:e2e:stack
```

- `INTEGRATION_STRIPE_SECRET_KEY` (`sk_test_`) drives the spec's Stripe API calls.
  Without it the spec skips, and the rest of the suite runs on dummy Stripe keys.
- `INTEGRATION_STRIPE_PUBLIC_KEY` (`pk_test_`) is forwarded to the app, which
  needs it to render Stripe Elements. `up` fails when the secret is set and this
  one is not.

Both reject live keys (`sk_live_`, `rk_live_`, `pk_live_`). The spec runs in the
`chromium` project only.

It creates Stripe test-mode checkout sessions (and their customers) for the
organization it signs up. Afterwards it expires the sessions still open and
deletes their customers. A completed payment cannot be deleted in Stripe, so it
stays in the test account. A run cancelled before that cleanup is swept by
`scripts/integration-stripe-sweep.mjs`, which `run` and CI both call.

## Layout

- `helpers/mailhog.ts` — read the inbox: `waitForEmail`, `waitForCode`,
  `inboxFor`, `extractCode`, `extractLink`, and the `MailSubjects` the backend
  sends.
- `helpers/flows.ts` — reusable journeys (`signUpWithOrganization`,
  `createOrganization`, `importMembers`, `createAndPublishTwoFactorProcess`,
  `authenticateVoterWithOtp`, `identifyWithMemberNumber`, `fillBallot`/`submitBallot`, `castVote`, and for
  question-by-question votes `openQuestion`/`closeQuestion`/`endVote`/`pauseVote`/`resumeVote` on the organiser's
  page and `castOpenQuestion` on the voter's).
- `helpers/fixtures.ts` — the `test` export to use instead of
  `@playwright/test` (it suppresses the cookie banner, which otherwise blocks
  clicks), plus helpers for Chakra's checkbox / switch / pin-input / combobox.
- `helpers/data.ts` — unique emails and the generated members CSV.
- `helpers/stripe.ts` — the Stripe REST client (refuses live keys, lists and
  cleans up the checkout sessions a run opened) and saas-backend reads through
  `@vocdoni/api-client`: the wallet and the process.

## Writing specs here

- **Import `test`/`expect` from `./helpers/fixtures`**, not from
  `@playwright/test`. Any context you create yourself needs
  `prepareContext(context)` for the same reason.
- **Prefer structural selectors over copy.** Form inputs carry `name`
  attributes (react-hook-form), Chakra tabs carry `data-value`, choice radios
  carry their ballot `value`, and a form's primary action is
  `button[type="submit"]`.
- **Do not read a closed panel's state from a field inside it.** react-select
  forces `visibility: visible` on its own input, so its comboboxes report as
  visible even inside a hidden sidebar. Assert on the panel. Reach for `data-testid` only where none of those
  exist — each one in `src/` is commented with why.
- **Always pass `since:` to `waitForEmail`.** Without it a re-run can settle for
  a stale code still sitting in the inbox.
- **Select mail by subject.** The account-verification body _contains_ the 2FA
  body as a substring, so matching on the body alone can read the wrong code.

## Notes and gotchas

- **The create-process wizard auto-saves on every focusout**, and when the
  resulting draft read resolves it writes the server's copy back over the form.
  Anything typed in that window is silently discarded.
  `fillProcessWizard` works around it by creating the draft first, reloading,
  and only then filling the form — see the comment there.
- **A voter's CSP session does not survive a page reload**, so "did the vote
  stick" is asserted from a fresh anonymous context reading the process's vote
  count, not by reloading the voter's tab.
- **The suite runs serially** (`workers: 1`). The specs share one backend and
  one MailHog inbox.
- **Processes are created with live results**, not the wizard's
  hidden-until-the-end default: a secret process seals ballots with encryption
  keys published after the fact, which is a separate feature with its own
  timing. This suite is about the email/OTP journey.

## CI

`.github/workflows/integration.yml` runs this — both projects — on pushes to
`develop` (the integration branch), on pull requests targeting `stage` or `main`
(the two promotions that actually reach users), and on any pull request with
a sticky `/integration` comment (see [integration/README.md](../integration/README.md)).
It runs in Stripe mode when the Stripe secrets are set, and on dummy Stripe keys with
a warning when they are not.
Other feature PRs into `develop` do not run it (they are covered by `test.yml`);
use **Run workflow** on the Actions tab to trigger it by hand on any branch.

It is deliberately separate from `test.yml`: the stack tracks
`ghcr.io/vocdoni/{saas-backend,vocdoni-sequencer}:main`, so a red run here often
means "upstream moved" rather than "this repo is broken", and that must not gate
the normal lint/unit/build job. The workflow prints the resolved image digests so
such a run is reproducible locally, and uploads the Playwright report (with
traces and video) plus all container logs on failure.

The Stripe checkout spec needs no job of its own: it runs inside this one, on
chromium only, whenever the Stripe secrets are set. See
[integration/README.md](../integration/README.md#stripe-mode-opt-in).

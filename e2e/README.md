# End-to-end tests

Playwright specs that drive a real browser through the app's **email-driven
journeys**, against a disposable full stack (mongo + vocone with its Postgres
database + saas-backend + MailHog) started from `integration/docker-compose.ci.yml`.

They are **not** part of `pnpm test` — that stays a fast, unit-only run. These
need docker, a live chain and a few minutes.

## Ownership

Three repositories test the stack, each for what it owns:

- The voting lifecycle (org → members → census → publish → vote → tallies) and every SDK function belong to
  [integrator-sdk](https://github.com/vocdoni/vocdoni-integrator-sdk)'s integration suite (`integration/*.itest.ts`).
- Endpoint responses belong to [saas-backend](https://github.com/vocdoni/saas-backend)'s API tests (`api/*_test.go`).
- This suite keeps only what this app owns: OTP signup, the voter's identification (email and SMS codes, member
  password, digital certificate), the voter UI journeys, the images of a vote's options, and the pay-per-process
  checkout.

Closing at a scheduled end is proven in Vitest; how the backend answers identification after it belongs to saas-backend.

Before adding a spec, check those repositories. If a contract is missing there, open an issue in that repository
instead of adding a duplicate here. Prefer an assertion in a spec that already reaches the screen: each new spec pays
about 30 seconds of signup, member import and publish per project. Prefer Vitest when a mocked SDK can prove the
behaviour.

The MailHog inbox in the stack makes the OTP codes and verification links that the email journeys hinge on readable:
the suite reads them programmatically, and **you can browse it at <http://localhost:8025>** while debugging a 2FA flow
by hand.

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

Every spec except `payg-checkout`, `member-password-voting`, `question-eligibility`, `certificate-sign-in` and
`voter-code-failures` runs twice, once per project in `playwright.config.ts`: `chromium` and `mobile-chrome` (the
`Pixel 7` preset — 412x839, `isMobile`, `hasTouch`, on chromium). Those five run in `chromium` only, because what they
check does not depend on the layout. Both projects are part of the same `pnpm test:e2e`; add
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

To run several stacks on one machine (one per git worktree, say), see
[integration/README.md](../integration/README.md#usage): the ports alone are not enough.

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

| Spec                                 | Journey                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signup-otp.e2e.ts`                  | Register → read the verification code out of the emailed message (and check its link points back at this app) → verify → create an organization → land in `/admin`. Plus the negative case: a wrong code is rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `weighted-question-matrix.e2e.ts`    | The manual QA "creating processes matrix", folded into one journey: a **weighted** census (memberbase weight column → voting power) and one process mixing single+extended, multi+plain and multi+extended questions — each question its own on-chain election, walked and cast one at a time (one ballot per `sign-batch` request). It also sets a scheduled end through the wizard and reads it back from the backend. Asserts the voter sees their weight and that public tallies count it (7, not 1) per selected choice.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `member-password-voting.e2e.ts`      | **Chromium only.** A census authenticated by `memberNumber` + **member password**, no 2FA: the passwords come in through the CSV import, a wrong password gets the generic not-in-census error, the right one logs in and votes. Asserts no request from either browser carries a plaintext password (the app sends only the org-salted hash).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `question-by-question-voting.e2e.ts` | A question-by-question vote (D: "I open them", one per screen, auth-only `memberNumber` census), organiser and voter in two contexts: the voter identifies first and lands on the summary with nothing opened, then follows the organiser with no reload: "Vote" on the summary for the open question and its cast (exactly one ballot in the `sign-batch` request), the closed question's result on the summary, "Abstain on this question" and "Previous question", a question that closes while on screen turning read-only in place, one that opens announced on the question on screen, then cast; the voter's codes once the vote ends (`alreadyVoted`) and the results; a second context checks the receipt (two codes) and an observer reads the per-question counts. It fails if the app runs with `QUESTION_BY_QUESTION=false`, which makes the layout dialog read-only. Each wait on the voter's poll is up to 90 seconds. |
| `voter-layouts-paused.e2e.ts`        | The paused layouts: D (one per screen, each question voted from the summary as it opens, one ballot per `sign-batch` request, one code per question), D again with the questions not open read with "Next" and "Previous question" and one that opens announced without moving the voter, and F (every question on one screen with the ones not open disabled, one cast per open set, to the voted view). In the last two the organiser opens the two waiting questions with one "Open all" click (a single bulk request): in D each is still cast alone, in F both go in one cast.                                                                                                                                                                                                                                                                                                                                                   |
| `voter-journey-one-screen.e2e.ts`    | C: a two-question email 2FA census with every question on one screen, open at the start: both questions on one screen (`roomSet`) right after identifying, one cast and the voted view with two codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `voter-layouts-matrix.e2e.ts`        | The rest of the matrix: the dialog for the four choices (one per screen or together, open at the start or paused; every choice survives saving) and C with three questions (`roomSet`, one cast that signs the set, one code per question). A question closing in a vote that is not paused has no organiser control, so the A to D and C to F changes are not covered here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `voter-journey-all-at-once.e2e.ts`   | A, and the walk's journey, on a two-question email 2FA census, one question per screen: an outsider is refused, with no code mailed to them; identify lands on question 1, its cast alone (one ballot in the `sign-batch` request) moves on to question 2, "Abstain on this question" reaches the summary, "Vote" there returns to question 2 and its cast to the summary (two codes); a reload and a second identification for the summary with the provisional results; the paused summary for a second member and its "Vote" on resume; the end, where the voter keeps their codes (`alreadyVoted`), the final results, and the vote checked from another device after the end (same receipt codes).                                                                                                                                                                                                                               |
| `question-eligibility.e2e.ts`        | **Chromium only.** Per-question eligibility on three questions on one screen (C, auth-only `memberNumber` census): a member allowed on the first and third sees only those two, and one cast signs two ballots for two codes; a member allowed on none lands on `notEligible` and signs nothing. The eligibility is set through the API (see below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `certificate-sign-in.e2e.ts`         | **Chromium only.** A census authenticated by digital certificate, against a fake gateway (see [Voter sign-in](#voter-sign-in)). Without 2FA: the request the app sends the gateway, a certificate outside the census refused with its support reference, a code the backend refuses, then a member's certificate signs in and votes. With email 2FA: the certificate, then the email and its emailed code, then the vote.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `voter-code-failures.e2e.ts`         | **Chromium only.** An email 2FA census: a wrong code is refused on the code screen and the right one typed there signs in; a code already used in another session reads as expired, and the voter goes back, identifies again and signs in with a new code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `option-images.e2e.ts`               | The images of a vote's options, on an auth-only `memberNumber` census: the browser draws two JPEG photos larger than anything the app stores, one upload is lost on its way, and Publish names that option and takes the organiser to its "Try again". The request carries the organisation and the app's own file names, storage has each photo whole at 1600 px and its 4:3 cut at 800 px (measured on the stored files), and a voter chooses an option by tapping its image.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `payg-checkout.e2e.ts`               | Opt-in (Stripe mode, see below), chromium only: a census above the free size is refused at Publish for lack of balance → pay through Stripe Checkout Elements in the test sandbox → the backend credits the wallet, debits the process and publishes it. Also a wallet top-up from the billing page, checked against the ledger, which then pays for an SMS 2FA census whose voter signs in with a test number's code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Everything runs through the UI. Nothing is provisioned behind the app's back, so
a break anywhere along that chain fails here. The one exception is per-question
eligibility: the app shows it but has no screen to set it, so `restrictQuestions`
(`helpers/eligibility.ts`) sets it on the published process through the API, as
the organiser.

The voter side drives the guided voter page (one screen at a time) through structural handles:
`[data-testid="voter-screen"][data-screen="<kind>"]` is the screen on display (`identify`, `code`, `question`,
`summary`, `roomSet`, `voted`, `results`...); a walk's question also carries `data-votable`. `voter-cast` is the
question's "Vote" (it casts that question alone), "Abstain on this question" is the action bar's tertiary button
(`[data-part="tertiary"]`), `vote-receipt` holds the codes on the summary and the together voted view, and
`voter-show-results` is the identify screen's link to the live count (`process-vote-count`, read by the observers).
Questions are readable only after identifying, so the extended-info and weight assertions sit on the question screen.
The create helper sets "How voters see the questions" in its dialog (`voter-layout-edit` opens it): one question per
screen unless a spec passes `oneByOne: false`, and questions open at the start unless it passes `startPaused`. The
dialog needs `QUESTION_BY_QUESTION` on, as `playwright.config.ts` pins it. `castQuestion` waits for the next question
or the summary, `summaryVote` is a question's "Vote" on the summary and `summaryTitle` its title, which opens it,
`trackSignBatches` counts the ballots of each `sign-batch` request and `votedCodes` reads every code on the summary.
Together the specs cover the four combinations: A `voter-journey-all-at-once`, C `voter-journey-one-screen` and
`voter-layouts-matrix`, D `question-by-question-voting` and `voter-layouts-paused`, F `voter-layouts-paused`.

## Voter sign-in

The api settings behind these are in [integration/README.md](../integration/README.md#test-settings-on-the-api).

- **Wrong code.** The code screen refuses it and the voter types the right one on the same screen.
- **Expired code.** No spec waits for a code to time out: `VOCDONI_OTPEXPIRY` applies to the whole stack and is read
  when the api starts. The api answers a code that another session already used exactly as a timed-out one, so
  `voter-code-failures` opens two sessions of one voter, which share the pending code, uses it in the first and types
  it in the second.
- **Cooldown.** The refusal of a new code (40103) has no case of its own. The stack sets it to 1 s, counted from the
  last send of the voter's previous code, so a voter who identifies again right after that code was used can meet it.
  The window is too short to assert reliably, so `voter-code-failures` waits it out. saas-backend tests the refusal
  and Vitest its wording.
- **SMS.** The stack sends none: `smsTestPhone` gives a number in the test range and `smsTestCode` its code. An SMS
  census has a price and only a Stripe top-up funds a wallet, so SMS sign-in runs in Stripe mode only, in
  `payg-checkout`.
- **Digital certificate.** No certificate gateway runs. `playwright.config.ts` points the app at
  `https://cert-gateway.test:15140`, a host that does not exist, and `fakeCertGateway` (`helpers/cert-gateway.ts`)
  answers the voter's navigation to it: it posts a signed assertion to the stack's api, which checks the signature
  and issues the code, and redirects back to the app with the code or the error. Call it on the voter's context
  before the voter signs in, and `answerWith` before each attempt. With the gateway set, the wizard's voter
  authentication dialog shows the "Digital certificate" card in every spec.

## Pay-per-process checkout

`payg-checkout.e2e.ts` tops up an organization's wallet through the app's
pay-per-process checkout, paying with Stripe Checkout Elements in Stripe's test
sandbox. The census is larger than the free allowance, so the wizard's Publish
is refused for lack of balance. The test pays, then asserts that the backend
credited the wallet, debited the process and published it.
A second test tops the wallet up from the billing page (`Top up`, EUR 50) and polls
until the backend's balance and ledger show the credit. With that balance it
publishes an SMS 2FA census, and a voter signs in with a test number's code (see
[Voter sign-in](#voter-sign-in)).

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
  `inboxFor`, `extractCode`, `extractLink`, `newMailbox`, and the `MailSubjects` the backend
  sends. With `E2E_INBOX=mailtm` the same functions read mail.tm through `helpers/mailtm.ts`.
- `helpers/flows.ts` — reusable journeys (`signUpWithOrganization`, `createOrganization`, `importMembers`,
  `fillProcessWizard` and `publishProcess`, `createAndPublishTwoFactorProcess` (the two in one),
  `openVoter`, `authenticateVoterWithOtp`, `identifyWithContact`,
  `identifyWithMemberNumber`, `fillBallot`, `castQuestion`/`voteQuestion`, `abstain`, `previousQuestion`,
  `secondaryAction`, `submitBallot`, `castVote`, `summaryVote`, `summaryTitle`, `summaryResults`, `trackSignBatches`,
  `votedCodes`, and for question-by-question votes
  `openQuestion`/`openAllQuestions`/`closeQuestion`/`endVote`/`pauseVote`/`resumeVote` on the organiser's page and
  `castOpenQuestion` on the voter's). A `ProcessSpec` takes `twoFactor: 'sms'` for codes by SMS, and `certAuth` for a
  certificate census.
- `helpers/fixtures.ts` — the `test` export to use instead of
  `@playwright/test` (it suppresses the cookie banner, which otherwise blocks
  clicks), plus helpers for Chakra's checkbox / switch / pin-input / combobox.
- `helpers/data.ts` — unique emails and the generated members CSV, with a `phone` or `nationalId` column when a
  member carries one; `dniFor` (a valid Spanish DNI), `smsTestPhone` and `smsTestCode`.
- `helpers/images.ts` — an option's image in the wizard: `optionImage` (its card), `pickPhoto` (a JPEG the browser
  draws, picked through the file dialog), `loseNextUpload`, `uploadOf` (the form an action uploads and the URLs it
  gets) and `imageSize` (of a stored file, in pixels).
- `helpers/eligibility.ts` — `restrictQuestions`: which members may answer each question, set through the API.
- `helpers/cert-gateway.ts` — `fakeCertGateway`, the certificate gateway's stand-in.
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

## Against a deployed environment

`e2e/smoke/` runs the automatable `smoke` cases of the manual QA checklists ([docs/qa](../docs/qa/README.md))
against a deployed environment instead of the local stack. It only exists in remote mode:

```bash
E2E_REMOTE=1 E2E_INBOX=qamail QA_MAIL_READ_TOKEN=<token> \
APP_URL=https://app-stg.vocdoni.io SAAS_URL=https://saas-api-stg.vocdoni.net \
pnpm exec playwright test --project smoke
```

- `E2E_REMOTE=1` drops the `webServer` and the `chromium`/`mobile-chrome` projects for a single `smoke` project
  (desktop chromium, no retries); `APP_URL` and `SAAS_URL` are required. Without it, `smoke/**` is ignored.
- `E2E_INBOX=qamail` reads mail from Vocdoni's catch-all `*@qa.vocdoni.net` (`helpers/qamail.ts`, the qa-mail
  Worker in vocdoni-infra `cloudflare/qa-mail`), with `QA_MAIL_READ_TOKEN` (same name in Bitwarden and as the
  workflow's secret). `E2E_INBOX=mailtm` uses [mail.tm](https://docs.mail.tm) instead
  (`helpers/mailtm.ts`), which needs no token but loses mail now and then. Either way the run's admin and the members
  whose codes it reads get throwaway addresses from `newMailbox`. A mail either arrives within seconds or is lost, so
  the smoke cases wait 30 s: a code is then sent again once (`codeWithResend`), and a mail nothing can ask for again
  is skipped (`mailOrNote`); the run issue notes either next to the case.
- Test titles start with the checklist case id (`A4 sign in with a password`). The files run in checklist order, and
  each case starts from what the earlier ones left (the account, the members, the census, the vote), kept in a state
  file in the OS temp dir, so a failed case skips the cases that need what it should have left. A1-A2 sign up the
  run's account first. G7 needs a Google sign-in and is left to a person.
- Everything the run creates stays in the environment, named `qa-smoke-<run id>` (`GITHUB_RUN_ID`, or a timestamp;
  `QA_SMOKE_RUN_ID` overrides it). Cases that write anything carry the `@mutating` tag, so
  `--grep-invert @mutating` keeps a run read-only.

`.github/workflows/qa-smoke.yml` runs it on dispatch (`env`, the `app` and `api` commits the environment runs, and
optionally `assignees` and the vocdoni-infra `promotion` PR), and records the result as a `qa-run` issue, or as a
comment on the open one for the same environment and commits. It checks out the `app` commit, so the specs match the
UI the environment runs. On `lts` it runs only the cases that are not
`@mutating` (LTS has real users and no QA account) and lists every other smoke case for a person to run. The job fails
when an automated case fails, after the issue is written.

## CI

`.github/workflows/integration.yml` runs this (both projects, the chromium-only specs in `chromium`) on pushes to
`main` (the trunk, whose commits deploys pin), and on any pull request with
a sticky `/integration` comment (see [integration/README.md](../integration/README.md)).
It runs in Stripe mode when the Stripe secrets are set, and on dummy Stripe keys with
a warning when they are not.
Other pull requests do not run it (they are covered by `test.yml`);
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

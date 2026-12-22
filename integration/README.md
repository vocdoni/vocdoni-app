# Integration stack

A disposable, self-contained Vocdoni backend for local development and for the
end-to-end suite in [`e2e/`](../e2e/README.md):

| Service          | What it is                                     | Published on     |
| ---------------- | ---------------------------------------------- | ---------------- |
| `mongo`          | saas-backend's database                        | —                |
| `postgres`       | vocone's database (`vocone_chain`)             | —                |
| `vocone-migrate` | one-shot: brings its schema up to date         | —                |
| `vocone`         | single-node Vochain (`voconed`)                | —                |
| `api`            | `ghcr.io/vocdoni/saas-backend:main`            | `localhost:8080` |
| `mailhog`        | SMTP sink with a readable HTTP inbox           | `localhost:8025` |

The app under test is **not** part of the stack — it runs on the host
(`pnpm serve:ssr`), so the suite exercises the same server bundle we ship.

## Usage

```bash
scripts/integration-stack.sh up          # start and wait for the api, leave it running
scripts/integration-stack.sh down        # tear down, dropping volumes
scripts/integration-stack.sh run         # up, build the app, run the e2e suite, then stop
scripts/integration-stack.sh logs <dir>  # one redacted log file per service, written into <dir>
```

`up` leaves the stack running — that is its job: iterate against it and browse
the inbox. `run` is one-shot and stops the containers when it finishes, *unless*
the suite failed (the logs and inbox are the evidence you need) or
`INTEGRATION_KEEP_STACK` is set. `down` is the explicit full clean.

**After pulling the Postgres-only vocone change**, the stack starts a new chain in
a new volume, `vocone_chain`. The two volumes of the removed on-disk chain are no
longer part of the stack, so `down` leaves them. Remove them with
`docker volume rm vocdoni-app-integration_vocone_run vocdoni-app-integration_vocone_pg`.

Ports are overridable with `INTEGRATION_HOST_PORT`, `INTEGRATION_MAILHOG_PORT`
and `INTEGRATION_APP_PORT`. Re-running `up` against a stack that is already
running just reuses it.

The compose project is `vocdoni-app-integration`, whichever checkout starts it.
To run a second stack on the same machine, set `COMPOSE_PROJECT_NAME` to another
name as well as the three ports, in every shell that runs `up`, the suite or
`down`: containers and volumes are per project. With the ports alone, `up` takes
over the stack that is already running, recreating its api and inbox on the new
ports, and `down` removes it.

```bash
export COMPOSE_PROJECT_NAME=vocdoni-app-e2e-2
export INTEGRATION_HOST_PORT=18080 INTEGRATION_MAILHOG_PORT=18025 INTEGRATION_APP_PORT=13000
```

To point the app at it:

```bash
SAAS_URL=http://localhost:8080 pnpm build && pnpm serve:ssr
```

The stack runs the `:main` images of `vocdoni-sequencer` and `saas-backend` and the
npm `@vocdoni/*` packages from the lockfile. To run against unmerged upstream
commits instead, see [Pinning upstream commits](#pinning-upstream-commits).

## Test settings on the api

`docker-compose.ci.yml` gives the `api` four settings that only suit a test stack:

- `VOCDONI_OTPCOOLDOWN: 1s`. A voter whose code is used can ask for a new one
  after a second, not the default 60 s.
- `VOCDONI_ENVIRONMENT: development`. It lets the api read the SMS test prefixes,
  which the default `production` ignores.
- `VOCDONI_SMSTESTPREFIXES: '+34600000'`. A phone in this range is sent no SMS,
  and its code is the last six digits of the number. No SMS provider is set, so
  any other phone is refused.
- `VOCDONI_CERT_GATEWAY_PUBLIC_KEYS: 'e2e:...'`. It turns on certificate sign-in
  (`/cert-auth/assertions` answers 404 without it) and trusts one gateway key:
  the test key that `e2e/helpers/cert-gateway.ts` derives from a fixed phrase.
  Anyone can derive its private half, so never set this `e2e:` key on a deployed
  backend.

No certificate gateway runs in the stack. The suite fakes it inside the voter's
browser and posts its signed assertions to the `api`, which checks them for real
(see [e2e/README.md](../e2e/README.md#voter-sign-in)).

## Stripe mode (opt-in)

By default the backend gets dummy Stripe keys, so Stripe is never called. Set
`INTEGRATION_STRIPE_SECRET_KEY` to a Stripe **test** key (`sk_test_...`) to run
against a real Stripe sandbox instead: a `stripe-listen` container forwards the
sandbox's webhooks to the api's `/payments/webhook`
(`integration/docker-compose.stripe.yml`). Also set
`INTEGRATION_STRIPE_PUBLIC_KEY` to the matching test publishable key
(`pk_test_...`): the app gets it at boot, and `up` fails without it.

```bash
INTEGRATION_STRIPE_SECRET_KEY=sk_test_... INTEGRATION_STRIPE_PUBLIC_KEY=pk_test_... \
  pnpm test:e2e:stack
```

In CI, `.github/workflows/integration.yml` runs the whole e2e suite in Stripe mode
when the `INTEGRATION_STRIPE_SECRET_KEY` secret and the `INTEGRATION_STRIPE_PUBLIC_KEY`
variable (or secret) are set. Without the secret (fork PRs, or a repo with no
sandbox) the stack runs on dummy Stripe keys, the payg checkout spec skips (with it the only
SMS sign-in), and the job warns that billing was not exercised. A `/integration` comment on a fork PR also skips
billing, because that run checks out the fork's code and CI never gives it the secrets.

The sandbox needs:

- A tax origin address and a default tax code (Settings > Tax; e.g. `txcd_10000000`).
  The backend's checkout sessions enable automatic tax but send no per-item tax code.
- An API version on the same release train as the backend's stripe-go (`endive`
  today). The backend's webhook check rejects events from another train. No
  `--latest` flag is needed on `stripe listen`.
- No webhook endpoint pointing at a real deployment. Stripe sends this run's
  events to every endpoint in the sandbox, and a deployment that does not know
  these organizations answers 500 and gets retried for up to three days.

Stripe mode is for a sandbox you own: the run creates real test-mode payments
there. Live keys (`sk_live_`, `rk_live_`) and live publishable keys (`pk_live_`)
are refused before anything starts.

- The script never prints the key or the webhook signing secret. `docker compose
  ... logs stripe-listen` does show the `whsec_` secret, because stripe-cli prints
  it, so use `scripts/integration-stack.sh logs <dir>` (redacted) and do not share
  raw container logs from this mode.
- The webhook signing secret is derived from the key with the Stripe CLI. The
  stripe-cli image is pinned by digest; override it with `INTEGRATION_STRIPE_CLI_IMAGE`.
- `up` fails if the `stripe-listen` container is not running after startup, and
  prints its last log lines with secrets redacted.
- `run` ends with `scripts/integration-stripe-sweep.mjs`. It expires the checkout
  sessions still open and deletes the customers of this stack's organizations, for
  runs that were cancelled before the checkout spec's own cleanup. Organizations
  that are not this stack's are never touched, so concurrent runs on one sandbox
  are safe. CI runs the same sweep as its own step.
- Concurrent Stripe-mode runs on the same sandbox receive each other's webhooks.
  This is harmless: `stripe listen` does not retry a failed delivery, and cleanup
  filters by org metadata.

Switching modes on a running stack: `up` reconciles it. Default mode removes an
orphaned `stripe-listen`. Mongo keeps its data in an anonymous volume, and vocone
keeps its whole chain in Postgres (`vocone_chain`): `run` keeps them both, and `down`
(`down -v`) drops them.

## Pinning upstream commits

Comment on a pull request to run the suite against upstream built from source.
Each key is optional:

```text
/integration vocdoni-sequencer=<ref> saas-backend=<ref> integrator-sdk=<ref>
```

- A bare `/integration` runs against the `:main` images and the npm packages from
  the lockfile, and sticks like any comment without a SHA (see "One-shot or sticky").
- A ref is a commit SHA (7-40 hex), a branch, a tag, or a PR number for that
  upstream repo's PR head. Write the PR number bare (`saas-backend=760`), which is
  the recommended form. `saas-backend=#760` still works. GitHub autolinks `#760` to
  this repo's issue, and copying a rendered comment pastes links the parser rejects.
  A branch or tag named only 1-6 digits cannot be pinned by name.
- `vocdoni-sequencer` and `saas-backend` are built into Docker images and the stack
  runs those instead of `:main`.
- A `vocdoni-sequencer` pin must include commit `2f724eeb` (the grouped `VOCONED_*`
  setting names) or be later. An older build does not read the names the stack
  sets, so `vocone-migrate` finds no DSN and `up` fails.
- `integrator-sdk` is built and packed. Its `@vocdoni/*` packages are installed in
  place of the npm versions, transitive copies included, through pnpm overrides.
  The overrides are added to `pnpm-workspace.yaml` for that run only, so nothing
  is committed back.
- Only users with write access count: comments from anyone else are ignored
  silently. A `/integration` line that does not parse gets a "rejected" reply.
- The run tests the PR's merge commit, as the `pull_request` check does, as it is
  when the run starts. A push after that is not picked up by that run.
- Each comment starts its own run; earlier ones are not cancelled.
- Images and the SDK are built from source, so allow ~10+ extra minutes. A pinned
  run gets 90 minutes instead of 45.
- The result is posted back to the PR as a comment with the App head, the upstream
  SHAs and the run link. A failed run's comment includes the failing step's output.
  A push run on a PR with a sticky comment posts a new comment each time, with
  the same details.
- The comment trigger runs the workflow file from `main` (the default branch),
  so changes to the workflow only take effect once merged.

### One-shot or sticky

- A comment with any SHA runs once and does not change the sticky state.
- Any other comment sticks, a bare `/integration` included: every push to the PR
  re-runs the suite, re-resolving and rebuilding the refs it names, until
  `/integration reset`. After a bare `/integration` the pushes run against the
  `:main` images and the npm packages. A later sticky comment replaces the earlier
  one for all three keys, so a bare `/integration` after a pinned one drops the pins.
  A bare `/integration` posted before 2026-11-27 (when it was one-shot) stays one-shot.
- `/integration reset` clears the sticky state, and takes no other token.
- Only sticky comments from users with write access count, checked the same way as
  comment runs. Other comments are ignored for this purpose.
- A sticky comment also runs the end-to-end job on a pull request, which otherwise
  skips it, so every push to that PR runs the suite.
- A push to an upstream PR does not trigger a run: comment the same line again, or
  re-run the workflow from the Actions tab.
- The `pull_request` run takes the workflow and the sticky scripts from the PR's
  merge commit, so a push re-runs the suite once the PR's branch or its base has
  this behaviour. The push report comes from the base branch's
  `integration-report.sh`. Open PRs into `main` pick up a change here on their
  next push, unless they conflict with `main`.

### Actions tab

The "Run workflow" form takes `vocdoni_sequencer_ref`, `saas_backend_ref` (same forms
as above) and `integrator_sdk_ref`: the SDK commit, branch, tag or `#PR` to build
and install. Leave `integrator_sdk_ref` empty for the npm packages from the
lockfile. The branch picked in "Use workflow from" is the app under test.

Locally, build an image and point the stack at it:

```bash
out="$(scripts/integration-build-image.sh vocdoni-sequencer <ref>)"
image="$(sed -n 's/^image=//p' <<<"$out")"
[ -n "$image" ] && VOCDONI_SEQUENCER_IMAGE="$image" pnpm test:e2e:stack
```

Use `SAAS_BACKEND_IMAGE` and `saas-backend` the same way. `up` prints the two
images it is using, so a run shows what it tested.

Both vocdoni-sequencer and saas-backend are private, so building them locally
fetches over SSH and needs your own GitHub SSH access. A saas-backend image also
reads the vocdoni-sequencer Go module, with the token in `VOCDONI_SEQUENCER_TOKEN`.
The Dockerfile of the ref you build can read that token, so use a fine-grained one with
read-only Contents access to vocdoni-sequencer. `$(gh auth token)` also works, but it
usually has much wider access: use it only for refs you trust.

CI uses the read-only `VOCDONI_SEQUENCER_DEPLOY_KEY` and `SAAS_BACKEND_DEPLOY_KEY`
deploy keys. For a saas-backend build it also mints a vocdoni-sequencer token with
the vocdoni-infra-bot `VOCDONI_INFRA_BOT_CLIENT_ID` variable and
`VOCDONI_INFRA_BOT_PRIVATE_KEY` secret.

Locally, pack the SDK and install it in place of the npm packages:

```bash
scripts/integration-build-sdk.sh <ref> /tmp/sdk-tgz
node scripts/integration-use-sdk.mjs /tmp/sdk-tgz
pnpm install --no-frozen-lockfile
# when done, restore the files the last two commands rewrote, then the npm versions:
git checkout pnpm-workspace.yaml pnpm-lock.yaml
pnpm install
```

## Reading the mail

**This is the debugging tool we were missing.** Every email the backend sends —
account verification codes, CSP 2FA OTPs, password resets, team invites — lands
in MailHog and is browsable at <http://localhost:8025>, with no mail provider
and no real inbox involved. Useful well beyond the test suite: it is the only
way to step through a 2FA voter flow by hand in dev.

Programmatic access is via its HTTP API (`/api/v2/search?kind=to&query=…`);
`e2e/helpers/mailhog.ts` wraps the parts we need.

The `mailhog` service shares the `api` container's **network namespace** on
purpose. saas-backend only permits credential-less SMTP when the server is
`localhost`/`127.0.0.1` (`notifications/smtp/smtp.go`), and Go's `net/smtp`
refuses `PlainAuth` over an unencrypted connection — so sharing the namespace is
what lets `VOCDONI_SMTPSERVER=127.0.0.1` work with no credentials at all.

## Upstream drift

`docker-compose.ci.yml` is **vendored from integrator-sdk's**
`integration/docker-compose.ci.yml`. Both track the moving `:main` tags of
`saas-backend` and `vocdoni-sequencer`, so when upstream changes its startup
contract, re-sync from there rather than rediscovering the fix — the comments in
that file encode real failure modes (notably the sizing of vocone's healthcheck
window; **do not tighten it**).

The CI workflow prints the resolved image digests on every run, so a job that
goes red with no change in this repo can be reproduced locally. Locally, the
`VOCDONI_SEQUENCER_IMAGE` and `SAAS_BACKEND_IMAGE` environment variables override the
`:main` images (see [Pinning upstream commits](#pinning-upstream-commits)).

PRs into `main` run against `saas-backend:main`, the only tag saas-backend publishes
besides `latest`. Nothing runs the suite on a `hotfix/` branch by itself: run it before
the commit is pinned, with a comment on a PR into the branch or with Run workflow on
the branch. A hotfix branch cut from an older deployed commit carries code that can
break on backend changes it never saw: its `integration-stack.sh` fails on
`GET /plans`, which `:main` dropped with pay-per-process. So pin the saas-backend
commit the target environment runs (its `sha` in vocdoni-infra's
`releases/<env>.yaml`), `/integration saas-backend=<sha>`, and comment again after
a later push: a SHA pin is a one-shot run.

# Manual QA

Checklists for what the automated suites cannot reach: real third-party providers (Google sign-in, Stripe), real
email and SMS delivery and a real deployed environment. Automated coverage lives elsewhere (`pnpm test`,
[`e2e/`](../../e2e/README.md), saas-backend's `api/*_test.go`); a case belongs here only when a person or a real
provider has to be in the loop.

| Checklist | Covers |
|---|---|
| [auth.md](auth.md) | Password sign-up and sign-in, forgotten and changed password, logout, team invitations |
| [census.md](census.md) | Memberbase members, CSV import and its limits, censuses, labels and quick lists, the census of a vote |
| [voting.md](voting.md) | Creating and publishing a vote, voter identification (email/SMS code, password), weighted voting, live census changes, results |
| [open-questions.md](open-questions.md) | Questions that start paused and open from the vote's page, per-question eligibility, the voter's live view |
| [voter-codes.md](voter-codes.md) | The voter's one-time code: reuse, resends, wrong, locked and expired codes, the send wait and the daily ceiling |
| [payg.md](payg.md) | Pay-per-process: price, wallet top-up with Stripe, paying a publication, voter places, refunds |
| [oauth.md](oauth.md) | Google sign-up, sign-in, linking, unlinking, first password |
| [explorer.md](explorer.md) | The Explorer: chain status, verifying a vote from its receipt |

The checklists are static and versioned here. A PR that changes a behaviour a case covers updates that case in the
same PR, and a new behaviour that needs a person gets a new case.

## Levels

Every case is tagged `smoke` or `full`:

- `smoke` runs after every deploy to STG or LTS: the smoke cases of all checklists, in the order of the table
  above (auth, census, voting, payg, oauth, explorer). A run with no account to start from
  (always on LTS, where the run's accounts are deleted) first runs auth.md A1-A2.
- `full` runs per release, or when a change touches that checklist's area (on DEV before merging it).

## Environments

| Env | App | API | Notes |
|---|---|---|---|
| DEV | https://app-dev.vocdoni.io | https://saas-api-dev.vocdoni.net | Runs the default branch; a branch under test can be deployed with vocdoni-infra's `deploy-dev.yml`, until the next push replaces it |
| STG | https://app-stg.vocdoni.io | https://saas-api-stg.vocdoni.net | Team only |
| TRY | https://try.vocdoni.io | https://saas-api-try.vocdoni.net | Public demo |
| LTS | https://app.vocdoni.io | https://saas-api-lts.vocdoni.net | Production: real users |

In the checklists, `<app>` and `<API>` stand for the App and API URLs of the environment under test, and `<explorer>`
for its Explorer: https://dev.explorer.vote, https://stg.explorer.vote, https://try.explorer.vote or
https://explorer.vote (LTS).

On LTS use only accounts made for QA, delete them at the end, and never touch a real user's account. LTS also has
no test shortcuts: Stripe runs live (test cards are refused) and SMS codes go to real phones.

Outside LTS, throwaway mailboxes (e.g. mail.tm) are fine for test accounts and members. SMS codes can be tested
without a phone where the API sets `VOCDONI_SMSTESTPREFIXES` (see saas-backend's `example.env`): a number under a
listed prefix gets no SMS, and its code is the number's last 6 digits (`+34600000123` → `000123`).

## Running a checklist

A person can run it, or an agent with a browser it drives (Playwright MCP) and a person beside it:

- The person types every credential (Google login, passwords, emailed and SMS codes). The agent never types or
  stores them; it may click accounts already signed in on Google's account chooser.
- Before starting, check that the environment runs the commits you mean to test (the pins in
  vocdoni-infra's manifest for that environment), so a deploy that replaced them does not pass for a bug.
- Deleting an account takes saas-backend's `cmd/userdel`, run by someone with database access to the
  environment: the app's "Delete my account" only points to support.
- Cases run in order within a checklist: each starts from the state the previous one left.

## Recording a run

1. Open one issue in vocdoni-app from the **QA run** template (label `qa-run`), titled
   `QA <ENV> <YYYY-MM-DD> · app <short sha> · api <short sha> · seq <short sha> · explorer <short sha>`, and keep the
   cases in scope. `seq` is vocdoni-sequencer and `explorer` explorer-ng.
2. Tick each case that passes and add its evidence next to it: toast text, final URL, status codes from the
   browser's network log. Mark skipped cases as such, with the reason.
3. Open a separate bug issue for each failure (in the repository that owns it) and link it from the run.
4. Close the run issue as completed when the run is done, or as not planned if a failure must not reach LTS. A completed
   STG run vouches for the commits in its title when vocdoni-infra promotes them to LTS.

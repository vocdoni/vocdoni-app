---
name: QA run
about: Record a manual QA run against a deployed environment (see docs/qa/README.md)
title: "QA "
labels: qa-run
---

<!--
Title: QA <ENV> <YYYY-MM-DD> · app <short sha> · api <short sha> · seq <short sha> · explorer <short sha>
How to run and record it: docs/qa/README.md. Delete the cases out of scope, tick each one that passes and add
its evidence after it (toast text, final URL, status codes). Mark skipped cases "skipped: <reason>".
When the run is done, close this issue as completed, or as not planned if a failure must not reach LTS: vocdoni-infra
lets the commits in the title of a completed STG run into LTS.
-->

## Environment

- Env: DEV / STG / TRY / LTS
- App: `<commit>` (image `<digest>`)
- API: `<commit>` (image `<digest>`)
- Sequencer: `<commit>` (image `<digest>`)
- Explorer: `<commit>`
- Run by: `<person>`, with `<agent, if any>`

## Scope

- Level: smoke / full
- Checklists: auth, census, voting, open-questions, voter-codes, payg, oauth, explorer

## Results

### [auth.md](../blob/main/docs/qa/auth.md)

- [ ] A1 `full`
- [ ] A2 `full`
- [ ] A3 `full`
- [ ] A4 `smoke`
- [ ] A5 `smoke`
- [ ] A6 `smoke`
- [ ] A7 `full`
- [ ] A8 `full`
- [ ] A9 `full`
- [ ] A10 `full`
- [ ] A11 `full`
- [ ] A12 `full`
- [ ] A13 `smoke`

### [census.md](../blob/main/docs/qa/census.md)

- [ ] C1 `smoke`
- [ ] C2 `full`
- [ ] C3 `smoke`
- [ ] C4 `full`
- [ ] C5 `full`
- [ ] C6 `full`
- [ ] C7 `smoke`
- [ ] C8 `full`
- [ ] C9 `full`
- [ ] C10 `full`
- [ ] C11 `full`
- [ ] C12 `full`

### [voting.md](../blob/main/docs/qa/voting.md)

- [ ] V1 `smoke`
- [ ] V2 `smoke`
- [ ] V3 `full`
- [ ] V4 `full`
- [ ] V5 `full`
- [ ] V6 `full`
- [ ] V7 `full`
- [ ] V8 `full`
- [ ] V9 `full`
- [ ] V10 `full`
- [ ] V11 `full`
- [ ] V12 `full`
- [ ] V13 `full`
- [ ] V14 `full`

### [open-questions.md](../blob/main/docs/qa/open-questions.md)

- [ ] Q1 `full`
- [ ] Q2 `full`
- [ ] Q3 `full`
- [ ] Q4 `full`
- [ ] Q5 `full`
- [ ] Q6 `full`
- [ ] Q7 `full`
- [ ] Q8 `full`
- [ ] Q9 `full`

### [voter-codes.md](../blob/main/docs/qa/voter-codes.md)

- [ ] O1 `full`
- [ ] O2 `full`
- [ ] O3 `full`
- [ ] O4 `full`
- [ ] O5 `full`
- [ ] O6 `full`
- [ ] O7 `full`
- [ ] O8 `full`
- [ ] O9 `full`

### [payg.md](../blob/main/docs/qa/payg.md)

- [ ] P1 `full`
- [ ] P2 `smoke`
- [ ] P3 `smoke`
- [ ] P4 `full`
- [ ] P5 `full`
- [ ] P6 `full`
- [ ] P7 `full`
- [ ] P8 `full`
- [ ] P9 `full`
- [ ] P10 `full`
- [ ] P11 `full`

### [oauth.md](../blob/main/docs/qa/oauth.md)

- [ ] G0 `smoke`
- [ ] G1 `full`
- [ ] G2 `full`
- [ ] G3 `full`
- [ ] G4 `full`
- [ ] G5 `full`
- [ ] G6 `full`
- [ ] G7 `smoke`
- [ ] G8 `full`
- [ ] G9 `full`
- [ ] G10 `smoke`
- [ ] G11 `full`
- [ ] G12 `full`
- [ ] G13 `smoke`

### [explorer.md](../blob/main/docs/qa/explorer.md)

- [ ] E1 `smoke`
- [ ] E2 `smoke`

## Bugs opened

<!-- One issue per failure, in the repository that owns it: - [ ] #N (case ID): title -->

## Cleanup

- [ ] QA accounts, invitations, members and votes made for the run removed (on LTS: every one, plus real payments
      refunded)

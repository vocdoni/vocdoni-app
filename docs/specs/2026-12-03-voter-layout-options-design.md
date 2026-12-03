# Voter layout options: design

Status: draft   Class: architectural (new persisted question metadata, voter ballot flow)
Owner decisions so far (2026-12-03):
- "Question by question" and "Open the questions yourself" become independent switches.
- "Question by question" off on a vote that does not start paused: every question on one screen, one submit.
- A third switch, "Show every question", decides whether questions that cannot be answered now are visible.
  It applies to both layouts of a paused vote. Default on.
- All three switches sit behind the `QUESTION_BY_QUESTION` env flag.
- "Question by question" defaults to off.
- The three switches live in one grouped card above the question list.
- On the single screen, closed, canceled and already voted questions stay visible, disabled, with their state.
- After a submit the same screen updates live: newly opened questions turn active, sent ones show as voted.

## Problem

The create form nests the layout switch under the start-paused switch
(`src/components/Process/Create/MainContent/index.tsx:118-136`): the layout exists only for paused votes, and
`metadata.voterLayout` is written only then (`src/components/Process/Create/index.tsx:602`). A vote that does not
start paused always steps one question per screen, then a review, then one submit (`QuestionScreen`,
`voter-flow.ts:779-784`). Organizers cannot pick a single-screen ballot for a regular vote, and voters of a paused
vote only ever see the questions currently open.

## Goals

1. An organizer picks the voter layout (one per screen or all on one screen) for every vote, paused or not.
2. An organizer of a paused vote picks whether voters see every question or only the ones open now.
3. Votes created before this change look exactly as they do today.

## Non-goals

- No backend or SDK change: everything rides on question `metadata` and the existing `initialStatus: 'PAUSED'`.
- No change to how answers are encrypted, signed or cast (per-question elections, the SDK cast path).
- No organizer dashboard controls change (open, pause, close questions).

## Current state

- Form fields `startPaused`, `oneByOne` (`src/components/Process/Create/common.ts:62-73`), defaults false
  (`common.ts:104-105`). `StartPausedSwitch` hidden unless `QUESTION_BY_QUESTION`; `OneByOneSwitch` only with
  `startPaused` (`MainContent/index.tsx:88-136`).
- Metadata: `voterLayout: 'oneByOne' | 'together'` on every question; read by `voterLayoutChoice` and
  `showsOpenSetTogether`, which requires `isQuestionByQuestion` (`src/utils/voter-layout.ts:24-34`).
- Draft restore and clone: `draft-mapping.ts:71-73`, `Dashboard/use-clone-as-draft.ts:53`.
- Voter: `VoterFlowProvider.tsx:249-315` builds `room` from `roomNeeded(...) || togetherSet`, excluding a whole-vote
  pause of a non-paused vote (`classicPause`). `together` turns off stepped navigation and shows `RoomSetScreen`
  (open set only). A non-paused vote never gets a room.
- Room agenda: `RoomRail` lists every question with its state (titles of waiting questions are shown).
- Organizer summary line "How they are voted": `Dashboard/VoteBallot.tsx:66-74`.

## Design

### Form

One card (a shared component or recipe variant, not inline look props) above the questions, rendered only when
`QUESTION_BY_QUESTION` is on, or when a restored draft already carries a non-default value (shown disabled, as
`StartPausedSwitch` does today). Inside, in order:

| Field | Label (en) | Visible | Default |
|---|---|---|---|
| `oneByOne` | Question by question | always (in the card) | `false` |
| `startPaused` | Open the questions yourself | always (in the card) | `false` |
| `showAllQuestions` (new) | Show every question | only when `startPaused` | `true` |

Hints are rewritten so each describes its own effect only. Copy follows `BRAND.md`, sentence case, translated in every
locale.

### Persisted metadata

Merged into every question's `metadata` on create, draft save and clone:

- `voterLayout: 'oneByOne' | 'together'`: written whenever the flag is on, paused or not.
- `voterQuestions: 'all' | 'open'` (new key): written only when `startPaused`.

Reading rules (`src/utils/voter-layout.ts`):

- `voterLayout` absent → `oneByOne` (unchanged meaning for every existing vote).
- `voterQuestions` absent → `open` (existing paused votes keep today's behaviour).
- `showsOpenSetTogether` drops its `isQuestionByQuestion` guard; a new `showsAllQuestions(process)` is true only for
  a paused vote with `voterQuestions: 'all'`.
- With the flag off the form writes neither key, so new votes keep the stepped flow.

### Voter page

| Layout | Paused | Show every question | Voter sees |
|---|---|---|---|
| oneByOne | no | n/a | Today: one per screen, review, one submit |
| together | no | n/a | **New:** every question on one screen, one submit (review folded in, like `RoomSetScreen`) |
| oneByOne | yes | off | Today: room, one open question per screen |
| oneByOne | yes | on | **New:** room as today, and the voter can navigate to any question (rail and back/next), disabled ones included, and see its full content (description, options) read-only with its state |
| together | yes | off | Today: the open set on one screen |
| together | yes | on | **New:** every question on one screen. Open ones answerable; to open, paused, closed, canceled and already voted ones disabled with their state. Updates live; one submit casts the open, unsent ones |

A together vote with one question keeps today's single-question screen. A whole-vote pause of a non-paused vote keeps
its classic paused screens.

### Organizer summary

"How they are voted" (`VoteBallot.tsx`) gets one line per row of the table above, in every locale.

### Alternatives considered

| Option | Why not |
|---|---|
| Reuse `voterLayout` only, no new key | Cannot express "show every question" without changing what existing paused votes show |
| A new process-level field | Needs a backend change; question metadata already carries the layout |
| Hide not-open questions from the rail when "Show every question" is off | Changes existing votes; out of scope |

## Compatibility and rollout

- Existing votes: no `voterLayout` → one per screen; no `voterQuestions` → open only. No visible change.
- Existing paused votes with `voterLayout: 'together'` keep the open-set screen.
- Old app builds reading a new non-paused `together` vote ignore the key (their `showsOpenSetTogether` requires
  paused) and show the stepped flow: acceptable, both are valid ballots of the same questions.
- Rollback: revert the PR; votes created meanwhile degrade as in the previous point.

## Failure modes and security

- Metadata is creator-controlled and untrusted on read: unknown values fall back to the defaults above.
- Disabled questions must never be submitted: the cast path still only sends questions the flow marks open
  (`roomFormSet`), and the SDK refuses a closed question anyway.
- Live updates: a question that closes while the voter is answering it moves to disabled; an unsent answer to it is
  dropped with the existing late-cast notice, never sent.

## Acceptance criteria

- [ ] AC1: the form renders the card with the three switches per the Form table; `showAllQuestions` only with
  `startPaused` (`MainContent/index.test.tsx`).
- [ ] AC2: create, draft save, draft restore and clone round-trip both keys (`draft-mapping.test.ts`,
  `use-clone-as-draft.test.ts`, `Create/index.test.tsx`).
- [ ] AC3: flag off writes no new metadata (`Create/index.test.tsx`).
- [ ] AC4: each row of the Voter page table renders the described screen (`VoterFlowProvider.room.test.tsx`,
  `VoterPage*.test.tsx`).
- [ ] AC5: disabled questions are never part of a cast (`voter-flow.test.ts`).
- [ ] AC6: votes without the new keys render exactly as before (existing voter tests unchanged and green).
- [ ] AC7: `pnpm lint`, `pnpm test`, `pnpm translations` clean; style baseline not raised; UI snapshot light and dark.

## Constraints

- `AGENTS.md` UI rules (tokens, shared components, no raw values), `DESIGN.md`, `BRAND.md`.
- Every string through `t(…)`, translated in every locale.
- Conventional commits, never signed (`git -c commit.gpgsign=false`), no AI trailers.

## Open questions

None. Resolved 2026-12-03: with "Show every question" on, the voter navigates to every question, disabled ones
included, and sees its full content (description, options) read-only.

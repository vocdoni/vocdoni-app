# Voter layout options: design

Status: audited (2026-12-03)   Class: architectural (new persisted question metadata, voter ballot flow)
Owner decisions so far (2026-12-03):
- "Question by question" and "Open the questions yourself" become independent switches.
- "Question by question" off on a vote that does not start paused: every question on one screen.
- A third switch, "Show every question", decides whether questions that cannot be answered now are visible. It applies
  to both layouts of a paused vote. Default on.
- All three switches sit behind the `QUESTION_BY_QUESTION` env flag (on unless set to `false`/`0`).
- "Question by question" defaults to off, knowing that every new regular vote of two or more questions then becomes a
  single-screen vote unless the organizer turns it on.
- The three switches live in one grouped card above the question list.
- On the single screen, closed, canceled and already voted questions stay visible, disabled, with their state.
- After a submit the same screen updates live: newly opened questions turn active, sent ones show as voted.
- With "Show every question" on, the voter navigates to every question, disabled ones included, and sees its full
  content (description, options) read-only.
- A non-paused single-screen vote shows the same screen as a paused single-screen vote with "Show every question"
  off (`roomSet`, every question being open), wrapped in the classic welcome and receipt screens.
- A voter reading a disabled question is not moved when another opens; a notice links to it.
- A read-only voted question shows the option chosen in this session; after a reload, only "voted".

## Problem

The create form nests the layout switch under the start-paused switch
(`src/components/Process/Create/MainContent/index.tsx:118-136`): the layout exists only for paused votes, and
`metadata.voterLayout` is written only then (`src/components/Process/Create/index.tsx:602`). A vote that does not
start paused steps one question per screen, then a review, then one submit (`QuestionScreen`,
`voter-flow.ts:779-784`). Organizers cannot pick a single-screen ballot for a regular vote, and voters of a paused
vote only ever see the questions currently open.

## Goals

1. An organizer picks the voter layout (one per screen or all on one screen) for every vote, paused or not.
2. An organizer of a paused vote picks whether voters see every question or only the ones open now.
3. Published votes and saved drafts created before this change look and restore exactly as they do today.

## Non-goals

- No backend or SDK change: everything rides on question `metadata` and the existing `initialStatus: 'PAUSED'`.
- No change to how answers are encrypted, signed or cast (per-question elections, the SDK cast path).
- No organizer dashboard controls change (open, pause, close questions).
- No change to `isLiveRoom` or the polling intervals.

## Current state

- Form fields `startPaused`, `oneByOne` (`src/components/Process/Create/common.ts:67-73`), defaults false
  (`common.ts:104-105`). `StartPausedSwitch` is hidden unless `QUESTION_BY_QUESTION` or the draft is paused;
  `OneByOneSwitch` renders only with `startPaused` (`MainContent/index.tsx:88-136`).
- Metadata: `voterLayout: 'oneByOne' | 'together'` on every question of a vote that starts paused only
  (`Create/index.tsx:602`); read by `voterLayoutChoice` (first valid value wins) and `showsOpenSetTogether`, which
  requires `isQuestionByQuestion` (`src/utils/voter-layout.ts:17-34`).
- Draft restore `draft-mapping.ts:71-73`; clone copies `metadata` verbatim (`draft-mapping.ts:152`) and drops
  `initialStatus` with the flag off (`Dashboard/use-clone-as-draft.ts:53-69`). The draft PUT replaces everything.
- Voter: `VoterFlowProvider.tsx:250-305` builds `room` from `roomNeeded(...) || togetherSet`, excluding a whole-vote
  pause of a non-paused vote (`classicPause`, `:298`). `together` turns off stepped navigation and shows
  `RoomSetScreen` (open set only, keyed by the set). A non-paused vote gets a room only when a question is not open or
  the voter may not vote some of them (`roomNeeded`, `voter-flow.ts:544-547`); with every question open and votable it
  runs the classic flow (welcome, question, review, receipt).
- Room cast: `castQuestion(index)` sends `roomGroup(...)` plus the pressed index if it has closed
  (`VoterFlowProvider.tsx:496-532`); it dispatches `questionCastSucceeded`, never `castSucceeded`, so the room never
  reaches the receipt (`voter-flow.ts:285-316`).
- Room screen precedence: `deriveRoomScreen` (`voter-flow.ts:653-713`), evaluated before the classic rules (`:762`).
- Room agenda: `RoomRail` lists the questions the voter may vote with their state, only from `lg`, and is not a
  navigation (`parts/RoomRail.tsx:44-92`); `StepRailItem.onSelect` exists (`components/ui/StepRail.tsx:17`). Room
  frames have no back/next; `back`/`next` exist only inside a stepped open set (`inForm`).
- Polling: `VOTER_POLL_MS` 30 s for a non-paused vote, `VOTER_QBQ_POLL_MS` 10 s for a paused-start one (`live.ts`).
- Organizer summary line "How they are voted": `Dashboard/VoteBallot.tsx:49,66-74`.

## Design

### Form

One card (a shared component or recipe variant, not inline look props) above the questions, rendered when
`QUESTION_BY_QUESTION` is on. With the flag off it renders, with every switch disabled, only for a restored draft that
starts paused or carries `voterLayout: 'together'`. Inside, in order:

| Field | Label (en) | Visible | Default (new blank form) |
|---|---|---|---|
| `oneByOne` | Question by question | always (in the card) | `false` |
| `startPaused` | Open the questions yourself | always (in the card) | `false` |
| `showAllQuestions` (new) | Show every question | only when `startPaused` | `true` |

Hints are rewritten so each describes its own effect only. The "Show every question" hint says where voters see the
questions, never that they are hidden or secret. Copy follows `BRAND.md`, sentence case, translated in every locale.

### Persisted metadata

Merged into every question's `metadata` on create, draft save and clone.

Writing:

- `voterLayout`: written as `'together'` whenever `oneByOne` is off and (the flag is on or the restored draft already
  carried `'together'`); written as `'oneByOne'` whenever the flag is on and `oneByOne` is on; otherwise not written.
  A new blank form with the flag off writes nothing, and a draft's stored choice survives a flag-off save.
- `voterQuestions: 'all' | 'open'` (new key): written whenever `startPaused` is on, whatever the flag; never otherwise.
- Clone: with the flag off, `voterLayout` and `voterQuestions` are stripped from every question of the copy, as
  `initialStatus` already is. With the flag on, metadata is copied as is.

Reading (`src/utils/voter-layout.ts`):

- Both keys are read the same way: the first question that carries a valid value decides for the whole vote. Any
  other value, or a non-string, reads as absent.
- `voterLayout` absent → `oneByOne`.
- `voterQuestions` absent → `open`.
- `showsOpenSetTogether` drops its `isQuestionByQuestion` guard. A new `showsAllQuestions(process)` is true only for a
  paused-start vote whose `voterQuestions` is `'all'`.

Restoring the form (`votingProcessToForm`, for a draft and for a clone opened in the wizard):

- `oneByOne = voterLayoutChoice(questions) !== 'together'`, paused or not. A draft without the key restores on, as
  its voters would have seen it; only a new blank form starts off.
- `showAllQuestions = isQuestionByQuestion(process) ? voterQuestions === 'all' : true`. A paused draft without the key
  restores off (today's behaviour); a non-paused one holds the default, so the switch reads on when it appears.

### Voter page

| # | Layout | Paused | Show every question | Voter sees |
|---|---|---|---|---|
| 1 | oneByOne | no | n/a | Today: one per screen, review, one submit, receipt |
| 2 | together | no | n/a | **New:** welcome, then `roomSet` (today's row 5 screen; every question is open), then the classic receipt once every votable question is on chain |
| 3 | oneByOne | yes | off | Today: room, one open question per screen |
| 4 | oneByOne | yes | on | **New:** room as today, plus `roomRead` browsing of every votable question |
| 5 | together | yes | off | Today: the open set on one screen (`roomSet`, unchanged) |
| 6 | together | yes | on | **New:** `roomAll` |

A together vote with one question (not counting canceled ones) keeps today's screens: classic when it did not start
paused, the single room question when it did. A whole-vote pause of a non-paused vote keeps its classic paused
screens (`classicPause`), and on resume returns to `roomSet` with the answers kept.

**Row 2 (non-paused, together).** It runs in the room through `togetherSet` (the guard drop above), so its question
screen is `roomSet`, unchanged, exactly as row 5 shows it. Around it:

- The classic `welcome` screen comes first, as for a classic vote.
- Once every votable question of the vote is on chain, the classic `receipt` screen shows instead of the room's voted
  frame.
- If a question closes or the voter is ineligible for some, the room behaves as it does for row 5 today.

**The all-questions screen (`roomAll`, row 6).**

- It lists every question this voter may vote (`isRoomEligible`), in agenda order, each with its state. The
  answerable ones are exactly `roomGroup(room.questions)`; every other one renders disabled with its state line
  (to open, paused, closed, canceled, voted).
- Precedence: for an identified voter, while the vote is not over, `roomAll` replaces `roomSet`, `roomQuestion`,
  `roomVoted`, `roomSkipped`, `roomOpen`, `roomMissed`, `roomClosedVoted`, `roomNone` and `roomNotStarted`.
  Everything decided before the room in `deriveVoterScreen` (canceled, upcoming, over, results, identification, not
  eligible) is unchanged. A whole-vote pause of a paused-start vote shows `roomAll` with every question disabled and
  the paused notice.
- It has no skip and no park: no "do not vote these questions" and no "Enrere".
- The submit is enabled when `roomGroup` is non-empty and every member is answered. With nothing answerable it is
  disabled and its note says so.
- The screen's React key is constant for the vote: a question opening, closing or being cast never remounts it nor
  moves the focus. State changes are announced through one polite live region.

**Browsing (`roomRead`, row 4).** A new screen kind shows one question read-only: title, description, options
disabled, its state line.

- Reach: the rail rows become links (`StepRailItem.onSelect`) from `lg`; on every width, `roomRead` and the room's
  question frames carry "Previous question" and "Next question" over the questions the voter may vote.
- Questions this voter may not vote are not listed and not reachable, as in the rail today.
- Selecting an open, uncast question shows today's answerable frame for it, not `roomRead`.
- While the voter is on `roomRead`, a question opening does not move them; the screen shows a notice with a link to
  the open question.
- A voted question ticks the option(s) this voter's landed cast chose while the session holds it (a ranked question
  says "You voted: X" instead); voted from another device says so; after a reload, only "voted".

### Organizer summary

"How they are voted" (`VoteBallot.tsx:66-74`) reads the layout first, then the mode: six values, one per row of the
table. The three existing keys (`votes.ballot.mode.all`, `.by_question`, `.by_question_together`) keep their key for
rows 1, 3 and 5 and are reworded only if a new line would otherwise read the same. The count wording at `:49` keeps
applying to paused votes only.

### Alternatives considered

| Option | Why not |
|---|---|
| Reuse `voterLayout` only, no new key | Cannot express "show every question" without changing what existing paused votes show |
| A new process-level field | Needs a backend change; question metadata already carries the layout |
| Extend `RoomSetScreen` for row 6 | It takes the answerable set only, gates on every member and remounts on set change; row 5 must stay as is |
| Row 2 on the classic cast path | Cannot show a closed question disabled nor update after a submit |
| Hide not-open questions from the rail when "Show every question" is off | Changes existing votes; out of scope |

## Compatibility and rollout

- Existing published votes: no `voterLayout` → one per screen; no `voterQuestions` → open only. No visible change.
- Existing paused votes with `voterLayout: 'together'` keep the open-set screen.
- Existing drafts restore as their voters would have seen them (§Restoring the form).
- New votes: the flag is on by default and "Question by question" defaults to off, so a new regular vote of two or
  more questions is a single-screen vote unless its organizer turns the switch on. Single-question votes are
  unaffected.
- Old app builds reading a new non-paused `together` vote ignore the key (their reader requires paused) and show the
  stepped flow; both are valid ballots of the same questions.
- `e2e/`: the all-at-once journey (`voter-journey-all-at-once.e2e.ts`, `helpers/flows.ts`) turns "Question by
  question" on to keep covering the stepped flow, and one journey covers the single-screen ballot. `README.md` and
  `e2e/README.md` describe the flag as governing the three switches.
- Rollback: revert the PR; votes created meanwhile degrade as described for old builds.

## Failure modes and security

- Metadata is creator-controlled and untrusted on read: unknown values fall back to the defaults above. A hostile
  value can pick a layout, nothing else.
- "Show every question" is a layout choice, not a confidentiality control: every question and its options are in the
  public process read, and the agenda lists every title either way.
- Disabled questions are never submitted (`roomAll`). The submit of `roomAll` calls `castQuestion` with the first index of
  `roomGroup(room.questions)`, read when pressed, never with a fixed list position; with an empty group it does
  nothing. From `roomAll` the cast set is exactly `roomGroup`: the "question pressed on that has closed" extension of
  `castQuestion` does not apply. The chain refuses a closed question regardless; that is the backstop, not the rule.
- Live updates: a question that closes while the voter is answering turns disabled in place and reads "closed, you
  did not vote it" (the `closedMissed` note); its unsent answer is never sent (it stays in the flow's memory and shows again if the question reopens). The
  late-cast notice stays what it is: only for a cast that was sent and refused after the close. Updates never remount
  the screen. A non-paused together vote (row 2, `roomSet`) polls at `VOTER_POLL_MS` (30 s), a paused-start one at `VOTER_QBQ_POLL_MS`
  (10 s).
- SSR: the layout readers depend on metadata only; an unidentified voter's first frame is `identify`, so no new
  hydration mismatch.

## Acceptance criteria

- [ ] AC1: the form renders the card with the three switches per the Form table; `showAllQuestions` only with
  `startPaused`; flag-off rendering per §Form (`MainContent/index.test.tsx`).
- [ ] AC2: create, draft save, draft restore and clone round-trip both keys (`draft-mapping.test.ts`,
  `use-clone-as-draft.test.ts`, `Create/index.test.tsx`).
- [ ] AC3: with the flag off, a new form writes neither key; a restored draft keeps the keys it had; a clone carries
  neither (`Create/index.test.tsx`, `use-clone-as-draft.test.ts`).
- [ ] AC4: each row of the Voter page table yields its screen kind: rows 1, 3, 5 the kinds they yield today (unchanged
  tests); row 2 `welcome` → `roomSet` → `receipt`; row 6 `roomAll`; row 4 `roomRead` for a disabled question
  (`voter-flow.test.ts`, `VoterFlowProvider.room.test.tsx`, `VoterPage.room.test.tsx`).
- [ ] AC5: on `roomAll`, with an answer held for a question that is to open, closed, paused or already voted, the
  values passed to the SDK's `vote()` hold only the keys of `roomGroup` (`VoterFlowProvider.room.test.tsx`, asserting
  the mock's arguments), including when question 1 is the disabled one.
- [ ] AC6: votes without the new keys render exactly as before (existing voter tests unchanged and green).
- [ ] AC7: `pnpm lint`, `pnpm test`, `pnpm translations` clean; style baseline not raised; UI snapshot light and dark.
- [ ] AC8: `pnpm test:e2e:stack` green, with one journey per layout of a non-paused vote.
- [ ] AC9: `voterLayout` or `voterQuestions` holding any other value, or a non-string, reads as absent; the first
  question with a valid value decides (`utils/voter-layout.test.ts`).
- [ ] AC10: a non-paused together vote paused as a whole shows the classic paused screen, and `roomSet` with its
  answers on resume; a together vote with one question shows neither `roomSet` nor `roomAll` (`VoterFlowProvider.room.test.tsx`).
- [ ] AC11: on `roomAll`, a question that closes in a refetch turns disabled without remounting the screen, and the
  submit sends the remaining open ones only (`VoterFlowProvider.room.test.tsx`).
- [ ] AC12: "How they are voted" shows the line of each of the six rows (`VoteBallot.test.tsx`).
- [ ] AC13: a draft without the keys restores `oneByOne` on; a non-paused draft restores `showAllQuestions` on; a
  paused draft without `voterQuestions` restores it off (`draft-mapping.test.ts`).
- [ ] AC14: on `roomRead`, a question opening does not change the screen and shows the notice; a voted question shows
  the session's chosen option, and "voted" only after the session forgets it (`VoterFlowProvider.room.test.tsx`).

## Constraints

- `AGENTS.md` UI rules (tokens, shared components, no raw values), `DESIGN.md`, `BRAND.md`.
- Every string through `t(…)`, translated in every locale.
- Conventional commits, never signed (`git -c commit.gpgsign=false`), no AI trailers.

## Open questions

None.

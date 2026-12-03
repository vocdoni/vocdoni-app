# Voter layout options: implementation plan

Spec: docs/specs/2026-12-03-voter-layout-options-design.md
Class: architectural
Repos and branches: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available → feature/question-by-question-always-available (base 3cc11047)

Every task below was implemented and run in a scratch worktree of the base (`~/.cache/vocdoni-app/scratch/voter-layout-options`).
Each task's diff is its patch, `.delivery/2026-12-03-voter-layout-options/patches/task-<N>.patch` (`git am` applies the
eight in order on 3cc11047 and reproduces the scratch tree exactly). The code blocks below are those patches split into
the test part (Step 1) and the implementation part (Step 2); when in doubt, the patch file is authoritative.

## Deviations from spec

1. **Row 2, a voter back later.** The spec puts the classic receipt after a non-paused together vote "once every
   votable question is on chain". The classic receipt is reached only through this session's cast (`castDone`,
   `src/components/Process/voter/voter-flow.ts` `deriveVoterScreen`, "if (local.castDone && !local.viewResults) return
   { kind: 'receipt' }"); a classic voter who comes back after voting gets `alreadyVoted`. Row 2 does the same: the cast
   that lands the last votable question dispatches `castSucceeded` (receipt), and a voter who identifies again with
   every votable question on chain gets `alreadyVoted` (`voter-flow.ts:675-680` after Task 4), not `roomVoted`.
2. **`roomAll` keeps its screen while a cast is sent.** The spec says the screen is never remounted when a question is
   cast, and lists what stays decided before the room (canceled, upcoming, over, results, identification, not
   eligible). `sending` is also decided before the room today (`voter-flow.ts:758` after Task 5), and would unmount
   `roomAll` for every cast. With `allQuestions` the flow skips `sending`; the cast button shows its loading state.
3. **"Discarded from the form values".** An answer held for a question that closes is never sent: `castGroup` sends
   exactly `roomGroup` (`VoterFlowProvider.tsx:502-506`, `:709-712` after Task 6). The answer stays in the flow's memory
   (`state.answers`), as every room answer does; it is not deleted, so it shows again if the organiser reopens that
   question. Deleting it would need a new reducer action for no visible gain.
4. **A voted question names the session's answer in a line, not by ticking the option.** `QuestionReadOnly` renders
   the options disabled and unselected, and under them "You voted: <answer>" (`voter.room.you_voted`), built by the
   existing `describeAnswer` from `state.sent`. One rule for every ballot type, ranked included (a ranked answer is an
   ordering, which a ticked option cannot show).
5. **Previous and next on every room frame of row 4.** The spec puts them on `roomRead` and "the room's question
   frames". `RoomBrowse` renders under every room frame of a row-4 vote (`VoterView.tsx:231` after Task 6), because a
   phone voter on `roomNone` or `roomVoted` has no rail and would otherwise have no way to browse.
6. **Test locations.** AC4 names `VoterPage.room.test.tsx`; five of its tests (and two of `VoterPage.test.tsx`) already
   fail at 3cc11047 with "React state update outside act(...)" (pre-existing, unrelated: same 7 failures on the base).
   The row tests went into `VoterFlowProvider.room.test.tsx`, `voter-flow.test.ts` and new screen tests instead. AC2 and
   AC3 name `Create/index.test.tsx`; the request builder they test (`useFormToVotingProcessRequest`) is covered in
   `Create/start-paused.test.tsx`, where its layout tests already lived; `index.test.tsx` only gains the new field.
7. **e2e default.** The spec turns "Question by question" on for the all-at-once journey. Every multi-question spec
   steps through `fillBallot`, so the create helper turns it on by default (`e2e/helpers/flows.ts:292`) and the new
   single-screen journey passes `oneByOne: false`. Side effect: `question-by-question-voting.e2e.ts` used to create a
   paused together vote (the switch defaulted off under "Open the questions yourself") and now creates a paused
   one-per-screen vote that shows every question (row 4). It opens one question at a time, so its frames are the same;
   row 4 adds the previous/next buttons outside the screen it scopes its locators to.

## Global Constraints
- Commits: Conventional Commits, never signed: always `git -c commit.gpgsign=false commit ...`; no AI attribution or Co-Authored-By trailers. Never push; commit with explicit paths only.
- A new file is untracked: `git add <new paths>` first, then `git -c commit.gpgsign=false commit -m "<msg>" -- <paths>`.
- Build output and scratch files under `~/.cache/vocdoni-app/`, never `/tmp`.
- Toolchain: `pnpm install --frozen-lockfile` (no lockfile change). `pnpm lint` is `tsc && tsc -p e2e && prettier --check src e2e && knip`; when a shell wrapper rewrites `pnpm lint`, run those four commands directly. `npx vitest run <paths>` for targeted tests.
- UI rules (AGENTS.md, DESIGN.md, `docs/ui-guidelines.md`): a component picks a role (semantic token, text style, recipe variant, shared component) and never carries a raw value (no hex, named colour, palette step, px size, px spacing, px radius, numeric weight, no colour-mode logic). Reuse `src/components/ui/` and the existing variants; look props on `Box`/`Flex`/`Stack` are a missing variant; layout stays inline. Never raise `src/theme/style-inventory.baseline.json` (nor the UI snapshot's stress or a11y baselines).
- Copy: every user-facing string through `t(…)`, sentence case, no em dash, the terms of `BRAND.md`. After adding or changing keys run `pnpm translations` and translate every new or reworded key in every locale under `src/i18n/locales/` (ca, de, el, es, eu, fr, it, pt, pt-br), following `src/i18n/contexts/<locale>.md`; `pnpm translations` does not rewrite an existing English value, so a reworded key is edited by hand in `en` too. `src/i18n/locales/index.test.ts` must pass.
- Code comments follow the comments skill: 1-3 lines, the why, no history.
- SDK: `@vocdoni/*` packages unchanged; question `metadata` only, no backend or SDK change; answers are cast through the existing `castQuestion` / SDK `vote()` path.
- Votes without the new keys (`voterLayout`, `voterQuestions`) must render exactly as before: rows 1, 3 and 5 of the spec's voter table keep their screens, and their existing tests stay green unchanged (the one existing test that asserted the old row-2 behaviour, "a vote that did not start paused keeps the stepped set", is replaced in Task 4 because the spec changes that row).
- Known pre-existing failures: at 3cc11047, 7 tests fail with "React state update outside act(...)" (5 in `VoterPage.room.test.tsx`, 2 in `VoterPage.test.tsx`). They are not this work's; no task may add to them.

## Review Focus
- The cast set of `roomAll` is exactly `roomGroup`, read when pressed: `src/components/Process/voter/VoterFlowProvider.tsx:502-506` (`exact`) and `:709-712` (`castGroup`); AC5 and AC11 in `VoterFlowProvider.room.test.tsx` assert the values handed to the SDK's `vote()`.
- Row 2 receipt: `VoterFlowProvider.tsx:575-581` dispatches `castSucceeded` only for a together vote that did not start paused (`togetherClassic`, `:301`) once nothing votable is left uncast; `voter-flow.ts:675-680` (welcome first, `alreadyVoted` for a voter back later).
- Screen precedence: `voter-flow.ts:670` (`roomAll` first in the room), `:671-674` (`roomRead`), `:758` (`sending` skipped for `roomAll`, deviation 2).
- `roomAll` never remounts: `VoterView.tsx:125-126` renders it with no key and the provider's `screenKey` is the bare kind.
- Facts: `VoterFlowProvider.tsx:308` (`allQuestions` needs `togetherSet`, so one question keeps today's screens) and `:310` (`browsable`).
- Readers: `src/utils/voter-layout.ts:26-49` (first valid value wins, anything else absent; `showsOpenSetTogether` without the paused guard; `showsAllQuestions` paused only).
- Write rules: `src/components/Process/Create/index.tsx:589-607` (layout with the flag on, or a restored together draft with the flag off; `voterQuestions` whenever paused). Restore: `draft-mapping.ts:74-77`. Clone strip with the flag off: `Dashboard/use-clone-as-draft.ts:60`.
- The card: `Create/MainContent/index.tsx:100` (flag-off rendering) and the `Card variant='section'` it uses (no new recipe, no look props).
- `QuestionReadOnly` (new, `voter/parts/QuestionReadOnly.tsx`) renders the SDK's `QuestionChoice` slot with `disabled`, never `ElectionQuestion`, so a disabled question registers no form field.

## Task order and parallelism
| Task | Depends on | Repo/files | May run in parallel with |
|---|---|---|---|
| 1 Readers and writers of the layout keys | none | `src/utils/voter-layout.ts` (+test) | none |
| 2 Form fields, write rules, restore, clone | 1 | `Create/common.ts`, `Create/draft-mapping.ts`, `Create/index.tsx`, `Dashboard/use-clone-as-draft.ts`, `utils/voter-layout.ts` (+tests) | none |
| 3 The grouped card | 2 | `Create/MainContent/index.tsx` (+test), locales | none |
| 4 Row 2: a together vote that did not start paused | 2 (same `voter-layout.ts`) | `utils/voter-layout.ts`, `voter/voter-flow.ts`, `voter/VoterFlowProvider.tsx` (+tests) | none |
| 5 Row 6: `roomAll` | 4 | voter flow, provider, view, room, new screen and part, locales | none |
| 6 Row 4: `roomRead` browsing | 5 | voter flow, provider, view, room, rail, new screen and part, locales | none |
| 7 Organizer summary | 6 (locales) | `Dashboard/VoteBallot.tsx` (+test), locales | none |
| 8 e2e and docs | 3 | `e2e/helpers/flows.ts`, two journeys, `README.md`, `e2e/README.md` | none |

Run them in order 1 to 8: the patches stack (shared files and locale files), so nothing runs in parallel.

## Tasks

### Task 1: Readers and writers of the layout keys
Model: fast   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/utils/voter-layout.ts, src/utils/voter-layout.test.ts
Goal: AC9: `voterQuestionsChoice`, `showsAllQuestions`, `voterQuestionsMetadata`; both keys read the same way (first valid value wins, anything else absent). `showsOpenSetTogether` keeps its paused guard until Task 4.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-1.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/utils/voter-layout.test.ts b/src/utils/voter-layout.test.ts
index c9ea4947..67132bb3 100644
--- a/src/utils/voter-layout.test.ts
+++ b/src/utils/voter-layout.test.ts
@@ -1,5 +1,12 @@
 import type { VotingProcessResponse } from '@vocdoni/api-types'
-import { showsOpenSetTogether, voterLayoutChoice, voterLayoutMetadata } from './voter-layout'
+import {
+  showsAllQuestions,
+  showsOpenSetTogether,
+  voterLayoutChoice,
+  voterLayoutMetadata,
+  voterQuestionsChoice,
+  voterQuestionsMetadata,
+} from './voter-layout'
 
 const q = (voterLayout?: unknown) => ({ metadata: voterLayout === undefined ? { choices: [] } : { voterLayout } })
 
@@ -26,6 +33,32 @@ describe('voter layout', () => {
     expect(showsOpenSetTogether(undefined)).toBe(false)
   })
 
+  it('reads the first valid questions choice and ignores unknown values or non-strings', () => {
+    const v = (voterQuestions?: unknown) => ({ metadata: voterQuestions === undefined ? {} : { voterQuestions } })
+    expect(voterQuestionsChoice([v('all')])).toBe('all')
+    expect(voterQuestionsChoice([v('open')])).toBe('open')
+    expect(voterQuestionsChoice([v('every'), v(1), v(true), v('all')])).toBe('all')
+    expect(voterQuestionsChoice([v(), v('open'), v('all')])).toBe('open')
+    expect(voterQuestionsChoice([v(['all'])])).toBeNull()
+    expect(voterQuestionsChoice([v()])).toBeNull()
+    expect(voterQuestionsChoice(undefined)).toBeNull()
+    expect(voterLayoutChoice([q(1), q({ together: true })])).toBeNull()
+  })
+
+  it('shows every question only on a paused vote whose questions say all', () => {
+    const v = (voterQuestions?: string) => ({ metadata: voterQuestions ? { voterQuestions } : {} })
+    expect(showsAllQuestions(process([v('all')], 'PAUSED'))).toBe(true)
+    expect(showsAllQuestions(process([v('all')]))).toBe(false)
+    expect(showsAllQuestions(process([v('open')], 'PAUSED'))).toBe(false)
+    expect(showsAllQuestions(process([v()], 'PAUSED'))).toBe(false)
+    expect(showsAllQuestions(null)).toBe(false)
+  })
+
+  it('writes the questions choice to every question', () => {
+    expect(voterQuestionsMetadata(true)).toEqual({ voterQuestions: 'all' })
+    expect(voterQuestionsMetadata(false)).toEqual({ voterQuestions: 'open' })
+  })
+
   it('writes the layout choice to every question', () => {
     expect(voterLayoutMetadata(true)).toEqual({ voterLayout: 'oneByOne' })
     expect(voterLayoutMetadata(false)).toEqual({ voterLayout: 'together' })
```
Run: `npx vitest run src/utils/voter-layout.test.ts`
Expected: `TypeError: voterQuestionsChoice is not a function` (also `showsAllQuestions`, `voterQuestionsMetadata`); `Tests  3 failed | 3 passed (6)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/utils/voter-layout.ts b/src/utils/voter-layout.ts
index 60cabd3e..b8ac77d8 100644
--- a/src/utils/voter-layout.ts
+++ b/src/utils/voter-layout.ts
@@ -10,25 +10,52 @@ const VOTER_LAYOUT_KEY = 'voterLayout'
 const ONE_BY_ONE = 'oneByOne'
 const TOGETHER = 'together'
 
+/**
+ * Which questions the voters of a paused vote see: every one (`all`) or the ones open now (`open`). Stored on every
+ * question under `metadata.voterQuestions`; a vote without it shows the open ones.
+ */
+const VOTER_QUESTIONS_KEY = 'voterQuestions'
+const ALL = 'all'
+const OPEN = 'open'
+
 export type VoterLayoutChoice = typeof ONE_BY_ONE | typeof TOGETHER
+export type VoterQuestionsChoice = typeof ALL | typeof OPEN
 
 type WithMetadata = { metadata?: Record<string, unknown> | null } | null | undefined
 
-const choiceOf = (question: WithMetadata): VoterLayoutChoice | null => {
-  const value = question?.metadata?.[VOTER_LAYOUT_KEY]
-  if (value === ONE_BY_ONE || value === TOGETHER) return value
-  return null
-}
+// The first question that carries a valid value decides for the whole vote; any other value reads as absent.
+const firstChoice = <T extends string>(
+  questions: readonly WithMetadata[] | null | undefined,
+  key: string,
+  valid: readonly T[]
+): T | null =>
+  (questions ?? [])
+    .map((question) => question?.metadata?.[key])
+    .find((value): value is T => (valid as readonly unknown[]).includes(value)) ?? null
 
 /** The creator's layout choice, from the first question that carries a valid one; null when none does. */
 export const voterLayoutChoice = (questions: readonly WithMetadata[] | null | undefined): VoterLayoutChoice | null =>
-  (questions ?? []).map(choiceOf).find((choice) => choice !== null) ?? null
+  firstChoice(questions, VOTER_LAYOUT_KEY, [ONE_BY_ONE, TOGETHER])
+
+/** The creator's questions choice, from the first question that carries a valid one; null when none does. */
+export const voterQuestionsChoice = (
+  questions: readonly WithMetadata[] | null | undefined
+): VoterQuestionsChoice | null => firstChoice(questions, VOTER_QUESTIONS_KEY, [ALL, OPEN])
 
 /** The vote is paused and its voters see the open set of questions together on one screen. */
 export const showsOpenSetTogether = (process: VotingProcessResponse | null | undefined): boolean =>
   isQuestionByQuestion(process) && voterLayoutChoice(process?.questions) === TOGETHER
 
-/** The metadata entry merged into every question of a new paused vote. */
+/** The vote is paused and its voters see every question, not only the open ones. */
+export const showsAllQuestions = (process: VotingProcessResponse | null | undefined): boolean =>
+  isQuestionByQuestion(process) && voterQuestionsChoice(process?.questions) === ALL
+
+/** The metadata entry merged into every question for the layout choice. */
 export const voterLayoutMetadata = (oneByOne: boolean): Record<string, unknown> => ({
   [VOTER_LAYOUT_KEY]: oneByOne ? ONE_BY_ONE : TOGETHER,
 })
+
+/** The metadata entry merged into every question of a paused vote for the questions choice. */
+export const voterQuestionsMetadata = (all: boolean): Record<string, unknown> => ({
+  [VOTER_QUESTIONS_KEY]: all ? ALL : OPEN,
+})
```
Run: `npx vitest run src/utils/voter-layout.test.ts`
Expected: `Tests  6 passed (6)`

Step 3: commit
`git -c commit.gpgsign=false commit -m "feat(voter): read and write the voterQuestions choice" -- src/utils/voter-layout.ts src/utils/voter-layout.test.ts`

Interfaces this task provides to later tasks: `voterQuestionsChoice(questions)`, `showsAllQuestions(process)`, `voterQuestionsMetadata(all: boolean)`, types `VoterQuestionsChoice`.

### Task 2: Form fields, write rules, draft restore and clone
Model: standard   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/components/Process/Create/common.ts, Create/draft-mapping.ts (+test), Create/index.tsx, Create/index.test.tsx, Create/start-paused.test.tsx, Dashboard/use-clone-as-draft.ts (+test), src/utils/voter-layout.ts
Goal: AC2, AC3, AC13: `showAllQuestions` (default on) and `draftTogether` form fields; `voterLayout` written whenever the flag is on (or a restored together draft with the flag off), `voterQuestions` whenever paused; restore per the spec; a flag-off clone carries neither key.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-2.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/Create/draft-mapping.test.ts b/src/components/Process/Create/draft-mapping.test.ts
index da7a1f97..6900916e 100644
--- a/src/components/Process/Create/draft-mapping.test.ts
+++ b/src/components/Process/Create/draft-mapping.test.ts
@@ -80,22 +80,46 @@ describe('votingProcessToForm', () => {
     const withLayout = (voterLayout?: string) =>
       question([{ title: 'Option 1' }], { id: 'q1', metadata: voterLayout ? { voterLayout } : undefined })
 
-    it('reads on for a paused vote that predates the choice', () => {
+    it('reads on for a vote that predates the choice, paused or not', () => {
       expect(
         votingProcessToForm(process({ initialStatus: 'PAUSED', questions: [withLayout()] } as never)).oneByOne
       ).toBe(true)
+      expect(votingProcessToForm(process({ questions: [withLayout()] })).oneByOne).toBe(true)
     })
 
-    it('reads off when the questions say together, and on when they say one by one', () => {
+    it('reads off when the questions say together, and on when they say one by one, paused or not', () => {
       const together = process({ initialStatus: 'PAUSED', questions: [withLayout('together')] } as never)
       const oneByOne = process({ initialStatus: 'PAUSED', questions: [withLayout('oneByOne')] } as never)
 
       expect(votingProcessToForm(together).oneByOne).toBe(false)
       expect(votingProcessToForm(oneByOne).oneByOne).toBe(true)
+      expect(votingProcessToForm(process({ questions: [withLayout('together')] })).oneByOne).toBe(false)
+      expect(votingProcessToForm(process({ questions: [withLayout('oneByOne')] })).oneByOne).toBe(true)
     })
 
-    it('stays off for a vote that does not start paused', () => {
-      expect(votingProcessToForm(process({ questions: [withLayout('oneByOne')] })).oneByOne).toBe(false)
+    it('remembers a stored together layout, so a save with the flag off keeps it', () => {
+      expect(votingProcessToForm(process({ questions: [withLayout('together')] })).draftTogether).toBe(true)
+      expect(votingProcessToForm(process({ questions: [withLayout('oneByOne')] })).draftTogether).toBe(false)
+      expect(votingProcessToForm(process({ questions: [withLayout()] })).draftTogether).toBe(false)
+    })
+  })
+
+  describe('the show every question switch', () => {
+    const withQuestions = (voterQuestions?: string) =>
+      question([{ title: 'Option 1' }], { id: 'q1', metadata: voterQuestions ? { voterQuestions } : undefined })
+
+    it('reads the stored choice of a paused vote, and off for one that predates it', () => {
+      const paused = (voterQuestions?: string) =>
+        votingProcessToForm(process({ initialStatus: 'PAUSED', questions: [withQuestions(voterQuestions)] } as never))
+
+      expect(paused('all').showAllQuestions).toBe(true)
+      expect(paused('open').showAllQuestions).toBe(false)
+      expect(paused().showAllQuestions).toBe(false)
+    })
+
+    it('holds the default on for a vote that does not start paused', () => {
+      expect(votingProcessToForm(process({ questions: [withQuestions()] })).showAllQuestions).toBe(true)
+      expect(votingProcessToForm(process({ questions: [withQuestions('open')] })).showAllQuestions).toBe(true)
     })
   })
 
diff --git a/src/components/Process/Create/index.test.tsx b/src/components/Process/Create/index.test.tsx
index bfda3861..8a29386c 100644
--- a/src/components/Process/Create/index.test.tsx
+++ b/src/components/Process/Create/index.test.tsx
@@ -132,6 +132,7 @@ describe('useFormToVotingProcessRequest', () => {
       autoStart: true,
       startPaused: false,
       oneByOne: false,
+      showAllQuestions: true,
       showVoterResults: false,
       startDate: '',
       startTime: '',
diff --git a/src/components/Process/Create/start-paused.test.tsx b/src/components/Process/Create/start-paused.test.tsx
index ef4055f1..aa8d5f46 100644
--- a/src/components/Process/Create/start-paused.test.tsx
+++ b/src/components/Process/Create/start-paused.test.tsx
@@ -35,8 +35,8 @@ describe('useFormToVotingProcessRequest start paused', () => {
 describe('useFormToVotingProcessRequest results for voters', () => {
   it.each([false, true])('writes the choice on every question (startPaused %s)', (startPaused) => {
     const questions = [defaultQuestion, defaultQuestion]
-    // A paused vote also carries its layout choice (together by default); an open one carries none
-    const layout = startPaused ? { voterLayout: 'together' } : {}
+    // The layout goes on every vote (together by default); a paused vote also says which questions voters see.
+    const layout = { voterLayout: 'together', ...(startPaused ? { voterQuestions: 'all' } : {}) }
     const on = build(startPaused, true, { showVoterResults: true, questions })
     expect(on.questions.map((question) => question.metadata)).toEqual([
       { voterResults: 'shown', ...layout },
@@ -57,20 +57,52 @@ describe('useFormToVotingProcessRequest results for voters', () => {
 })
 
 describe('useFormToVotingProcessRequest voter layout', () => {
+  const metadataOf = (request: ReturnType<typeof build>) => request.questions.map((question) => question.metadata)
+
   it.each([
-    [false, 'together'],
-    [true, 'oneByOne'],
-  ])('writes the layout on every question of a paused vote (oneByOne %s)', (oneByOne, voterLayout) => {
-    const questions = [defaultQuestion, defaultQuestion]
-    const request = build(true, true, { oneByOne, questions })
-    expect(request.questions.map((question) => question.metadata)).toEqual([
-      { voterResults: 'hidden', voterLayout },
-      { voterResults: 'hidden', voterLayout },
-    ])
+    [false, false, 'together'],
+    [false, true, 'oneByOne'],
+    [true, false, 'together'],
+    [true, true, 'oneByOne'],
+  ])(
+    'writes the layout on every question with the flag on (startPaused %s, oneByOne %s)',
+    (startPaused, oneByOne, voterLayout) => {
+      const request = build(startPaused, true, { oneByOne, questions: [defaultQuestion, defaultQuestion] })
+      expect(metadataOf(request)).toEqual([
+        expect.objectContaining({ voterLayout }),
+        expect.objectContaining({ voterLayout }),
+      ])
+    }
+  )
+
+  it.each([
+    [true, true, 'all'],
+    [true, false, 'open'],
+    [false, true, 'all'],
+    [false, false, 'open'],
+  ])(
+    'writes which questions voters see on a paused vote (flag %s, showAllQuestions %s)',
+    (flag, showAllQuestions, voterQuestions) => {
+      const request = build(true, flag, { showAllQuestions, questions: [defaultQuestion, defaultQuestion] })
+      expect(metadataOf(request)).toEqual([
+        expect.objectContaining({ voterQuestions }),
+        expect.objectContaining({ voterQuestions }),
+      ])
+    }
+  )
+
+  it('never writes which questions voters see on a vote that does not start paused', () => {
+    const request = build(false, true, { showAllQuestions: true, questions: [defaultQuestion] })
+    expect(request.questions[0].metadata).not.toHaveProperty('voterQuestions')
+  })
+
+  it('writes no layout from a new form with the flag off', () => {
+    const request = build(false, false, { questions: [defaultQuestion] })
+    expect(request.questions[0].metadata).toEqual({ voterResults: 'hidden' })
   })
 
-  it('leaves the layout out when the questions start open', () => {
-    const request = build(false, true, { oneByOne: true, questions: [defaultQuestion] })
-    expect(request.questions[0].metadata).not.toHaveProperty('voterLayout')
+  it('keeps the stored together layout of a draft saved with the flag off', () => {
+    const request = build(false, false, { oneByOne: false, draftTogether: true, questions: [defaultQuestion] })
+    expect(request.questions[0].metadata).toEqual({ voterResults: 'hidden', voterLayout: 'together' })
   })
 })
diff --git a/src/components/Process/Dashboard/use-clone-as-draft.test.ts b/src/components/Process/Dashboard/use-clone-as-draft.test.ts
index 809ff3e0..85c495b5 100644
--- a/src/components/Process/Dashboard/use-clone-as-draft.test.ts
+++ b/src/components/Process/Dashboard/use-clone-as-draft.test.ts
@@ -186,6 +186,28 @@ describe('useCloneAsDraft', () => {
       expect(clonedRequest().questions[0].metadata).toEqual({ voterLayout: 'oneByOne' })
     })
 
+    it('strips the layout choices from every question with the flag off', async () => {
+      await cloneWith(
+        createMockElection([{ title: 'Option 1' }], { initialStatus: 'PAUSED' } as Partial<VotingProcessResponse>, {
+          metadata: { voterLayout: 'together', voterQuestions: 'all', voterResults: 'shown' },
+        })
+      )
+
+      expect(clonedRequest().questions[0].metadata).toEqual({ voterResults: 'shown' })
+    })
+
+    it('copies the layout choices as they are with the flag on', async () => {
+      mockQuestionByQuestion = true
+      const metadata = { voterLayout: 'together', voterQuestions: 'all' }
+      await cloneWith(
+        createMockElection([{ title: 'Option 1' }], { initialStatus: 'PAUSED' } as Partial<VotingProcessResponse>, {
+          metadata,
+        })
+      )
+
+      expect(clonedRequest().questions[0].metadata).toEqual(metadata)
+    })
+
     it('never adds a mode to an all-at-once source', async () => {
       mockQuestionByQuestion = true
       await cloneWith(createMockElection([{ title: 'Option 1' }]))
```
Run: `npx vitest run src/components/Process/Create/draft-mapping.test.ts src/components/Process/Create/start-paused.test.tsx src/components/Process/Dashboard/use-clone-as-draft.test.ts`
Expected: `AssertionError: expected undefined to be true // Object.is equality` (and the other layout assertions); `Tests  15 failed | 68 passed (83)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/Create/common.ts b/src/components/Process/Create/common.ts
index ef3bbdb5..7243e2a9 100644
--- a/src/components/Process/Create/common.ts
+++ b/src/components/Process/Create/common.ts
@@ -66,11 +66,12 @@ export type Process = {
   draft?: boolean
   /** The questions start paused and the organizer opens them from the vote's page (`initialStatus: 'PAUSED'`). */
   startPaused: boolean
-  /**
-   * Only with startPaused: voters step through questions opened together one per screen (metadata.voterLayout);
-   * off shows them on one screen.
-   */
+  /** Voters answer one question per screen (`metadata.voterLayout`); off shows them all on one screen. */
   oneByOne: boolean
+  /** Only with startPaused: voters see every question, not only the open ones (`metadata.voterQuestions`). */
+  showAllQuestions: boolean
+  /** The restored draft carries the together layout: a save with QUESTION_BY_QUESTION off keeps it. */
+  draftTogether?: boolean
   /** Voters see the results on the voting page, whether or not the questions start paused (`metadata.voterResults`). */
   showVoterResults: boolean
 }
@@ -103,5 +104,6 @@ export const defaultProcessValues: Process = {
   streamUri: '',
   startPaused: false,
   oneByOne: false,
+  showAllQuestions: true,
   showVoterResults: false,
 }
diff --git a/src/components/Process/Create/draft-mapping.ts b/src/components/Process/Create/draft-mapping.ts
index 200faacb..53c96dca 100644
--- a/src/components/Process/Create/draft-mapping.ts
+++ b/src/components/Process/Create/draft-mapping.ts
@@ -9,7 +9,7 @@ import type {
 } from '@vocdoni/api-types'
 import { format } from 'date-fns'
 import { isQuestionByQuestion } from '~src/types/voting-process'
-import { voterLayoutChoice } from '~utils/voter-layout'
+import { voterLayoutChoice, voterQuestionsChoice } from '~utils/voter-layout'
 import { voterResultsChoice } from '~utils/voter-results'
 import { defaultProcessValues, Process, SelectorTypes } from './common'
 import { TwoFAMethod } from './VoterAuthentication/utils'
@@ -57,6 +57,7 @@ export const votingProcessToForm = (process: VotingProcessResponse, disableAnony
   const authFields = process.census?.authFields ?? []
   const twoFaFields = process.census?.twoFaFields ?? []
   const twoFaMethod = twoFaMethodOf(twoFaFields)
+  const layout = voterLayoutChoice(questions)
 
   return {
     ...defaultProcessValues,
@@ -69,8 +70,11 @@ export const votingProcessToForm = (process: VotingProcessResponse, disableAnony
     endTime: endDate ? format(endDate, 'HH:mm') : '',
     streamUri: process.streamUri ?? '',
     startPaused: isQuestionByQuestion(process),
-    // A paused vote that predates the choice has none and voters get one per screen, so the switch reads on.
-    oneByOne: isQuestionByQuestion(process) && voterLayoutChoice(questions) !== 'together',
+    // A vote that predates the choice shows one per screen, so the switch reads on; only a new blank form starts off.
+    oneByOne: layout !== 'together',
+    // A paused vote that predates the choice shows the open questions; any other vote holds the default.
+    showAllQuestions: isQuestionByQuestion(process) ? voterQuestionsChoice(questions) === 'all' : true,
+    draftTogether: layout === 'together',
     // Off unless the creator chose to show them; a vote that predates the choice starts off, as a new one does.
     showVoterResults: voterResultsChoice(questions) === 'shown',
     resultVisibility: isSecretUntilTheEnd(process) ? 'hidden' : 'live',
diff --git a/src/components/Process/Create/index.tsx b/src/components/Process/Create/index.tsx
index 5e9be47c..2e22d3b2 100644
--- a/src/components/Process/Create/index.tsx
+++ b/src/components/Process/Create/index.tsx
@@ -56,7 +56,7 @@ import { isQuoteOnly, useProcessPrice } from '~queries/process-price'
 import { useWalletAccess } from '~queries/wallet'
 import { Routes } from '~routes'
 import { AnalyticsEvents } from '~utils/analytics'
-import { voterLayoutMetadata } from '~utils/voter-layout'
+import { voterLayoutMetadata, voterQuestionsMetadata } from '~utils/voter-layout'
 import { voterResultsMetadata } from '~utils/voter-results'
 import { LiveStreamingInput } from './LiveStreamingInput'
 import { getStoredDraftId, useStoredDraftId } from './draft-storage'
@@ -560,7 +560,7 @@ export const useCreateProcess = () => {
 }
 
 export const useFormToVotingProcessRequest = () => {
-  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting } = useAppEnv()
+  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting, QUESTION_BY_QUESTION: questionByQuestion } = useAppEnv()
   const { organization } = useOrganization()
 
   const parseLocalDateTime = (dateStr?: string, timeStr?: string): string | undefined => {
@@ -584,6 +584,10 @@ export const useFormToVotingProcessRequest = () => {
     const secretUntilTheEnd = form.resultVisibility === 'hidden'
     // Every question carries whether voters see the results on the voting page, in both voting modes.
     const showVoterResults = !!form.showVoterResults
+    // With the flag off a new form writes no layout, and a draft's stored together layout survives the save: the PUT
+    // replaces everything.
+    const layout =
+      questionByQuestion || (form.draftTogether && !form.oneByOne) ? voterLayoutMetadata(!!form.oneByOne) : {}
 
     const questions: VotingProcessQuestionRequest[] = form.questions.map((question) => {
       const choices: Choice[] = question.options.map((q: Option, i: number) => ({
@@ -599,7 +603,8 @@ export const useFormToVotingProcessRequest = () => {
       const metadata: Record<string, unknown> = {
         ...extended,
         ...voterResultsMetadata(showVoterResults),
-        ...(form.startPaused ? voterLayoutMetadata(!!form.oneByOne) : {}),
+        ...layout,
+        ...(form.startPaused ? voterQuestionsMetadata(!!form.showAllQuestions) : {}),
       }
 
       if (question.type === SelectorTypes.Multiple) {
diff --git a/src/components/Process/Dashboard/use-clone-as-draft.ts b/src/components/Process/Dashboard/use-clone-as-draft.ts
index 2ad772e8..678a0988 100644
--- a/src/components/Process/Dashboard/use-clone-as-draft.ts
+++ b/src/components/Process/Dashboard/use-clone-as-draft.ts
@@ -10,6 +10,7 @@ import { QueryKeys } from '~queries/keys'
 import { useAppEnv } from '~src/app-env'
 import { Routes } from '~src/router/routes'
 import { isQuestionByQuestion, type CreateVotingProcessRequestWithMode } from '~src/types/voting-process'
+import { withoutVoterLayout } from '~utils/voter-layout'
 import { useCreateProcess } from '../Create'
 import { votingProcessToCreateRequest } from '../Create/draft-mapping'
 
@@ -32,8 +33,8 @@ const anyCloning = () => cloning.size > 0
 
 /**
  * Copies a process into a new draft and opens it in the wizard. Takes the process, so list rows (which have no
- * ElectionProvider) and the vote page share it. Starting paused travels only while QUESTION_BY_QUESTION is on:
- * with it off nobody could manage the copy's paused questions from the wizard, so the copy starts open and says so.
+ * ElectionProvider) and the vote page share it. Starting paused and the voter layout travel only while
+ * QUESTION_BY_QUESTION is on: with it off the copy starts open, shows the default layout and says so.
  */
 export const useCloneAsDraft = () => {
   const { t } = useTranslation()
@@ -51,8 +52,12 @@ export const useCloneAsDraft = () => {
     setCloning(sourceId, true)
 
     const sourceIsByQuestion = isQuestionByQuestion(process)
+    const copy = votingProcessToCreateRequest(process, process.orgAddress, disableAnonymousVoting)
     const request: CreateVotingProcessRequestWithMode = {
-      ...votingProcessToCreateRequest(process, process.orgAddress, disableAnonymousVoting),
+      ...copy,
+      questions: questionByQuestion
+        ? copy.questions
+        : copy.questions.map((question) => ({ ...question, metadata: withoutVoterLayout(question.metadata) })),
       ...(sourceIsByQuestion && questionByQuestion ? { initialStatus: 'PAUSED' as const } : {}),
     }
 
diff --git a/src/utils/voter-layout.ts b/src/utils/voter-layout.ts
index b8ac77d8..9936f61d 100644
--- a/src/utils/voter-layout.ts
+++ b/src/utils/voter-layout.ts
@@ -55,6 +55,15 @@ export const voterLayoutMetadata = (oneByOne: boolean): Record<string, unknown>
   [VOTER_LAYOUT_KEY]: oneByOne ? ONE_BY_ONE : TOGETHER,
 })
 
+/** A question's metadata without the layout choices, for a copy made with QUESTION_BY_QUESTION off. */
+export const withoutVoterLayout = (
+  metadata: Record<string, unknown> | undefined
+): Record<string, unknown> | undefined => {
+  if (!metadata) return metadata
+  const { [VOTER_LAYOUT_KEY]: _layout, [VOTER_QUESTIONS_KEY]: _questions, ...rest } = metadata
+  return rest
+}
+
 /** The metadata entry merged into every question of a paused vote for the questions choice. */
 export const voterQuestionsMetadata = (all: boolean): Record<string, unknown> => ({
   [VOTER_QUESTIONS_KEY]: all ? ALL : OPEN,
```
Run: `npx vitest run src/components/Process/Create/draft-mapping.test.ts src/components/Process/Create/start-paused.test.tsx src/components/Process/Dashboard/use-clone-as-draft.test.ts`
Expected: `Tests  83 passed (83)`
Then `npx vitest run src/components/Process/Create src/components/Process/Dashboard src/utils/voter-layout.test.ts` → `Test Files  44 passed (44)`, `Tests  607 passed (607)`; `npx tsc` clean.

Step 3: commit
`git -c commit.gpgsign=false commit -m "feat(process): write the voter layout on every vote and restore it from drafts" -- src/components/Process/Create/common.ts src/components/Process/Create/draft-mapping.ts src/components/Process/Create/draft-mapping.test.ts src/components/Process/Create/index.tsx src/components/Process/Create/index.test.tsx src/components/Process/Create/start-paused.test.tsx src/components/Process/Dashboard/use-clone-as-draft.ts src/components/Process/Dashboard/use-clone-as-draft.test.ts src/utils/voter-layout.ts`

Interfaces this task provides to later tasks: `Process.showAllQuestions: boolean` (default `true`), `Process.draftTogether?: boolean`, `withoutVoterLayout(metadata)`.

### Task 3: The grouped card with three switches
Model: standard   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/components/Process/Create/MainContent/index.tsx (+test), src/i18n/locales/*/common.json
Goal: AC1: one `Card variant="section" size="sm"` (an existing variant: no new recipe, no look props) holding "Question by question", "Open the questions yourself" and, only when paused, "Show every question"; with the flag off it renders, every switch disabled plus one locked note, only for a draft that starts paused or stored together. Reworded `process_create.one_by_one.hint`; new `process_create.show_all.*`, `process_create.voter_layout.locked`; `process_create.start_paused.locked` is pruned.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-3.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/Create/MainContent/index.test.tsx b/src/components/Process/Create/MainContent/index.test.tsx
index b6ac0fef..2b55eac3 100644
--- a/src/components/Process/Create/MainContent/index.test.tsx
+++ b/src/components/Process/Create/MainContent/index.test.tsx
@@ -28,11 +28,16 @@ vi.mock('~components/Layout/Uploader', () => ({
   ImageUploader: () => <div data-testid='image-uploader' />,
 }))
 
-const QuestionsHarness = ({ questionCount, startPaused = false }: { questionCount: number; startPaused?: boolean }) => {
+type HarnessProps = { questionCount: number; startPaused?: boolean } & Partial<
+  Pick<Process, 'oneByOne' | 'draftTogether'>
+>
+
+const QuestionsHarness = ({ questionCount, startPaused = false, ...over }: HarnessProps) => {
   const methods = useForm<Process>({
     defaultValues: {
       ...defaultProcessValues,
       startPaused,
+      ...over,
       questions: Array.from({ length: questionCount }, () => ({ ...defaultQuestion })),
     },
   })
@@ -62,47 +67,58 @@ describe('Questions', () => {
     expect(screen.getByText(/at most 15 questions/)).toBeInTheDocument()
   })
 
-  describe('start paused', () => {
+  describe('the voter layout card', () => {
     const label = /Open the questions yourself/
     const oneByOneLabel = /Question by question/
+    const showAllLabel = /Show every question/
+    // The question cards have checkboxes of their own: the card's switches are the named ones.
+    const switches = () => screen.queryAllByRole('checkbox').filter((checkbox) => checkbox.hasAttribute('name'))
+    const names = () => switches().map((checkbox) => checkbox.getAttribute('name'))
 
-    it('lets the organizer open the questions themselves when the flag is on', async () => {
-      const user = userEvent.setup()
+    it('offers question by question and starting paused on every vote when the flag is on, both off', () => {
       render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })
 
+      expect(names()).toEqual(['oneByOne', 'startPaused'])
+      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).not.toBeChecked()
+      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toBeEnabled()
+      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toHaveAccessibleDescription(
+        /one question per screen/
+      )
       expect(screen.getByRole('checkbox', { name: label })).not.toBeChecked()
-      expect(screen.getByRole('checkbox', { name: label })).toBeEnabled()
       expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(/start paused/)
-
-      await user.click(screen.getByRole('checkbox', { name: label }))
-
-      expect(screen.getByRole('checkbox', { name: label })).toBeChecked()
+      expect(screen.queryByRole('checkbox', { name: showAllLabel })).not.toBeInTheDocument()
     })
 
-    it('shows the question by question switch only once the questions start paused', async () => {
+    it('toggles question by question on a vote that does not start paused', async () => {
       const user = userEvent.setup()
       render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })
 
-      expect(screen.queryByRole('checkbox', { name: oneByOneLabel })).not.toBeInTheDocument()
-
-      await user.click(screen.getByRole('checkbox', { name: label }))
+      await user.click(screen.getByRole('checkbox', { name: oneByOneLabel }))
 
-      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).not.toBeChecked()
+      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toBeChecked()
     })
 
-    it('toggles the one by one choice of a paused vote', async () => {
+    it('shows the show every question switch, on, only once the questions start paused', async () => {
       const user = userEvent.setup()
-      render(<QuestionsHarness questionCount={1} startPaused />, { appEnv: { QUESTION_BY_QUESTION: true } })
+      render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: true } })
 
-      await user.click(screen.getByRole('checkbox', { name: oneByOneLabel }))
+      await user.click(screen.getByRole('checkbox', { name: label }))
 
-      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).toBeChecked()
+      expect(names()).toEqual(['oneByOne', 'startPaused', 'showAllQuestions'])
+      expect(screen.getByRole('checkbox', { name: showAllLabel })).toBeChecked()
+      expect(screen.getByRole('checkbox', { name: showAllLabel })).toHaveAccessibleDescription(/voting page/)
+
+      await user.click(screen.getByRole('checkbox', { name: showAllLabel }))
+      expect(screen.getByRole('checkbox', { name: showAllLabel })).not.toBeChecked()
+
+      await user.click(screen.getByRole('checkbox', { name: label }))
+      expect(screen.queryByRole('checkbox', { name: showAllLabel })).not.toBeInTheDocument()
     })
 
-    it('hides the switch when the flag is off', () => {
+    it('hides the card when the flag is off', () => {
       render(<QuestionsHarness questionCount={1} />, { appEnv: { QUESTION_BY_QUESTION: false } })
 
-      expect(screen.queryByRole('checkbox', { name: label })).not.toBeInTheDocument()
+      expect(switches()).toEqual([])
     })
 
     it('keeps a draft that started paused on, read-only, when the flag is off', () => {
@@ -111,8 +127,17 @@ describe('Questions', () => {
       })
 
       expect(screen.getByRole('checkbox', { name: label })).toBeChecked()
-      expect(screen.getByRole('checkbox', { name: label })).toBeDisabled()
-      expect(screen.getByRole('checkbox', { name: label })).toHaveAccessibleDescription(/can't change it here/)
+      for (const checkbox of switches()) expect(checkbox).toBeDisabled()
+      expect(names()).toEqual(['oneByOne', 'startPaused', 'showAllQuestions'])
+      expect(screen.getByText(/can't change them here/)).toBeInTheDocument()
+    })
+
+    it('keeps a draft stored together read-only when the flag is off', () => {
+      render(<QuestionsHarness questionCount={1} draftTogether />, { appEnv: { QUESTION_BY_QUESTION: false } })
+
+      expect(names()).toEqual(['oneByOne', 'startPaused'])
+      expect(screen.getByRole('checkbox', { name: oneByOneLabel })).not.toBeChecked()
+      for (const checkbox of switches()) expect(checkbox).toBeDisabled()
     })
   })
 })
```
Run: `npx vitest run src/components/Process/Create/MainContent/index.test.tsx`
Expected: `AssertionError: expected [ 'startPaused' ] to deeply equal [ 'oneByOne', 'startPaused' ]` (and the other card assertions); `Tests  5 failed | 3 passed (8)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/Create/MainContent/index.tsx b/src/components/Process/Create/MainContent/index.tsx
index f59c5b8c..66939adb 100644
--- a/src/components/Process/Create/MainContent/index.tsx
+++ b/src/components/Process/Create/MainContent/index.tsx
@@ -1,4 +1,4 @@
-import { Box, Button, HStack, Icon, Switch, Text, VStack } from '@chakra-ui/react'
+import { Box, Button, Card, HStack, Icon, Switch, Text, VStack } from '@chakra-ui/react'
 import {
   closestCenter,
   DndContext,
@@ -48,7 +48,7 @@ const DeleteQuestionModal = ({ open, onOpenChange, removeQuestion }) => {
 }
 
 type FormSwitchProps = {
-  name: 'startPaused' | 'oneByOne'
+  name: 'startPaused' | 'oneByOne' | 'showAllQuestions'
   label: string
   hint: string
   disabled?: boolean
@@ -86,51 +86,57 @@ const FormSwitch = ({ name, label, hint, disabled = false }: FormSwitchProps) =>
   )
 }
 
-const StartPausedSwitch = () => {
-  const { t } = useTranslation()
-  const { control } = useFormContext<Process>()
-  const { QUESTION_BY_QUESTION: startPausedEnabled } = useAppEnv()
-  const startPaused = useWatch({ control, name: 'startPaused' })
-
-  // With the flag off the switch is hidden, unless a draft already started paused: then it shows on, disabled.
-  if (!startPausedEnabled && !startPaused) return null
-
-  return (
-    <FormSwitch
-      name='startPaused'
-      label={t('process_create.start_paused.label', { defaultValue: 'Open the questions yourself' })}
-      hint={
-        startPausedEnabled
-          ? t('process_create.start_paused.hint', {
-              defaultValue:
-                "The questions start paused. You open them one by one, in groups or all at once, from the vote's page.",
-            })
-          : t('process_create.start_paused.locked', {
-              defaultValue: "This draft already starts paused. You can't change it here.",
-            })
-      }
-      disabled={!startPausedEnabled}
-    />
-  )
-}
-
-// Only a paused vote has a layout choice: its voters see the questions opened together one per screen or on one screen
-const OneByOneSwitch = () => {
+/**
+ * How voters see the questions, in one card above them. With the flag off only a draft that already made a choice
+ * (started paused, or stored together) shows it, read-only, so the save keeps what the draft holds.
+ */
+const VoterLayoutCard = () => {
   const { t } = useTranslation()
   const { control } = useFormContext<Process>()
+  const { QUESTION_BY_QUESTION: enabled } = useAppEnv()
   const startPaused = useWatch({ control, name: 'startPaused' })
+  const draftTogether = useWatch({ control, name: 'draftTogether' })
 
-  if (!startPaused) return null
+  if (!enabled && !startPaused && !draftTogether) return null
 
   return (
-    <FormSwitch
-      name='oneByOne'
-      label={t('process_create.one_by_one.label', { defaultValue: 'Question by question' })}
-      hint={t('process_create.one_by_one.hint', {
-        defaultValue:
-          'When you open several questions together, voters answer them one per screen. Turn it off to show them all on one screen.',
-      })}
-    />
+    <Card.Root variant='section' size='sm' gap='4'>
+      <FormSwitch
+        name='oneByOne'
+        label={t('process_create.one_by_one.label', { defaultValue: 'Question by question' })}
+        hint={t('process_create.one_by_one.hint', {
+          defaultValue: 'Voters answer one question per screen. Turn it off to show the questions on one screen.',
+        })}
+        disabled={!enabled}
+      />
+      <FormSwitch
+        name='startPaused'
+        label={t('process_create.start_paused.label', { defaultValue: 'Open the questions yourself' })}
+        hint={t('process_create.start_paused.hint', {
+          defaultValue:
+            "The questions start paused. You open them one by one, in groups or all at once, from the vote's page.",
+        })}
+        disabled={!enabled}
+      />
+      {startPaused && (
+        <FormSwitch
+          name='showAllQuestions'
+          label={t('process_create.show_all.label', { defaultValue: 'Show every question' })}
+          hint={t('process_create.show_all.hint', {
+            defaultValue:
+              'Voters see every question on the voting page, including the ones not open yet. Turn it off to show only the questions open now.',
+          })}
+          disabled={!enabled}
+        />
+      )}
+      {!enabled && (
+        <Text textStyle='caption' color='fg.muted'>
+          {t('process_create.voter_layout.locked', {
+            defaultValue: "This draft already has these settings. You can't change them here.",
+          })}
+        </Text>
+      )}
+    </Card.Root>
   )
 }
 
@@ -215,8 +221,7 @@ export const Questions = () => {
 
   return (
     <VStack align='stretch' gap='4'>
-      <StartPausedSwitch />
-      <OneByOneSwitch />
+      <VoterLayoutCard />
       <DndContext
         sensors={sensors}
         collisionDetection={closestCenter}
diff --git a/src/i18n/locales/ca/common.json b/src/i18n/locales/ca/common.json
index a1864785..d804e927 100644
--- a/src/i18n/locales/ca/common.json
+++ b/src/i18n/locales/ca/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Afegeix una opció",
     "one_by_one": {
-      "hint": "Quan obres diverses preguntes alhora, els votants les responen una per pantalla. Desactiva-ho per mostrar-les totes en una sola pantalla.",
+      "hint": "Els votants responen una pregunta per pantalla. Desactiva-ho per mostrar les preguntes en una sola pantalla.",
       "label": "Pregunta per pregunta"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilitat dels resultats"
     },
     "settings": "Configuració",
+    "show_all": {
+      "hint": "Els votants veuen totes les preguntes a la pàgina de votació, també les que encara no s'han obert. Desactiva-ho per mostrar només les preguntes obertes ara.",
+      "label": "Mostra totes les preguntes"
+    },
     "start_datetime": "Data i hora d'inici",
     "start_paused": {
       "hint": "Les preguntes comencen en pausa. Les obres des de la pàgina de la votació, una a una, en grups o totes alhora.",
-      "label": "Obre tu mateix les preguntes",
-      "locked": "Aquest esborrany ja comença en pausa. Aquí no el pots canviar."
+      "label": "Obre tu mateix les preguntes"
+    },
+    "voter_layout": {
+      "locked": "Aquest esborrany ja té aquesta configuració. Aquí no la pots canviar."
     },
     "voter_results": {
       "help_all": "Qui vota pot veure els resultats a la pàgina de votació. Els resultats ocults fins al final apareixen quan acaba la votació.",
diff --git a/src/i18n/locales/de/common.json b/src/i18n/locales/de/common.json
index ae85bffa..1afdb403 100644
--- a/src/i18n/locales/de/common.json
+++ b/src/i18n/locales/de/common.json
@@ -1346,7 +1346,7 @@
     },
     "new_option": "Neue Option hinzufügen",
     "one_by_one": {
-      "hint": "Wenn du mehrere Fragen gleichzeitig öffnest, beantworten die Wählenden sie jeweils auf einer eigenen Seite. Schalte es aus, um alle auf einer Seite zu zeigen.",
+      "hint": "Die Wählenden beantworten eine Frage pro Seite. Schalte es aus, um die Fragen auf einer Seite zu zeigen.",
       "label": "Frage für Frage"
     },
     "option": {
@@ -1371,11 +1371,17 @@
       "title": "Sichtbarkeit der Ergebnisse"
     },
     "settings": "Einstellungen",
+    "show_all": {
+      "hint": "Die Wählenden sehen auf der Abstimmungsseite alle Fragen, auch die noch nicht geöffneten. Schalte es aus, um nur die gerade geöffneten Fragen zu zeigen.",
+      "label": "Alle Fragen zeigen"
+    },
     "start_datetime": "Startdatum und -uhrzeit",
     "start_paused": {
       "hint": "Die Fragen starten pausiert. Du öffnest sie auf der Seite der Abstimmung einzeln, in Gruppen oder alle auf einmal.",
-      "label": "Fragen selbst öffnen",
-      "locked": "Dieser Entwurf startet bereits pausiert. Hier kannst du das nicht ändern."
+      "label": "Fragen selbst öffnen"
+    },
+    "voter_layout": {
+      "locked": "Dieser Entwurf hat diese Einstellungen bereits. Du kannst sie hier nicht ändern."
     },
     "voter_results": {
       "help_all": "Die Abstimmenden sehen die Ergebnisse auf der Abstimmungsseite. Bis zum Ende verborgene Ergebnisse erscheinen, wenn die Abstimmung endet.",
diff --git a/src/i18n/locales/el/common.json b/src/i18n/locales/el/common.json
index f1761a69..d20af431 100644
--- a/src/i18n/locales/el/common.json
+++ b/src/i18n/locales/el/common.json
@@ -1346,7 +1346,7 @@
     },
     "new_option": "Προσθήκη νέας επιλογής",
     "one_by_one": {
-      "hint": "Όταν ανοίγετε πολλές ερωτήσεις μαζί, οι ψηφοφόροι απαντούν σε μία ερώτηση ανά οθόνη. Απενεργοποιήστε το για να εμφανίζονται όλες σε μία οθόνη.",
+      "hint": "Οι ψηφοφόροι απαντούν σε μία ερώτηση ανά οθόνη. Απενεργοποιήστε το για να εμφανίζονται οι ερωτήσεις σε μία οθόνη.",
       "label": "Ερώτηση προς ερώτηση"
     },
     "option": {
@@ -1371,11 +1371,17 @@
       "title": "Ορατότητα αποτελεσμάτων"
     },
     "settings": "Ρυθμίσεις",
+    "show_all": {
+      "hint": "Οι ψηφοφόροι βλέπουν όλες τις ερωτήσεις στη σελίδα ψηφοφορίας, μαζί και όσες δεν έχουν ανοίξει ακόμη. Απενεργοποιήστε το για να εμφανίζονται μόνο οι ερωτήσεις που είναι ανοιχτές τώρα.",
+      "label": "Εμφάνιση όλων των ερωτήσεων"
+    },
     "start_datetime": "Ημερομηνία και ώρα έναρξης",
     "start_paused": {
       "hint": "Οι ερωτήσεις ξεκινούν σε παύση. Τις ανοίγετε από τη σελίδα της ψηφοφορίας, μία μία, σε ομάδες ή όλες μαζί.",
-      "label": "Ανοίξτε μόνοι σας τις ερωτήσεις",
-      "locked": "Αυτό το προσχέδιο ξεκινά ήδη σε παύση. Δεν μπορείτε να το αλλάξετε εδώ."
+      "label": "Ανοίξτε μόνοι σας τις ερωτήσεις"
+    },
+    "voter_layout": {
+      "locked": "Αυτό το προσχέδιο έχει ήδη αυτές τις ρυθμίσεις. Δεν μπορείτε να τις αλλάξετε εδώ."
     },
     "voter_results": {
       "help_all": "Οι ψηφοφόροι μπορούν να δουν τα αποτελέσματα στη σελίδα ψηφοφορίας. Τα αποτελέσματα που είναι κρυφά μέχρι το τέλος εμφανίζονται όταν τελειώσει η ψηφοφορία.",
diff --git a/src/i18n/locales/en/common.json b/src/i18n/locales/en/common.json
index 29a45251..46a34666 100644
--- a/src/i18n/locales/en/common.json
+++ b/src/i18n/locales/en/common.json
@@ -1346,7 +1346,7 @@
     },
     "new_option": "Add a new option",
     "one_by_one": {
-      "hint": "When you open several questions together, voters answer them one per screen. Turn it off to show them all on one screen.",
+      "hint": "Voters answer one question per screen. Turn it off to show the questions on one screen.",
       "label": "Question by question"
     },
     "option": {
@@ -1371,11 +1371,17 @@
       "title": "Result visibility"
     },
     "settings": "Settings",
+    "show_all": {
+      "hint": "Voters see every question on the voting page, including the ones not open yet. Turn it off to show only the questions open now.",
+      "label": "Show every question"
+    },
     "start_datetime": "Start date and time",
     "start_paused": {
       "hint": "The questions start paused. You open them one by one, in groups or all at once, from the vote's page.",
-      "label": "Open the questions yourself",
-      "locked": "This draft already starts paused. You can't change it here."
+      "label": "Open the questions yourself"
+    },
+    "voter_layout": {
+      "locked": "This draft already has these settings. You can't change them here."
     },
     "voter_results": {
       "help_all": "Voters can see the results on the voting page. Results hidden until the end appear when the vote ends.",
diff --git a/src/i18n/locales/es/common.json b/src/i18n/locales/es/common.json
index b0d70e41..cb880675 100644
--- a/src/i18n/locales/es/common.json
+++ b/src/i18n/locales/es/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Añadir nueva opción",
     "one_by_one": {
-      "hint": "Cuando abres varias preguntas a la vez, los votantes responden una por pantalla. Desactívalo para mostrarlas todas en una sola pantalla.",
+      "hint": "Los votantes responden una pregunta por pantalla. Desactívalo para mostrar las preguntas en una sola pantalla.",
       "label": "Pregunta a pregunta"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilidad de resultados"
     },
     "settings": "Configuración",
+    "show_all": {
+      "hint": "Los votantes ven todas las preguntas en la página de votación, también las que aún no se han abierto. Desactívalo para mostrar solo las preguntas abiertas ahora.",
+      "label": "Mostrar todas las preguntas"
+    },
     "start_datetime": "Fecha y hora de inicio",
     "start_paused": {
       "hint": "Las preguntas empiezan en pausa. Las abres desde la página de la votación, una a una, por grupos o todas a la vez.",
-      "label": "Abre tú mismo las preguntas",
-      "locked": "Este borrador ya empieza en pausa. Aquí no puedes cambiarlo."
+      "label": "Abre tú mismo las preguntas"
+    },
+    "voter_layout": {
+      "locked": "Este borrador ya tiene esta configuración. Aquí no la puedes cambiar."
     },
     "voter_results": {
       "help_all": "Quien vota puede ver los resultados en la página de votación. Los resultados ocultos hasta el final aparecen cuando acaba la votación.",
diff --git a/src/i18n/locales/eu/common.json b/src/i18n/locales/eu/common.json
index f3e01ce9..e762b818 100644
--- a/src/i18n/locales/eu/common.json
+++ b/src/i18n/locales/eu/common.json
@@ -1346,7 +1346,7 @@
     },
     "new_option": "Gehitu aukera berria",
     "one_by_one": {
-      "hint": "Hainbat galdera batera irekitzen dituzunean, botogileek pantaila bakoitzean galdera bat erantzuten dute. Itzali galdera guztiak pantaila bakarrean erakusteko.",
+      "hint": "Botogileek galdera bat erantzuten dute pantaila bakoitzean. Itzali galderak pantaila bakarrean erakusteko.",
       "label": "Galderaz galdera"
     },
     "option": {
@@ -1371,11 +1371,17 @@
       "title": "Emaitzen ikusgaitasuna"
     },
     "settings": "Konfigurazioa",
+    "show_all": {
+      "hint": "Botogileek galdera guztiak ikusten dituzte bozketa-orrian, oraindik ireki ez direnak barne. Itzali orain irekita dauden galderak bakarrik erakusteko.",
+      "label": "Erakutsi galdera guztiak"
+    },
     "start_datetime": "Hasiera-data eta -ordua",
     "start_paused": {
       "hint": "Galderak pausatuta hasten dira. Bozketaren orritik irekitzen dituzu, banan-banan, taldeka edo guztiak batera.",
-      "label": "Galderak zeuk irekitzea",
-      "locked": "Zirriborro honek dagoeneko pausatuta hasten da. Hemen ezin duzu aldatu."
+      "label": "Galderak zeuk irekitzea"
+    },
+    "voter_layout": {
+      "locked": "Zirriborro honek badu konfigurazio hau. Hemen ezin duzu aldatu."
     },
     "voter_results": {
       "help_all": "Bozkatzaileek emaitzak bozketa-orrian ikus ditzakete. Amaiera arte ezkutuan dauden emaitzak bozketa amaitzean agertzen dira.",
diff --git a/src/i18n/locales/fr/common.json b/src/i18n/locales/fr/common.json
index 5bff2292..ce986513 100644
--- a/src/i18n/locales/fr/common.json
+++ b/src/i18n/locales/fr/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Ajouter une nouvelle option",
     "one_by_one": {
-      "hint": "Lorsque vous ouvrez plusieurs questions ensemble, les électeurs y répondent une par écran. Désactivez cette option pour les afficher toutes sur un seul écran.",
+      "hint": "Les électeurs répondent à une question par écran. Désactivez cette option pour afficher les questions sur un seul écran.",
       "label": "Question par question"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilité des résultats"
     },
     "settings": "Paramètres",
+    "show_all": {
+      "hint": "Les électeurs voient toutes les questions sur la page de vote, y compris celles qui ne sont pas encore ouvertes. Désactivez cette option pour n'afficher que les questions ouvertes maintenant.",
+      "label": "Afficher toutes les questions"
+    },
     "start_datetime": "Date et heure de début",
     "start_paused": {
       "hint": "Les questions démarrent en pause. Vous les ouvrez depuis la page du vote, une par une, par groupes ou toutes à la fois.",
-      "label": "Ouvrir les questions vous-même",
-      "locked": "Ce brouillon démarre déjà en pause. Vous ne pouvez pas le modifier ici."
+      "label": "Ouvrir les questions vous-même"
+    },
+    "voter_layout": {
+      "locked": "Ce brouillon a déjà ces réglages. Vous ne pouvez pas les modifier ici."
     },
     "voter_results": {
       "help_all": "Les votants peuvent voir les résultats sur la page de vote. Les résultats masqués jusqu'à la fin apparaissent à la clôture du vote.",
diff --git a/src/i18n/locales/it/common.json b/src/i18n/locales/it/common.json
index 66674c0a..8f6dc5b7 100644
--- a/src/i18n/locales/it/common.json
+++ b/src/i18n/locales/it/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Aggiungi una nuova opzione",
     "one_by_one": {
-      "hint": "Quando apri più domande insieme, i votanti rispondono una per schermata. Disattiva l'opzione per mostrarle tutte su un'unica schermata.",
+      "hint": "I votanti rispondono a una domanda per schermata. Disattiva l'opzione per mostrare le domande su un'unica schermata.",
       "label": "Domanda per domanda"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilità risultati"
     },
     "settings": "Impostazioni",
+    "show_all": {
+      "hint": "I votanti vedono tutte le domande nella pagina di voto, comprese quelle non ancora aperte. Disattiva l'opzione per mostrare solo le domande aperte ora.",
+      "label": "Mostra tutte le domande"
+    },
     "start_datetime": "Data e ora di inizio",
     "start_paused": {
       "hint": "Le domande partono in pausa. Le apri dalla pagina della votazione, una alla volta, a gruppi o tutte insieme.",
-      "label": "Apri tu le domande",
-      "locked": "Questa bozza parte già in pausa. Qui non puoi cambiarla."
+      "label": "Apri tu le domande"
+    },
+    "voter_layout": {
+      "locked": "Questa bozza ha già queste impostazioni. Qui non puoi cambiarle."
     },
     "voter_results": {
       "help_all": "Chi vota può vedere i risultati nella pagina di voto. I risultati nascosti fino alla fine compaiono quando la votazione finisce.",
diff --git a/src/i18n/locales/pt-br/common.json b/src/i18n/locales/pt-br/common.json
index 9f1687a3..2b9f0e4a 100644
--- a/src/i18n/locales/pt-br/common.json
+++ b/src/i18n/locales/pt-br/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Adicionar uma nova opção",
     "one_by_one": {
-      "hint": "Quando você abre várias perguntas de uma vez, os eleitores respondem uma por tela. Desative para mostrar todas em uma só tela.",
+      "hint": "Os eleitores respondem uma pergunta por tela. Desative para mostrar as perguntas em uma só tela.",
       "label": "Pergunta a pergunta"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilidade dos resultados"
     },
     "settings": "Configurações",
+    "show_all": {
+      "hint": "Os eleitores veem todas as perguntas na página de votação, inclusive as que ainda não foram abertas. Desative para mostrar só as perguntas abertas agora.",
+      "label": "Mostrar todas as perguntas"
+    },
     "start_datetime": "Data e hora de início",
     "start_paused": {
       "hint": "As perguntas começam pausadas. Você as abre na página da votação, uma a uma, em grupos ou todas de uma vez.",
-      "label": "Abrir você mesmo as perguntas",
-      "locked": "Este rascunho já começa pausado. Aqui você não pode mudar isso."
+      "label": "Abrir você mesmo as perguntas"
+    },
+    "voter_layout": {
+      "locked": "Este rascunho já tem essas configurações. Você não pode alterá-las aqui."
     },
     "voter_results": {
       "help_all": "Quem vota pode ver os resultados na página de votação. Os resultados ocultos até o fim aparecem quando a votação terminar.",
diff --git a/src/i18n/locales/pt/common.json b/src/i18n/locales/pt/common.json
index 352b6202..a2b0c4da 100644
--- a/src/i18n/locales/pt/common.json
+++ b/src/i18n/locales/pt/common.json
@@ -1377,7 +1377,7 @@
     },
     "new_option": "Adicionar uma nova opção",
     "one_by_one": {
-      "hint": "Quando abres várias perguntas de uma vez, os votantes respondem a uma por ecrã. Desativa para as mostrar todas num só ecrã.",
+      "hint": "Os votantes respondem a uma pergunta por ecrã. Desativa para mostrar as perguntas num só ecrã.",
       "label": "Pergunta a pergunta"
     },
     "option": {
@@ -1402,11 +1402,17 @@
       "title": "Visibilidade dos resultados"
     },
     "settings": "Definições",
+    "show_all": {
+      "hint": "Os votantes veem todas as perguntas na página de votação, incluindo as que ainda não foram abertas. Desativa para mostrar só as perguntas abertas agora.",
+      "label": "Mostrar todas as perguntas"
+    },
     "start_datetime": "Data e hora de início",
     "start_paused": {
       "hint": "As perguntas começam em pausa. Abre-las a partir da página da votação, uma a uma, em grupos ou todas de uma vez.",
-      "label": "Abrir tu as perguntas",
-      "locked": "Este rascunho já começa em pausa. Aqui não o podes mudar."
+      "label": "Abrir tu as perguntas"
+    },
+    "voter_layout": {
+      "locked": "Este rascunho já tem estas definições. Não as podes alterar aqui."
     },
     "voter_results": {
       "help_all": "Quem vota pode ver os resultados na página de votação. Os resultados ocultos até ao fim aparecem quando a votação termina.",
```
Run: `npx vitest run src/components/Process/Create/MainContent/index.test.tsx`
Expected: `Tests  8 passed (8)`
Then `pnpm translations`, fill the keys in every locale (the locale hunks below), and `npx vitest run src/i18n src/components/Process/Create src/theme` → `Test Files  83 passed | 1 skipped (84)`, `Tests  1379 passed | 1 skipped (1380)` (style inventory included).

Step 3: commit
`git -c commit.gpgsign=false commit -m "feat(process): group the voter layout switches in one card" -- src/components/Process/Create/MainContent/index.tsx src/components/Process/Create/MainContent/index.test.tsx src/i18n/locales`

Interfaces this task provides to later tasks: none.

### Task 4: Row 2: a together vote that did not start paused
Model: strong   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/utils/voter-layout.ts (+test), src/components/Process/voter/voter-flow.ts (+test), src/components/Process/voter/VoterFlowProvider.tsx, src/components/Process/voter/VoterFlowProvider.room.test.tsx
Goal: AC4 row 2, AC10: `showsOpenSetTogether` drops its paused guard, so such a vote runs in the room through `togetherSet`; `VoterFacts.togetherClassic` puts the classic welcome before `roomSet` and `alreadyVoted` for a voter back with everything cast; the room cast that leaves nothing votable uncast dispatches `castSucceeded` (the classic receipt). A whole-vote pause stays classic (`classicPause`) and resumes to `roomSet` with the answers; one question stays classic. The room test mock gains a settable `status`.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-4.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.room.test.tsx b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
index 7136a7b9..e987e97f 100644
--- a/src/components/Process/voter/VoterFlowProvider.room.test.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
@@ -31,6 +31,8 @@ const sdk = vi.hoisted(() => ({
   // Question by question only when PAUSED: any other value reads the process as an all-at-once vote (no room).
   // As the API sends it: 'PAUSED' for a vote created question by question, else nothing.
   initialStatus: 'PAUSED' as string | undefined,
+  // The process status the SDK computes (`useElection().status`).
+  status: 'ONGOING',
   // The creator's layout choice, on every question's metadata (`voterLayout`); unset for a vote that predates it.
   voterLayout: undefined as 'together' | undefined,
   endDate: '2099-12-01T19:00:00.000Z',
@@ -146,7 +148,9 @@ vi.mock('@vocdoni/react-components', async (importOriginal) => {
     get election() {
       return electionOf()
     },
-    status: 'ONGOING',
+    get status() {
+      return sdk.status
+    },
     connected: true,
     authToken: 'tok',
     check,
@@ -216,6 +220,7 @@ beforeEach(() => {
   vi.restoreAllMocks()
   sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
   sdk.initialStatus = 'PAUSED'
+  sdk.status = 'ONGOING'
   sdk.endDate = '2099-12-01T19:00:00.000Z'
 })
 
@@ -1047,14 +1052,59 @@ describe('VoterFlowProvider, an open set shown together (voterLayout together)',
     expect(sdk.vote).not.toHaveBeenCalled()
   })
 
-  it('a vote that did not start paused keeps the stepped set, whatever its questions say', async () => {
+  it('a vote that did not start paused: the welcome, its open questions on one screen, then the receipt', async () => {
     sdk.initialStatus = undefined
     sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
     await renderFlow()
-    expect(probe.current?.facts.openSetTogether).toBe(false)
+    expect(probe.current?.facts.openSetTogether).toBe(true)
+    expect(probe.current?.screen).toEqual({ kind: 'welcome' })
+    act(() => probe.current?.start())
+    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [1, 2], paused: false })
+    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
+    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
+    await act(async () => {
+      await probe.current?.castQuestion(1)
+    })
+    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0', '2': '1' })
+    expect(probe.current?.screen).toEqual({ kind: 'receipt' })
+  })
+
+  it('a vote that did not start paused, with every question open, runs in the room too', async () => {
+    sdk.initialStatus = undefined
+    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
+    sdk.checkVoted = []
+    await renderFlow()
     expect(probe.current?.facts.room).not.toBeNull()
-    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, paused: false, set: true })
-    expect(probe.current?.form).toEqual([1, 2])
+    act(() => probe.current?.start())
+    expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2], paused: false })
+  })
+
+  it('a vote that did not start paused, paused as a whole: the classic paused screen, then the room with its answers', async () => {
+    sdk.initialStatus = undefined
+    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
+    sdk.checkVoted = []
+    const { reread } = await renderFlow()
+    act(() => probe.current?.start())
+    act(() => sdk.watch?.({ '0': '1' }, { name: '0' }))
+    sdk.status = 'PAUSED'
+    sdk.statuses = ['PAUSED', 'PAUSED', 'PAUSED']
+    reread()
+    await waitFor(() => expect(probe.current?.facts.room).toBeNull())
+    expect(probe.current?.screen).toMatchObject({ kind: 'question', paused: true })
+    sdk.status = 'ONGOING'
+    sdk.statuses = ['ONGOING', 'ONGOING', 'ONGOING']
+    reread()
+    await waitFor(() => expect(probe.current?.screen).toEqual({ kind: 'roomSet', set: [0, 1, 2], paused: false }))
+    expect(probe.current?.state.answers['0']).toBe('1')
+  })
+
+  it('a vote that did not start paused with one question left keeps the classic flow', async () => {
+    sdk.initialStatus = undefined
+    sdk.statuses = ['CANCELED', 'CANCELED', 'ONGOING']
+    sdk.checkVoted = []
+    await renderFlow()
+    expect(probe.current?.facts.room).toBeNull()
+    expect(probe.current?.screen.kind).not.toMatch(/^room/)
   })
 
   it('a together vote with every question open is one set on one screen, cast in one batch', async () => {
diff --git a/src/components/Process/voter/voter-flow.test.ts b/src/components/Process/voter/voter-flow.test.ts
index 24ec3182..12f13090 100644
--- a/src/components/Process/voter/voter-flow.test.ts
+++ b/src/components/Process/voter/voter-flow.test.ts
@@ -1032,6 +1032,40 @@ describe('deriveVoterScreen: question by question (boards V4VoterWideLive, M4Vot
     })
   })
 
+  describe('a vote that did not start paused shown together (togetherClassic: the classic welcome and end wrap it)', () => {
+    const together = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
+      qbq(room, { openSetTogether: true, togetherClassic: true, ...over })
+    const started = { step: { name: 'question', index: 0 } as const }
+
+    it('welcomes the voter first, then shows every open question on one screen', () => {
+      const open = roomOf(['open', 'open', 'open'])
+      expect(screen(together(open))).toEqual({ kind: 'welcome' })
+      expect(screen(together(open), started)).toEqual({ kind: 'roomSet', set: [0, 1, 2], paused: false })
+    })
+
+    it('ends on the receipt after the cast, and on the classic voted screen for a voter back with all of it cast', () => {
+      const cast = roomOf([
+        ['open', 'recorded'],
+        ['open', 'recorded'],
+        ['canceled', 'none'],
+      ])
+      expect(screen(together(cast), { ...started, castDone: true })).toEqual({ kind: 'receipt' })
+      expect(screen(together(cast))).toEqual({ kind: 'alreadyVoted' })
+      expect(screen(together(cast), started)).toEqual({ kind: 'alreadyVoted' })
+    })
+
+    it('behaves as a paused together vote once a question closed without the voter', () => {
+      const closed = roomOf([['closed', 'none', 1], 'open', 'open'])
+      expect(screen(together(closed), started)).toEqual({ kind: 'roomSet', set: [1, 2], paused: false })
+      const rest = roomOf([
+        ['closed', 'none', 1],
+        ['open', 'recorded'],
+        ['open', 'recorded'],
+      ])
+      expect(screen(together(rest), started)).toMatchObject({ kind: 'roomVoted', set: [1, 2] })
+    })
+  })
+
   describe('an open set shown together on one screen (openSetTogether: the vote shows its questions together)', () => {
     const together = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
       qbq(room, { openSetTogether: true, ...over })
diff --git a/src/utils/voter-layout.test.ts b/src/utils/voter-layout.test.ts
index 67132bb3..cbf9d62c 100644
--- a/src/utils/voter-layout.test.ts
+++ b/src/utils/voter-layout.test.ts
@@ -24,8 +24,8 @@ describe('voter layout', () => {
     expect(voterLayoutChoice(null)).toBeNull()
   })
 
-  it('shows the open set together only on a paused vote with the together choice', () => {
-    expect(showsOpenSetTogether(process([q('together')]))).toBe(false)
+  it('shows the questions together on any vote with the together choice', () => {
+    expect(showsOpenSetTogether(process([q('together')]))).toBe(true)
     expect(showsOpenSetTogether(process([q()], 'PAUSED'))).toBe(false)
     expect(showsOpenSetTogether(process([q('together')], 'PAUSED'))).toBe(true)
     expect(showsOpenSetTogether(process([q('oneByOne')], 'PAUSED'))).toBe(false)
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/utils/voter-layout.test.ts`
Expected: `AssertionError: expected { kind: 'roomSet', …(2) } to deeply equal { kind: 'welcome' }` (and the row-2 provider assertions); `Tests  6 failed | 232 passed (238)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.tsx b/src/components/Process/voter/VoterFlowProvider.tsx
index 5fcb89e0..8950bafb 100644
--- a/src/components/Process/voter/VoterFlowProvider.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.tsx
@@ -248,8 +248,8 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     questions.some((question) => settledQuestion(question.id) && !ineligibleOf(question.id))
 
   // The room, from the polled process read and the voter's state: the open set decides the frame (`roomNeeded`), and a
-  // together vote (started paused with the together layout, `showsOpenSetTogether`) of two or more questions keeps its
-  // room too (`togetherSet`), even with every question open. `roomNow` is the server's instant on the first frame, so
+  // together vote (`showsOpenSetTogether`, started paused or not) of two or more questions keeps its room too
+  // (`togetherSet`), even with every question open. `roomNow` is the server's instant on the first frame, so
   // server and browser pick the same one.
   const roomFacts: RoomFacts | null = election
     ? {
@@ -298,6 +298,7 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
   const classicPause = !!election && !isQuestionByQuestion(election) && status === 'PAUSED'
   // The vote shows its open set on one screen (`roomSet`): nothing steps through it, the stepped navigation is off.
   const together = !!election && showsOpenSetTogether(election)
+  const togetherClassic = together && !isQuestionByQuestion(election)
   // A together vote with every question open is still one set on one screen, not the classic form.
   // One question stays classic.
   const togetherSet =
@@ -331,6 +332,7 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     status,
     room,
     openSetTogether: together,
+    togetherClassic,
     byQuestion: !!election && isQuestionByQuestion(election),
     // `hydrating ||`: the first client render repeats the server's HTML, which read the server's own clock.
     endedBySchedule: (hydrating || clockTrusted) && (endPassed || (!!election && hasEndedBySchedule(election, now))),
@@ -564,7 +566,12 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
             )
           }
         } else {
-          dispatch({ type: 'questionCastSucceeded' })
+          // A together vote that did not start paused ends on the receipt once nothing it may vote is left uncast.
+          const allCast = roomQuestions.every(
+            (entry, member) =>
+              !isRoomEligible(entry) || entry.state === 'canceled' || isRoomCast(entry) || askedSet.includes(member)
+          )
+          dispatch({ type: togetherClassic && allCast ? 'castSucceeded' : 'questionCastSucceeded' })
         }
         void queryClient.invalidateQueries({ queryKey: voterCheckKey(id) })
       } catch (error) {
@@ -576,7 +583,21 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
         setCasting(false)
       }
     },
-    [check, failCast, fmethods, id, localize, lockedNotice, onChain, queryClient, questions, serverOffset, vote, voting]
+    [
+      check,
+      failCast,
+      fmethods,
+      id,
+      localize,
+      lockedNotice,
+      onChain,
+      queryClient,
+      questions,
+      serverOffset,
+      togetherClassic,
+      vote,
+      voting,
+    ]
   )
 
   const signOut = useCallback(() => {
diff --git a/src/components/Process/voter/voter-flow.ts b/src/components/Process/voter/voter-flow.ts
index 06e861f8..8ba9aa35 100644
--- a/src/components/Process/voter/voter-flow.ts
+++ b/src/components/Process/voter/voter-flow.ts
@@ -90,6 +90,8 @@ export type VoterFacts = {
   room?: RoomFacts | null
   /** The vote shows questions opened together on one screen, see ~utils/voter-layout. */
   openSetTogether?: boolean
+  /** A together vote that did not start paused: the classic welcome comes before its room, the classic end after. */
+  togetherClassic?: boolean
   /** The scheduled end has passed by the clock, or the end-instant timer fired. */
   endedBySchedule: boolean
   /** The vote was created question by question (started paused): its results wait for each question to close (R11). */
@@ -649,6 +651,15 @@ const deriveRoomScreen = (
     return questions.some(isRoomCast) ? { kind: 'alreadyVoted' } : { kind: 'closed' }
   }
   if (local.viewResults) return results
+  if (facts.togetherClassic) {
+    // The cast that lands the last of them ends on the receipt (`castDone`); a voter back later reads the classic end.
+    if (
+      questions.every((question) => !isRoomEligible(question) || question.state === 'canceled' || isRoomCast(question))
+    ) {
+      return { kind: 'alreadyVoted' }
+    }
+    if (local.step.name === 'welcome') return { kind: 'welcome' }
+  }
 
   const open = shownOpenIndex(questions, facts.answered)
   if (open !== -1) {
diff --git a/src/utils/voter-layout.ts b/src/utils/voter-layout.ts
index 9936f61d..2a72a40e 100644
--- a/src/utils/voter-layout.ts
+++ b/src/utils/voter-layout.ts
@@ -2,9 +2,8 @@ import type { VotingProcessResponse } from '@vocdoni/api-types'
 import { isQuestionByQuestion } from '~src/types/voting-process'
 
 /**
- * How voters see an open set of questions on a vote that starts paused: one per screen (`oneByOne`) or all on one
- * screen (`together`). Stored on every question under `metadata.voterLayout`; a vote without it keeps one per screen,
- * and a vote that did not start paused ignores the key.
+ * How voters see the questions: one per screen (`oneByOne`) or all on one screen (`together`). Stored on every question
+ * under `metadata.voterLayout`; a vote without it keeps one per screen.
  */
 const VOTER_LAYOUT_KEY = 'voterLayout'
 const ONE_BY_ONE = 'oneByOne'
@@ -42,9 +41,9 @@ export const voterQuestionsChoice = (
   questions: readonly WithMetadata[] | null | undefined
 ): VoterQuestionsChoice | null => firstChoice(questions, VOTER_QUESTIONS_KEY, [ALL, OPEN])
 
-/** The vote is paused and its voters see the open set of questions together on one screen. */
+/** Voters see the open questions together on one screen, whether or not the vote started paused. */
 export const showsOpenSetTogether = (process: VotingProcessResponse | null | undefined): boolean =>
-  isQuestionByQuestion(process) && voterLayoutChoice(process?.questions) === TOGETHER
+  voterLayoutChoice(process?.questions) === TOGETHER
 
 /** The vote is paused and its voters see every question, not only the open ones. */
 export const showsAllQuestions = (process: VotingProcessResponse | null | undefined): boolean =>
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/utils/voter-layout.test.ts`
Expected: `Tests  238 passed (238)`
Then `npx vitest run src/components/Process/voter src/utils/voter-layout.test.ts src/components/Process/Dashboard`: only the 7 pre-existing act() failures.

Step 3: commit
`git -c commit.gpgsign=false commit -m "feat(voter): show a together vote that did not start paused on one screen" -- src/components/Process/voter/VoterFlowProvider.room.test.tsx src/components/Process/voter/VoterFlowProvider.tsx src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/voter-flow.ts src/utils/voter-layout.test.ts src/utils/voter-layout.ts`

Interfaces this task provides to later tasks: `VoterFacts.togetherClassic?: boolean`; the room test mock's `sdk.status`.

### Task 5: Row 6: every question on one screen (`roomAll`)
Model: strong   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/components/Process/voter/voter-flow.ts, VoterFlowProvider.tsx, flow-context.ts, VoterView.tsx, room.ts, test-flow.tsx, parts/RoomCastControls.tsx, parts/RoomRail.tsx, new parts/QuestionReadOnly.tsx, new screens/RoomAllScreen.tsx (+test), tests, locales
Goal: AC4 row 6, AC5, AC11: screen kind `roomAll` (fact `allQuestions = togetherSet && showsAllQuestions`), first in the room, also while a cast is sent; it lists every question the voter may vote, the `roomGroup` ones answerable, the rest read-only (`QuestionReadOnly`) with their state line; one cast through `castGroup`, which sends exactly `roomGroup` (`castQuestion(index, exact)`); no skip, no park; constant key; one polite live region. New keys `voter.room.open_now`, `voter.room.you_voted`.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-5.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.room.test.tsx b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
index e987e97f..89d0e915 100644
--- a/src/components/Process/voter/VoterFlowProvider.room.test.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
@@ -35,6 +35,8 @@ const sdk = vi.hoisted(() => ({
   status: 'ONGOING',
   // The creator's layout choice, on every question's metadata (`voterLayout`); unset for a vote that predates it.
   voterLayout: undefined as 'together' | undefined,
+  // Which questions its voters see (`voterQuestions`); unset for a vote that predates it.
+  voterQuestions: undefined as 'all' | undefined,
   endDate: '2099-12-01T19:00:00.000Z',
   // The form's watcher `useOwnedAnswers` subscribes: calling it is how the flow hears a choice.
   watch: undefined as undefined | ((values: Record<string, unknown>, info: { name?: string }) => void),
@@ -75,7 +77,7 @@ vi.mock('@vocdoni/react-components', async (importOriginal) => {
   // One object per read, so a test that changes the read gives the provider a new process, as a poll would.
   let cached: { key: string; value: unknown } | undefined
   const electionOf = () => {
-    const key = `${sdk.q3Votes}|${sdk.statuses.join(',')}|${sdk.endDate}|${sdk.initialStatus}|${sdk.voterLayout}`
+    const key = `${sdk.q3Votes}|${sdk.statuses.join(',')}|${sdk.endDate}|${sdk.initialStatus}|${sdk.voterLayout}|${sdk.voterQuestions}`
     if (cached?.key === key) return cached.value as ReturnType<typeof build>
     const value = build()
     cached = { key, value }
@@ -83,7 +85,13 @@ vi.mock('@vocdoni/react-components', async (importOriginal) => {
   }
   const ended = (status: string, at: string) => (['RESULTS', 'ENDED'].includes(status) ? at : undefined)
   const withLayout = (metadata?: Record<string, unknown>) =>
-    sdk.voterLayout ? { ...metadata, voterLayout: sdk.voterLayout } : metadata
+    sdk.voterLayout || sdk.voterQuestions
+      ? {
+          ...metadata,
+          ...(sdk.voterLayout ? { voterLayout: sdk.voterLayout } : {}),
+          ...(sdk.voterQuestions ? { voterQuestions: sdk.voterQuestions } : {}),
+        }
+      : metadata
   const build = () => ({
     id: 'p1',
     initialStatus: sdk.initialStatus,
@@ -217,6 +225,7 @@ beforeEach(() => {
   sdk.clearErrors.mockClear()
   sdk.q3Votes = 0
   sdk.voterLayout = undefined
+  sdk.voterQuestions = undefined
   vi.restoreAllMocks()
   sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
   sdk.initialStatus = 'PAUSED'
@@ -1150,3 +1159,64 @@ describe('VoterFlowProvider, an open set shown together (voterLayout together)',
     expect(probe.current?.screen).toEqual({ kind: 'roomVoted', index: 0, record: 'recorded', set: [0, 1, 2] })
   })
 })
+
+describe('VoterFlowProvider, every question on one screen (voterLayout together, voterQuestions all)', () => {
+  beforeEach(() => {
+    sdk.voterLayout = 'together'
+    sdk.voterQuestions = 'all'
+  })
+
+  it('casts only the open questions, whatever answers the disabled ones hold', async () => {
+    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
+    await renderFlow()
+    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
+    // Question 1 (closed, voted) and 3 (to open) hold answers too: neither is sent.
+    act(() => sdk.watch?.({ '0': '1' }, { name: '0' }))
+    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
+    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
+    await act(async () => {
+      await probe.current?.castGroup()
+    })
+    expect(sdk.vote).toHaveBeenCalledTimes(1)
+    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
+  })
+
+  it('a question that closes while answered stays on the same screen and is left out of the cast', async () => {
+    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
+    const { reread } = await renderFlow()
+    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
+    act(() => sdk.watch?.({ '2': '1' }, { name: '2' }))
+    sdk.statuses = ['RESULTS', 'ONGOING', 'RESULTS']
+    reread()
+    await waitFor(() => expect(probe.current?.facts.room?.questions[2].state).toBe('closed'))
+    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
+    await act(async () => {
+      await probe.current?.castGroup()
+    })
+    expect(sdk.vote.mock.calls[0][0]).toEqual({ '1': '0' })
+  })
+
+  it('casts nothing when no question is open', async () => {
+    sdk.statuses = ['RESULTS', 'PAUSED', 'PAUSED']
+    await renderFlow()
+    expect(probe.current?.screen).toEqual({ kind: 'roomAll' })
+    await act(async () => {
+      await probe.current?.castGroup()
+    })
+    expect(sdk.vote).not.toHaveBeenCalled()
+  })
+
+  it('a vote with one question left keeps the single room question', async () => {
+    sdk.statuses = ['CANCELED', 'CANCELED', 'ONGOING']
+    sdk.checkVoted = []
+    await renderFlow()
+    expect(probe.current?.screen.kind).not.toBe('roomAll')
+  })
+
+  it('without the together layout, every question stays one per screen', async () => {
+    sdk.voterLayout = undefined
+    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
+    await renderFlow()
+    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+  })
+})
diff --git a/src/components/Process/voter/room.test.ts b/src/components/Process/voter/room.test.ts
index e010fa47..bf5f7546 100644
--- a/src/components/Process/voter/room.test.ts
+++ b/src/components/Process/voter/room.test.ts
@@ -180,6 +180,7 @@ describe('room helpers', () => {
   it('lists the room screens', () => {
     expect([...ROOM_SCREENS].sort()).toEqual(
       [
+        'roomAll',
         'roomClosedVoted',
         'roomMissed',
         'roomNone',
diff --git a/src/components/Process/voter/screens/RoomAllScreen.test.tsx b/src/components/Process/voter/screens/RoomAllScreen.test.tsx
new file mode 100644
index 00000000..90d29a95
--- /dev/null
+++ b/src/components/Process/voter/screens/RoomAllScreen.test.tsx
@@ -0,0 +1,135 @@
+import { fireEvent, screen, waitFor } from '@testing-library/react'
+import type { ReactNode } from 'react'
+import { render } from '~src/test-utils'
+import { VoterFlowContext, type VoterFlow } from '../flow-context'
+import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
+import { initialVoterState } from '../voter-flow'
+import { RoomAllScreen } from './RoomAllScreen'
+
+vi.mock('../parts/QuestionBody', () => ({
+  QuestionBody: ({ index, kicker, helpId }: { index: number; kicker?: ReactNode; helpId?: string }) => (
+    <div>
+      {kicker}
+      <h2>Question {index + 1}</h2>
+      <div id={helpId}>voter.question.help_single</div>
+    </div>
+  ),
+}))
+
+const fourQuestions = testElection({
+  questions: [1, 2, 3, 4].map((n) => ({
+    id: `q${n}`,
+    title: { default: `Question ${n}` },
+    description: { default: `About ${n}` },
+    choices: [
+      { title: { default: `Yes ${n}` }, value: 0 },
+      { title: { default: `No ${n}` }, value: 1 },
+    ],
+    type: 'singlechoice',
+    status: 'ONGOING',
+  })),
+})
+
+const room = (over: Partial<ReturnType<typeof testRoom>> = {}) => {
+  const base = testRoom([['closed', 'recorded'], 'open', 'open', 'toOpen'])
+  return { ...base, ...over }
+}
+const flowWith = (over: Parameters<typeof testFlow>[0] = {}) =>
+  testFlow({
+    screen: { kind: 'roomAll' },
+    election: fourQuestions,
+    facts: testFacts({ room: room(), answered: [true, true, true, false], questionCount: 4 }),
+    state: { ...initialVoterState, answers: { '1': '0', '2': '1' }, sent: { '0': '1' } },
+    ...over,
+  })
+
+describe('every question on one screen (roomAll)', () => {
+  it('lists every question in order: the open ones to answer, the rest read-only with their state', () => {
+    renderWithFlow(<RoomAllScreen />, flowWith())
+    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'roomAll')
+    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.open_title_set')
+    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
+      'Question 1',
+      'Question 2',
+      'Question 3',
+      'Question 4',
+    ])
+    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(2)
+    expect(screen.getByText('voter.room.state.closed')).toBeInTheDocument()
+    expect(screen.getByText('voter.room.state.waiting')).toBeInTheDocument()
+    expect(screen.getByText('About 4')).toBeInTheDocument()
+    for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled()
+    // No skip and no way back to the room.
+    expect(screen.queryByRole('button', { name: 'voter.room.skip_set' })).not.toBeInTheDocument()
+    expect(screen.queryByRole('button', { name: 'voter.back' })).not.toBeInTheDocument()
+  })
+
+  it('says which questions are open in a polite live region', () => {
+    renderWithFlow(<RoomAllScreen />, flowWith())
+    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('voter.room.open_now')
+  })
+
+  it('leaves out the questions this voter may not vote', () => {
+    const ineligible = room()
+    ineligible.questions[3] = { ...ineligible.questions[3], eligible: false }
+    renderWithFlow(<RoomAllScreen />, flowWith({ facts: testFacts({ room: ineligible, questionCount: 4 }) }))
+    expect(screen.queryByRole('heading', { name: 'Question 4' })).not.toBeInTheDocument()
+  })
+
+  it('shows the answer this session sent for a voted question, and none once the session forgot it', () => {
+    const { unmount } = renderWithFlow(<RoomAllScreen />, flowWith())
+    expect(screen.getByText('voter.room.you_voted')).toBeInTheDocument()
+    unmount()
+    renderWithFlow(<RoomAllScreen />, flowWith({ state: { ...initialVoterState, answers: { '1': '0', '2': '1' } } }))
+    expect(screen.queryByText('voter.room.you_voted')).not.toBeInTheDocument()
+  })
+
+  it('casts the open questions once they are all answered', async () => {
+    const flow = flowWith()
+    renderWithFlow(<RoomAllScreen />, flow)
+    await waitFor(() => expect(screen.getByTestId('voter-cast')).not.toHaveAttribute('aria-disabled'), {
+      timeout: 3000,
+    })
+    fireEvent.click(screen.getByTestId('voter-cast'))
+    expect(flow.castGroup).toHaveBeenCalledTimes(1)
+  })
+
+  it('keeps the cast off with nothing open, and says so', () => {
+    const none = testRoom([['closed', 'recorded'], 'toOpen', 'toOpen', 'toOpen'])
+    const flow = flowWith({ facts: testFacts({ room: none, answered: [true, false, false, false], questionCount: 4 }) })
+    renderWithFlow(<RoomAllScreen />, flow)
+    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.none_title')
+    const cast = screen.getByTestId('voter-cast')
+    expect(cast).toHaveAttribute('aria-disabled', 'true')
+    expect(document.getElementById(cast.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
+      'voter.room.none_body'
+    )
+    fireEvent.click(cast)
+    expect(flow.castGroup).not.toHaveBeenCalled()
+  })
+
+  it('a paused vote shows every question disabled with the paused notice', () => {
+    const paused = testRoom([['closed', 'recorded'], 'paused', 'paused', 'toOpen'], 'paused')
+    renderWithFlow(<RoomAllScreen />, flowWith({ facts: testFacts({ room: paused, questionCount: 4 }) }))
+    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('voter.room.paused_title_set')
+    expect(screen.queryByText('voter.room.open_label')).not.toBeInTheDocument()
+    expect(screen.getAllByText('voter.room.state.paused')).toHaveLength(2)
+  })
+
+  it('a question that closes turns read-only in place, without remounting the screen', () => {
+    const flow = flowWith()
+    const ui = (value: VoterFlow) => (
+      <VoterFlowContext.Provider value={value}>
+        <RoomAllScreen />
+      </VoterFlowContext.Provider>
+    )
+    const { rerender } = render(ui(flow))
+    const heading = screen.getByRole('heading', { level: 1 })
+    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(2)
+    const closed = testRoom([['closed', 'recorded'], 'open', 'closed', 'toOpen'])
+    rerender(ui({ ...flow, facts: testFacts({ room: closed, answered: [true, true, true, false], questionCount: 4 }) }))
+    expect(screen.getByRole('heading', { level: 1 })).toBe(heading)
+    expect(screen.getAllByText('voter.room.open_label')).toHaveLength(1)
+    expect(screen.getByText('voter.room.state.closed_missed')).toBeInTheDocument()
+  })
+})
diff --git a/src/components/Process/voter/test-flow.tsx b/src/components/Process/voter/test-flow.tsx
index 044bb979..63fe1e66 100644
--- a/src/components/Process/voter/test-flow.tsx
+++ b/src/components/Process/voter/test-flow.tsx
@@ -101,6 +101,7 @@ export const testFlow = (over: Partial<VoterFlow> = {}): VoterFlow => ({
   skip: vi.fn(),
   resume: vi.fn(),
   castQuestion: vi.fn(async () => undefined),
+  castGroup: vi.fn(async () => undefined),
   leaveReceipt: vi.fn(),
   form: null,
   ...over,
diff --git a/src/components/Process/voter/voter-flow.test.ts b/src/components/Process/voter/voter-flow.test.ts
index 12f13090..eeaa6a44 100644
--- a/src/components/Process/voter/voter-flow.test.ts
+++ b/src/components/Process/voter/voter-flow.test.ts
@@ -1032,6 +1032,41 @@ describe('deriveVoterScreen: question by question (boards V4VoterWideLive, M4Vot
     })
   })
 
+  describe('every question on one screen (allQuestions: a paused together vote that shows every question)', () => {
+    const all = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
+      qbq(room, { openSetTogether: true, allQuestions: true, ...over })
+
+    it('replaces every room frame while the vote runs', () => {
+      const rooms = [
+        roomOf([['closed', 'recorded', 1], 'open', 'toOpen']),
+        roomOf([['closed', 'recorded', 1], 'open', 'open']),
+        roomOf([['closed', 'recorded', 1], ['open', 'recorded'], 'toOpen']),
+        roomOf([['closed', 'none', 1], 'toOpen', 'toOpen']),
+        roomOf(['toOpen', 'toOpen', 'toOpen'], 'ready'),
+        roomOf([['closed', 'recorded', 1], 'paused', 'paused'], 'paused'),
+      ]
+      for (const room of rooms) expect(screen(all(room))).toEqual({ kind: 'roomAll' })
+      const open = roomOf(['open', 'open', 'toOpen'])
+      expect(screen(all(open), { skipped: ['q1', 'q2'] })).toEqual({ kind: 'roomAll' })
+      expect(screen(all(open), { parked: 'q1,q2' })).toEqual({ kind: 'roomAll' })
+    })
+
+    it('stays on screen while a cast is sent, so the screen is never remounted', () => {
+      expect(screen(all(roomOf(['open', 'open', 'toOpen'])), {})).toEqual({ kind: 'roomAll' })
+      expect(screen({ ...all(roomOf(['open', 'open', 'toOpen'])), voting: true })).toEqual({ kind: 'roomAll' })
+    })
+
+    it('leaves what comes before the room as it was: identification, the end and the results', () => {
+      const room = roomOf([['closed', 'recorded', 1], 'open', 'toOpen'])
+      expect(screen(all(room, { connected: false }))).toEqual({ kind: 'identify' })
+      expect(screen(all(room, { endedBySchedule: true }))).toEqual({ kind: 'closed' })
+      expect(screen(all(room), { viewResults: true })).toEqual({ kind: 'results', state: 'hidden' })
+      expect(screen(all(roomOf([['closed', 'recorded', 1], 'closed', 'closed'], 'closed')))).toEqual({
+        kind: 'alreadyVoted',
+      })
+    })
+  })
+
   describe('a vote that did not start paused shown together (togetherClassic: the classic welcome and end wrap it)', () => {
     const together = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
       qbq(room, { openSetTogether: true, togetherClassic: true, ...over })
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/components/Process/voter/screens/RoomAllScreen.test.tsx src/components/Process/voter/room.test.ts`
Expected: `Error: Failed to resolve import "./RoomAllScreen"` and `AssertionError: expected { Object (kind, index, ...) } to deeply equal { kind: 'roomAll' }`; `Tests  6 failed | 262 passed (268)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.tsx b/src/components/Process/voter/VoterFlowProvider.tsx
index 8950bafb..f009df89 100644
--- a/src/components/Process/voter/VoterFlowProvider.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.tsx
@@ -25,7 +25,7 @@ import type { ProcessBrand } from '~utils/process-brand'
 import { useNow } from '~utils/use-now'
 import { deriveQuestionState, deriveVoteState, hasEndedBySchedule } from '~utils/vote-state'
 import { voterSeesQuestionResult, voterSeesResults } from '~utils/voter-results'
-import { showsOpenSetTogether } from '~utils/voter-layout'
+import { showsAllQuestions, showsOpenSetTogether } from '~utils/voter-layout'
 import { VoterFlowContext, type VoterFlow } from './flow-context'
 import { VOTER_CLOCK_TOLERANCE_MS, VOTER_POLL_MS, VOTER_STATE_GRACE_MS } from './live'
 import { useOwnedAnswers } from './use-owned-answers'
@@ -304,6 +304,8 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
   const togetherSet =
     together && !!roomFacts && roomFacts.questions.filter((question) => question.state !== 'canceled').length > 1
   const room = roomFacts && (roomNeeded(roomFacts.questions) || togetherSet) && !classicPause ? roomFacts : null
+  // A paused together vote that shows every question has one frame for all of it (`roomAll`).
+  const allQuestions = togetherSet && showsAllQuestions(election)
 
   // The open set's key: a parked frame belongs to the set it was left on, so a changed set forgets it.
   const openKey = room ? roomGroupKey(room.questions) || null : null
@@ -333,6 +335,7 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     room,
     openSetTogether: together,
     togetherClassic,
+    allQuestions,
     byQuestion: !!election && isQuestionByQuestion(election),
     // `hydrating ||`: the first client render repeats the server's HTML, which read the server's own clock.
     endedBySchedule: (hydrating || clockTrusted) && (endPassed || (!!election && hasEndedBySchedule(election, now))),
@@ -491,12 +494,13 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
 
   // The open set's cast: the open questions this voter may vote (answered in the form) and the question the cast was
   // pressed on. Only the asked set's answers are sent: the room leaves out the questions this voter may not vote.
+  // `exact`: the open set alone, never the question pressed on (every question on one screen lists closed ones too).
   const castQuestion = useCallback(
-    async (index: number) => {
+    async (index: number, exact = false) => {
       const roomQuestions = latestRoom.current?.questions ?? []
       const sorted = (members: number[]) => [...new Set(members)].sort((x, y) => x - y)
       // The questions this cast answers: the open ones this voter may vote, and the one pressed on if it has closed.
-      const askedSet = sorted([...roomGroup(roomQuestions), index])
+      const askedSet = sorted(exact ? roomGroup(roomQuestions) : [...roomGroup(roomQuestions), index])
       const question = questions[index]
       if (!question || castingRef.current || voting) return
       // A refusal sends nothing, but never passes in silence: the question says why, as a failed cast does.
@@ -688,6 +692,10 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     skip: (index) => groupIdsOf(index).forEach((questionId) => dispatch({ type: 'skip', questionId })),
     resume: (index) => groupIdsOf(index).forEach((questionId) => dispatch({ type: 'resume', questionId })),
     castQuestion,
+    castGroup: async () => {
+      const group = roomGroup(latestRoom.current?.questions ?? [])
+      if (group.length) await castQuestion(group[0], true)
+    },
     casting,
     signOut,
     showResults: (on) => dispatch({ type: 'viewResults', on }),
diff --git a/src/components/Process/voter/VoterView.tsx b/src/components/Process/voter/VoterView.tsx
index 2498ccd2..f1451e60 100644
--- a/src/components/Process/voter/VoterView.tsx
+++ b/src/components/Process/voter/VoterView.tsx
@@ -18,6 +18,7 @@ import { QuestionScreen } from './screens/QuestionScreen'
 import { ReceiptScreen } from './screens/ReceiptScreen'
 import { ResultsScreen } from './screens/ResultsScreen'
 import { RoomQuestionScreen } from './screens/RoomQuestionScreen'
+import { RoomAllScreen } from './screens/RoomAllScreen'
 import { RoomSetScreen } from './screens/RoomSetScreen'
 import {
   RoomClosedVotedScreen,
@@ -59,6 +60,7 @@ const COLUMN: Partial<Record<VoterScreenKind, VoterShellColumn>> = {
   roomOpen: 'rail',
   roomQuestion: 'rail',
   roomSet: 'rail',
+  roomAll: 'rail',
   roomVoted: 'rail',
   roomSkipped: 'rail',
   roomMissed: 'rail',
@@ -116,6 +118,9 @@ const Screen = ({ screen }: { screen: VoterScreen }) => {
       return <RoomQuestionScreen key={screen.index} index={screen.index} paused={screen.paused} />
     case 'roomSet':
       return <RoomSetScreen key={screen.set.join(',')} set={screen.set} paused={screen.paused} />
+    // One key for the whole vote: a question opening, closing or being cast changes it in place.
+    case 'roomAll':
+      return <RoomAllScreen />
     case 'roomVoted':
       return (
         <RoomVotedScreen
diff --git a/src/components/Process/voter/flow-context.ts b/src/components/Process/voter/flow-context.ts
index 17b12418..067b76fa 100644
--- a/src/components/Process/voter/flow-context.ts
+++ b/src/components/Process/voter/flow-context.ts
@@ -59,6 +59,8 @@ export type VoterFlow = {
   form: readonly number[] | null
   /** Question by question: "Emet el vot" casts the open set the question belongs to, all its answers in one call (SDK #118). */
   castQuestion: (index: number) => Promise<void>
+  /** Every question on one screen: casts the open questions this voter may vote, exactly those, read when pressed. */
+  castGroup: () => Promise<void>
   /** Leaves "Comprova el teu vot" for the closed screen again. */
   leaveReceipt: () => void
 }
diff --git a/src/components/Process/voter/parts/QuestionReadOnly.tsx b/src/components/Process/voter/parts/QuestionReadOnly.tsx
new file mode 100644
index 00000000..6aaf4897
--- /dev/null
+++ b/src/components/Process/voter/parts/QuestionReadOnly.tsx
@@ -0,0 +1,84 @@
+import { Box, Heading, useSlotRecipe } from '@chakra-ui/react'
+import { getQuestionChoiceMeta, hasExtendedChoiceMeta, QuestionChoice } from '@vocdoni/react-components'
+import { useTranslation } from 'react-i18next'
+import { Markdown } from '~components/ui/Markdown'
+import { useVoterFlow } from '../flow-context'
+import { describeAnswer, textOf } from '../format'
+import { roomRowOf } from '../room'
+import { isRoomCast } from '../voter-flow'
+import { questionTitleId } from '../voter-components'
+import { WillVoteHint } from './RoomCastControls'
+import { noteText } from './RoomRail'
+import { ScreenHeading, ScreenKicker } from './ScreenParts'
+import { VoterDescription } from './VoterDescription'
+
+/**
+ * A question the voter cannot answer now, read-only: its state, title, description and options, disabled. A question
+ * cast in this session names the answer it sent; after a reload nothing holds it, and its state says voted alone.
+ * `heading`: the screen's own h1 (one question on the screen), else an h2 among others.
+ */
+export const QuestionReadOnly = ({ index, heading = false }: { index: number; heading?: boolean }) => {
+  const { t } = useTranslation()
+  const { election, facts, state, moved } = useVoterFlow()
+  const styles = useSlotRecipe({ key: 'ElectionQuestions' })({ layout: 'voter' })
+  const question = election.questions[index]
+  const entry = facts.room?.questions[index]
+  const note = entry ? roomRowOf(entry, state.skipped.includes(entry.id)).note : null
+  const title = textOf(question.title as Parameters<typeof textOf>[0])
+  const description = textOf(question.description as Parameters<typeof textOf>[0])
+  const titleId = questionTitleId(String(index))
+  const sent =
+    entry && isRoomCast(entry)
+      ? describeAnswer(
+          question,
+          state.sent[String(index)],
+          {
+            blank: t('voter.question.blank'),
+            ranked: (position: number, label: string) => t('voter.answer.ranked_item', { position, label }),
+          },
+          { positions: true }
+        )
+      : ''
+  const grid = question.choices.some((choice) => !!getQuestionChoiceMeta(choice).image)
+  const presentation = question.choices.some(hasExtendedChoiceMeta) ? 'extended' : 'basic'
+
+  return (
+    <>
+      {note && <ScreenKicker>{noteText(t, note)}</ScreenKicker>}
+      {heading ? (
+        <ScreenHeading focus={moved} id={titleId}>
+          {title}
+        </ScreenHeading>
+      ) : (
+        <Heading as='h2' id={titleId} textStyle='ballot-open-title' mt='1.5'>
+          {title}
+        </Heading>
+      )}
+      {description ? (
+        <VoterDescription mt='2.5'>
+          <Markdown>{description}</Markdown>
+        </VoterDescription>
+      ) : null}
+      <Box css={styles.container}>
+        <Box role='group' aria-labelledby={titleId} aria-disabled css={styles.stack}>
+          {question.choices.map((choice) => (
+            <QuestionChoice
+              key={choice.value}
+              choice={choice}
+              value={String(choice.value)}
+              controlType='radio'
+              selectionMode='single'
+              presentation={presentation}
+              compact={!grid}
+              dataAttrs={{ 'data-layout': grid ? 'grid' : 'list' }}
+              selected={false}
+              disabled
+              onSelect={() => undefined}
+            />
+          ))}
+        </Box>
+      </Box>
+      <WillVoteHint answer={sent} sent />
+    </>
+  )
+}
diff --git a/src/components/Process/voter/parts/RoomCastControls.tsx b/src/components/Process/voter/parts/RoomCastControls.tsx
index 4f4d3df6..f9e66474 100644
--- a/src/components/Process/voter/parts/RoomCastControls.tsx
+++ b/src/components/Process/voter/parts/RoomCastControls.tsx
@@ -76,16 +76,17 @@ export const RoomCastError = ({ failed }: { failed: boolean }) => {
   )
 }
 
-/** What the ballot will send, named in its answer. Nothing when no answer is shown. */
-export const WillVoteHint = ({ answer }: { answer: string }) => {
+/** What the ballot will send, or (`sent`) what this session sent, named in its answer. Nothing when none is shown. */
+export const WillVoteHint = ({ answer, sent = false }: { answer: string; sent?: boolean }) => {
   if (!answer) return null
+  const components = { answer: <Text as='strong' color='fg' fontWeight='semibold' /> }
   return (
     <ScreenHint>
-      <Trans
-        i18nKey='voter.room.will_vote'
-        values={{ answer }}
-        components={{ answer: <Text as='strong' color='fg' fontWeight='semibold' /> }}
-      />
+      {sent ? (
+        <Trans i18nKey='voter.room.you_voted' values={{ answer }} components={components} />
+      ) : (
+        <Trans i18nKey='voter.room.will_vote' values={{ answer }} components={components} />
+      )}
     </ScreenHint>
   )
 }
diff --git a/src/components/Process/voter/parts/RoomRail.tsx b/src/components/Process/voter/parts/RoomRail.tsx
index 944fd262..939eef89 100644
--- a/src/components/Process/voter/parts/RoomRail.tsx
+++ b/src/components/Process/voter/parts/RoomRail.tsx
@@ -9,7 +9,7 @@ import { formatQuestionNumbers, textOf } from '../format'
 import { roomProgress, roomRail, type RoomNote, type RoomProgress, type RoomRailExpanded } from '../room'
 
 // Literal keys, so the extractor sees every one.
-const noteText = (t: TFunction, note: RoomNote): string => {
+export const noteText = (t: TFunction, note: RoomNote): string => {
   switch (note) {
     case 'waiting':
       return t('voter.room.state.waiting')
diff --git a/src/components/Process/voter/room.ts b/src/components/Process/voter/room.ts
index f448e258..9032a5e5 100644
--- a/src/components/Process/voter/room.ts
+++ b/src/components/Process/voter/room.ts
@@ -1,5 +1,5 @@
 import type { RoomFacts, RoomQuestion, VoterScreen, VoterScreenKind } from './voter-flow'
-import { isRoomCast, isRoomEligible } from './voter-flow'
+import { isRoomCast, isRoomEligible, roomGroup } from './voter-flow'
 
 // The question-by-question rail and strip (boards V4VoterWideLive / M4VoterLive 0 to 4 and 1b; rulings R6, R7).
 
@@ -26,6 +26,7 @@ export const ROOM_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKin
   'roomOpen',
   'roomQuestion',
   'roomSet',
+  'roomAll',
   'roomVoted',
   'roomSkipped',
   'roomMissed',
@@ -186,6 +187,12 @@ export const roomProgress = (room: RoomFacts, screen: VoterScreen): RoomProgress
     // An open set on one screen: its place is the set's last question (the line runs to it).
     case 'roomSet':
       return at(screen.paused ? 'paused' : 'open', screen.set[screen.set.length - 1])
+    // Every question on one screen: the line runs to the last open one, or to the closed ones when none is open.
+    case 'roomAll': {
+      const group = roomGroup(room.questions)
+      if (group.length) return at('open', group[group.length - 1])
+      return { kind: 'none', current: 0, closed, total, value: closed }
+    }
     // Several open questions cast together: the strip names them, and its line runs to the set's last question.
     case 'roomVoted': {
       const lost = screen.record === 'lost'
diff --git a/src/components/Process/voter/screens/RoomAllScreen.tsx b/src/components/Process/voter/screens/RoomAllScreen.tsx
new file mode 100644
index 00000000..504e5ed8
--- /dev/null
+++ b/src/components/Process/voter/screens/RoomAllScreen.tsx
@@ -0,0 +1,102 @@
+import { Box, VisuallyHidden } from '@chakra-ui/react'
+import { useId } from 'react'
+import { useTranslation } from 'react-i18next'
+import { useVoterFlow } from '../flow-context'
+import { describeAnswer, formatQuestionNumbers } from '../format'
+import { PausedNotice } from '../parts/PausedNotice'
+import { QuestionBody } from '../parts/QuestionBody'
+import { QuestionReadOnly } from '../parts/QuestionReadOnly'
+import { RoomCastButton, RoomCastError, RoomCastNote, WillVoteHint } from '../parts/RoomCastControls'
+import { ScreenHeading, ScreenKicker, VoterScreenFrame } from '../parts/ScreenParts'
+import { VoterActionBar } from '../parts/VoterActionBar'
+import { isRoomEligible, roomGroup } from '../voter-flow'
+
+/**
+ * Every question this voter may vote on one screen (`roomAll`): the open ones answerable, the rest read-only with their
+ * state. One "Emet el vot" casts exactly the open ones (`castGroup`); no skip and no "Enrere". The screen is never
+ * remounted while the vote runs, so a question that opens or closes changes in place and the live region says so.
+ */
+export const RoomAllScreen = () => {
+  const { t, i18n } = useTranslation()
+  const { election, facts, state, moved, lockedNotice, castGroup } = useVoterFlow()
+  const questions = facts.room?.questions ?? []
+  const group = roomGroup(questions)
+  const paused = facts.room?.voteState === 'paused'
+  const ready = !paused && group.length > 0 && group.every((index) => facts.answered[index])
+  const failed = state.castError !== null
+  const baseId = useId()
+  const helpIdOf = (index: number) => `${baseId}-help-${index}`
+  const noteId = useId()
+  const reason =
+    paused || !group.length
+      ? noteId
+      : !ready
+        ? group
+            .filter((index) => !facts.answered[index])
+            .map(helpIdOf)
+            .join(' ')
+        : undefined
+
+  return (
+    <VoterScreenFrame kind='roomAll' privateContent>
+      {paused && <PausedNotice />}
+      <ScreenKicker>{t('voter.room.kicker_set')}</ScreenKicker>
+      <ScreenHeading focus={moved}>
+        {paused
+          ? t('voter.room.paused_title_set')
+          : group.length
+            ? t('voter.room.open_title_set')
+            : t('voter.room.none_title')}
+      </ScreenHeading>
+      <VisuallyHidden aria-live='polite'>
+        {group.length
+          ? t('voter.room.open_now', {
+              numbers: formatQuestionNumbers(
+                group.map((index) => index + 1),
+                i18n.language
+              ),
+            })
+          : t('voter.room.none_title')}
+      </VisuallyHidden>
+      {questions.map((question, index) => {
+        if (!isRoomEligible(question)) return null
+        if (!group.includes(index)) {
+          return (
+            <Box key={question.id} mt='10'>
+              <QuestionReadOnly index={index} />
+            </Box>
+          )
+        }
+        const notice = lockedNotice(question.id)
+        const answer = notice
+          ? ''
+          : describeAnswer(election.questions[index], state.answers[String(index)], {
+              blank: t('voter.question.blank'),
+              ranked: () => '',
+            })
+        return (
+          <Box key={question.id} mt='10'>
+            <QuestionBody
+              index={index}
+              inSet
+              helpId={helpIdOf(index)}
+              kicker={<ScreenKicker>{t('voter.room.open_label', { number: index + 1 })}</ScreenKicker>}
+            />
+            <WillVoteHint answer={answer} />
+          </Box>
+        )
+      })}
+      <RoomCastError failed={failed} />
+      <VoterActionBar
+        primary={<RoomCastButton ready={ready} failed={failed} describedBy={reason} onCast={() => void castGroup()} />}
+        note={
+          paused || group.length ? (
+            <RoomCastNote id={noteId} paused={paused} />
+          ) : (
+            <span id={noteId}>{t('voter.room.none_body')}</span>
+          )
+        }
+      />
+    </VoterScreenFrame>
+  )
+}
diff --git a/src/components/Process/voter/voter-flow.ts b/src/components/Process/voter/voter-flow.ts
index 8ba9aa35..93b7ed09 100644
--- a/src/components/Process/voter/voter-flow.ts
+++ b/src/components/Process/voter/voter-flow.ts
@@ -39,7 +39,8 @@ export type RoomFacts = { voteState: VoteState; questions: RoomQuestion[] }
  * V4VoterWideLive / M4VoterLive): 0 `roomNotStarted`, 1 `roomOpen`, 2 `roomQuestion` (paused: V4VoterWideMore 2),
  * 3 `roomVoted`, 3b `roomSkipped`, 3c `roomMissed`, 4 `roomNone`. When the creator shows each closed question's
  * result to voters: 3d `roomMissed` with `result`, 3e `roomClosedVoted`. A together vote's open set of two or more is
- * `roomSet` on one screen, and its cast is 3 `roomVoted` with `set`. `results` is SP5's (V4VoterWideMore 9 to 11).
+ * `roomSet` on one screen, and its cast is 3 `roomVoted` with `set`. A together vote that shows every question has one
+ * frame, `roomAll`, for all of it. `results` is SP5's (V4VoterWideMore 9 to 11).
  */
 export type VoterScreen =
   | { kind: 'identify'; notice?: 'sessionExpired' }
@@ -51,6 +52,8 @@ export type VoterScreen =
   | { kind: 'roomOpen'; index: number }
   // An open set of two or more questions the vote shows together: all its questions on one screen, cast once.
   | { kind: 'roomSet'; set: number[]; paused: boolean }
+  // Every question this voter may vote on one screen, the open ones answerable: the same frame for the whole vote.
+  | { kind: 'roomAll' }
   | { kind: 'roomQuestion'; index: number; paused: boolean }
   // Together, two or more open questions cast: `set` names them all (the screen says so, never one number).
   | { kind: 'roomVoted'; index: number; record: RoomRecord; set?: number[] }
@@ -92,6 +95,8 @@ export type VoterFacts = {
   openSetTogether?: boolean
   /** A together vote that did not start paused: the classic welcome comes before its room, the classic end after. */
   togetherClassic?: boolean
+  /** A paused together vote of two or more questions whose voters see every question: one frame, `roomAll`. */
+  allQuestions?: boolean
   /** The scheduled end has passed by the clock, or the end-instant timer fired. */
   endedBySchedule: boolean
   /** The vote was created question by question (started paused): its results wait for each question to close (R11). */
@@ -417,6 +422,7 @@ const DROP_FRAMES: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKind>([
   'roomVoted',
   'roomQuestion',
   'roomSet',
+  'roomAll',
   'roomClosedVoted',
   'roomNone',
   'roomMissed',
@@ -651,6 +657,7 @@ const deriveRoomScreen = (
     return questions.some(isRoomCast) ? { kind: 'alreadyVoted' } : { kind: 'closed' }
   }
   if (local.viewResults) return results
+  if (facts.allQuestions) return { kind: 'roomAll' }
   if (facts.togetherClassic) {
     // The cast that lands the last of them ends on the receipt (`castDone`); a voter back later reads the classic end.
     if (
@@ -733,7 +740,8 @@ export const deriveVoterScreen = (facts: VoterFacts, asked: VoterLocalState): Vo
   // Results the creator hid are never shown, whatever asked for them.
   const local = asked.viewResults && !facts.resultsShown ? { ...asked, viewResults: false } : asked
   if (!facts.loaded) return { kind: 'checking' }
-  if (facts.voting) return { kind: 'sending' }
+  // Every question on one screen keeps that screen while a cast is sent: it is never remounted while the vote runs.
+  if (facts.voting && !facts.allQuestions) return { kind: 'sending' }
   // One code is checked on the Explorer with no identification, from any screen that links to it ("Enrere" leaves).
   if (local.verifyReceipt) return { kind: 'verifyReceipt' }
   // A canceled vote wins over the receipt: if the vote is canceled after the voter casts, the page switches live.
diff --git a/src/i18n/locales/ca/common.json b/src/i18n/locales/ca/common.json
index d804e927..88496975 100644
--- a/src/i18n/locales/ca/common.json
+++ b/src/i18n/locales/ca/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "El teu vot val {{weight}}. Un cop emès no es pot canviar.",
       "open_label": "Pregunta {{number}}, oberta ara",
       "open_label_set": "Preguntes obertes ara",
+      "open_now": "Preguntes obertes ara: {{numbers}}",
       "open_title": "Hi ha una pregunta oberta",
       "open_title_set": "Hi ha preguntes obertes",
       "paused_label": "Pregunta {{number}}, en pausa",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Ja havies votat les preguntes {{numbers}} des d'un altre dispositiu.",
       "voted_title": "Vot emès a la pregunta {{number}}",
       "voted_title_set": "Vots emesos a aquestes preguntes",
-      "will_vote": "Votaràs: <answer>{{answer}}</answer>"
+      "will_vote": "Votaràs: <answer>{{answer}}</answer>",
+      "you_voted": "Has votat: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Autoritzant el vot",
diff --git a/src/i18n/locales/de/common.json b/src/i18n/locales/de/common.json
index 1afdb403..f6151175 100644
--- a/src/i18n/locales/de/common.json
+++ b/src/i18n/locales/de/common.json
@@ -2033,6 +2033,7 @@
       "note_weighted": "Deine Stimme zählt {{weight}}. Einmal abgegeben, lässt sie sich nicht mehr ändern.",
       "open_label": "Frage {{number}}, jetzt geöffnet",
       "open_label_set": "Jetzt geöffnete Fragen",
+      "open_now": "Jetzt geöffnete Fragen: {{numbers}}",
       "open_title": "Eine Frage ist geöffnet",
       "open_title_set": "Fragen sind geöffnet",
       "paused_label": "Frage {{number}}, pausiert",
@@ -2073,7 +2074,8 @@
       "voted_elsewhere_some_other": "Du hattest die Fragen {{numbers}} bereits auf einem anderen Gerät abgestimmt.",
       "voted_title": "Stimme zu Frage {{number}} abgegeben",
       "voted_title_set": "Stimmen zu diesen Fragen abgegeben",
-      "will_vote": "Du wählst: <answer>{{answer}}</answer>"
+      "will_vote": "Du wählst: <answer>{{answer}}</answer>",
+      "you_voted": "Du hast gewählt: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Stimme wird autorisiert",
diff --git a/src/i18n/locales/el/common.json b/src/i18n/locales/el/common.json
index d20af431..d595b8c4 100644
--- a/src/i18n/locales/el/common.json
+++ b/src/i18n/locales/el/common.json
@@ -2033,6 +2033,7 @@
       "note_weighted": "Η ψήφος σας μετράει {{weight}}. Μόλις υποβληθεί, δεν μπορεί να αλλάξει.",
       "open_label": "Ερώτηση {{number}}, ανοιχτή τώρα",
       "open_label_set": "Ερωτήσεις ανοιχτές τώρα",
+      "open_now": "Ερωτήσεις ανοιχτές τώρα: {{numbers}}",
       "open_title": "Μια ερώτηση είναι ανοιχτή",
       "open_title_set": "Οι ερωτήσεις είναι ανοιχτές",
       "paused_label": "Ερώτηση {{number}}, σε παύση",
@@ -2073,7 +2074,8 @@
       "voted_elsewhere_some_other": "Είχατε ήδη ψηφίσει στις ερωτήσεις {{numbers}} από άλλη συσκευή.",
       "voted_title": "Η ψήφος υποβλήθηκε στην ερώτηση {{number}}",
       "voted_title_set": "Οι ψήφοι υποβλήθηκαν σε αυτές τις ερωτήσεις",
-      "will_vote": "Θα ψηφίσετε: <answer>{{answer}}</answer>"
+      "will_vote": "Θα ψηφίσετε: <answer>{{answer}}</answer>",
+      "you_voted": "Ψηφίσατε: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Εξουσιοδότηση της ψήφου",
diff --git a/src/i18n/locales/en/common.json b/src/i18n/locales/en/common.json
index 46a34666..8d42c5f8 100644
--- a/src/i18n/locales/en/common.json
+++ b/src/i18n/locales/en/common.json
@@ -2033,6 +2033,7 @@
       "note_weighted": "Your vote counts {{weight}}. Once cast, it can't be changed.",
       "open_label": "Question {{number}}, open now",
       "open_label_set": "Questions open now",
+      "open_now": "Questions open now: {{numbers}}",
       "open_title": "A question is open",
       "open_title_set": "Questions are open",
       "paused_label": "Question {{number}}, paused",
@@ -2073,7 +2074,8 @@
       "voted_elsewhere_some_other": "You had already voted on questions {{numbers}} from another device.",
       "voted_title": "Vote cast on question {{number}}",
       "voted_title_set": "Votes cast on these questions",
-      "will_vote": "You will vote: <answer>{{answer}}</answer>"
+      "will_vote": "You will vote: <answer>{{answer}}</answer>",
+      "you_voted": "You voted: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Authorizing the vote",
diff --git a/src/i18n/locales/es/common.json b/src/i18n/locales/es/common.json
index cb880675..a1015ee3 100644
--- a/src/i18n/locales/es/common.json
+++ b/src/i18n/locales/es/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "Tu voto vale {{weight}}. Una vez emitido, no se puede cambiar.",
       "open_label": "Pregunta {{number}}, abierta ahora",
       "open_label_set": "Preguntas abiertas ahora",
+      "open_now": "Preguntas abiertas ahora: {{numbers}}",
       "open_title": "Hay una pregunta abierta",
       "open_title_set": "Hay preguntas abiertas",
       "paused_label": "Pregunta {{number}}, en pausa",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Ya habías votado las preguntas {{numbers}} desde otro dispositivo.",
       "voted_title": "Voto emitido en la pregunta {{number}}",
       "voted_title_set": "Votos emitidos en estas preguntas",
-      "will_vote": "Votarás: <answer>{{answer}}</answer>"
+      "will_vote": "Votarás: <answer>{{answer}}</answer>",
+      "you_voted": "Has votado: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Autorizando el voto",
diff --git a/src/i18n/locales/eu/common.json b/src/i18n/locales/eu/common.json
index e762b818..fac076ce 100644
--- a/src/i18n/locales/eu/common.json
+++ b/src/i18n/locales/eu/common.json
@@ -2033,6 +2033,7 @@
       "note_weighted": "Zure botoak {{weight}} balio du. Behin emanda, ezin da aldatu.",
       "open_label": "{{number}}. galdera, orain irekita",
       "open_label_set": "Orain irekita dauden galderak",
+      "open_now": "Orain irekita dauden galderak: {{numbers}}",
       "open_title": "Galdera bat irekita dago",
       "open_title_set": "Galderak irekita daude",
       "paused_label": "{{number}}. galdera, pausatuta",
@@ -2073,7 +2074,8 @@
       "voted_elsewhere_some_other": "{{numbers}} galderetan beste gailu batetik bozkatu zenuen jada.",
       "voted_title": "Botoa eman da {{number}}. galderan",
       "voted_title_set": "Botoak eman dira galdera hauetan",
-      "will_vote": "Hau bozkatuko duzu: <answer>{{answer}}</answer>"
+      "will_vote": "Hau bozkatuko duzu: <answer>{{answer}}</answer>",
+      "you_voted": "Hau bozkatu duzu: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Botoa baimentzen",
diff --git a/src/i18n/locales/fr/common.json b/src/i18n/locales/fr/common.json
index ce986513..88f6db69 100644
--- a/src/i18n/locales/fr/common.json
+++ b/src/i18n/locales/fr/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "Votre vote compte pour {{weight}}. Une fois émis, il ne peut plus être modifié.",
       "open_label": "Question {{number}}, ouverte maintenant",
       "open_label_set": "Questions ouvertes maintenant",
+      "open_now": "Questions ouvertes maintenant : {{numbers}}",
       "open_title": "Une question est ouverte",
       "open_title_set": "Des questions sont ouvertes",
       "paused_label": "Question {{number}}, en pause",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Vous aviez déjà voté sur les questions {{numbers}} depuis un autre appareil.",
       "voted_title": "Vote émis sur la question {{number}}",
       "voted_title_set": "Votes émis sur ces questions",
-      "will_vote": "Vous voterez : <answer>{{answer}}</answer>"
+      "will_vote": "Vous voterez : <answer>{{answer}}</answer>",
+      "you_voted": "Vous avez voté : <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Autorisation du vote",
diff --git a/src/i18n/locales/it/common.json b/src/i18n/locales/it/common.json
index 8f6dc5b7..422a920f 100644
--- a/src/i18n/locales/it/common.json
+++ b/src/i18n/locales/it/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "Il tuo voto vale {{weight}}. Una volta espresso, non si può cambiare.",
       "open_label": "Domanda {{number}}, aperta ora",
       "open_label_set": "Domande aperte ora",
+      "open_now": "Domande aperte ora: {{numbers}}",
       "open_title": "C'è una domanda aperta",
       "open_title_set": "Ci sono domande aperte",
       "paused_label": "Domanda {{number}}, in pausa",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Avevi già votato le domande {{numbers}} da un altro dispositivo.",
       "voted_title": "Voto espresso sulla domanda {{number}}",
       "voted_title_set": "Voti espressi su queste domande",
-      "will_vote": "Voterai: <answer>{{answer}}</answer>"
+      "will_vote": "Voterai: <answer>{{answer}}</answer>",
+      "you_voted": "Hai votato: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Autorizzazione del voto",
diff --git a/src/i18n/locales/pt-br/common.json b/src/i18n/locales/pt-br/common.json
index 2b9f0e4a..61648cd1 100644
--- a/src/i18n/locales/pt-br/common.json
+++ b/src/i18n/locales/pt-br/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "Seu voto vale {{weight}}. Depois de enviado, não pode ser alterado.",
       "open_label": "Pergunta {{number}}, aberta agora",
       "open_label_set": "Perguntas abertas agora",
+      "open_now": "Perguntas abertas agora: {{numbers}}",
       "open_title": "Há uma pergunta aberta",
       "open_title_set": "Há perguntas abertas",
       "paused_label": "Pergunta {{number}}, pausada",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Você já tinha votado nas perguntas {{numbers}} de outro dispositivo.",
       "voted_title": "Voto registrado na pergunta {{number}}",
       "voted_title_set": "Votos registrados nestas perguntas",
-      "will_vote": "Você vai votar: <answer>{{answer}}</answer>"
+      "will_vote": "Você vai votar: <answer>{{answer}}</answer>",
+      "you_voted": "Você votou: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "Autorizando o voto",
diff --git a/src/i18n/locales/pt/common.json b/src/i18n/locales/pt/common.json
index a2b0c4da..ae1b278d 100644
--- a/src/i18n/locales/pt/common.json
+++ b/src/i18n/locales/pt/common.json
@@ -2089,6 +2089,7 @@
       "note_weighted": "O teu voto vale {{weight}}. Depois de enviado, não pode ser alterado.",
       "open_label": "Pergunta {{number}}, aberta agora",
       "open_label_set": "Perguntas abertas agora",
+      "open_now": "Perguntas abertas agora: {{numbers}}",
       "open_title": "Há uma pergunta aberta",
       "open_title_set": "Há perguntas abertas",
       "paused_label": "Pergunta {{number}}, em pausa",
@@ -2130,7 +2131,8 @@
       "voted_elsewhere_some_other": "Já tinhas votado nas perguntas {{numbers}} a partir de outro dispositivo.",
       "voted_title": "Voto registado na pergunta {{number}}",
       "voted_title_set": "Votos registados nestas perguntas",
-      "will_vote": "Vais votar: <answer>{{answer}}</answer>"
+      "will_vote": "Vais votar: <answer>{{answer}}</answer>",
+      "you_voted": "Votaste: <answer>{{answer}}</answer>"
     },
     "sending": {
       "authorizing": "A autorizar o voto",
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/components/Process/voter/screens/RoomAllScreen.test.tsx src/components/Process/voter/room.test.ts`
Expected: `Tests  276 passed (276)`
Then `pnpm translations`, fill the two keys in every locale, `npx tsc`, and `npx vitest run src/i18n src/theme src/components/Process/voter src/utils`: only the 7 pre-existing act() failures.

Step 3: commit
`git add src/components/Process/voter/parts/QuestionReadOnly.tsx src/components/Process/voter/screens/RoomAllScreen.tsx src/components/Process/voter/screens/RoomAllScreen.test.tsx`, then `git -c commit.gpgsign=false commit -m "feat(voter): show every question of a paused together vote on one screen" -- src/components/Process/voter src/i18n/locales`

Interfaces this task provides to later tasks: screen kind `roomAll`; `VoterFacts.allQuestions`; `VoterFlow.castGroup()`; `castQuestion(index, exact?)`; `QuestionReadOnly({ index, heading? })`; exported `noteText`; `WillVoteHint({ answer, sent? })`.

### Task 6: Row 4: browse every question one per screen (`roomRead`)
Model: strong   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/components/Process/voter/voter-flow.ts, VoterFlowProvider.tsx, flow-context.ts, VoterView.tsx, room.ts, test-flow.tsx, parts/RoomRail.tsx (+test), new parts/RoomBrowse.tsx, new screens/RoomReadScreen.tsx (+test), tests, locales
Goal: AC4 row 4, AC14: fact `browsable` (paused, one per screen, voterQuestions all), state `reading` and action `read`; `roomRead` wins while `reading` names a question the voter may vote, so a question that opens never moves them (a status notice links to it); `readQuestion(index)` opens an open, uncast question's ballot (unpark, unskip, stepped step) and reads any other; rail rows become links; "Previous question" / "Next question" under every room frame; a voted question names the session's sent answer. New keys `voter.room.read_prev`, `voter.room.read_next`.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-6.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.room.test.tsx b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
index 89d0e915..3a94fb02 100644
--- a/src/components/Process/voter/VoterFlowProvider.room.test.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.room.test.tsx
@@ -1220,3 +1220,52 @@ describe('VoterFlowProvider, every question on one screen (voterLayout together,
     expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
   })
 })
+
+describe('VoterFlowProvider, browsing every question one per screen (voterQuestions all)', () => {
+  beforeEach(() => {
+    sdk.voterQuestions = 'all'
+  })
+
+  it('reads a question that is not open, stays on it when another opens, and opens the ballot of an open one', async () => {
+    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
+    const { reread } = await renderFlow()
+    expect(probe.current?.facts.browsable).toBe(true)
+    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+    act(() => probe.current?.readQuestion(2))
+    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 2 })
+    sdk.statuses = ['RESULTS', 'ONGOING', 'ONGOING']
+    reread()
+    await waitFor(() => expect(probe.current?.facts.room?.questions[2].state).toBe('open'))
+    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 2 })
+    act(() => probe.current?.readQuestion(1))
+    expect(probe.current?.screen).toEqual({ kind: 'question', index: 1, paused: false, set: true })
+  })
+
+  it('reads a voted question with the answer this session sent, and none after a reload', async () => {
+    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
+    const { unmount, reread } = await renderFlow()
+    act(() => sdk.watch?.({ '1': '0' }, { name: '1' }))
+    await act(async () => {
+      await probe.current?.castQuestion(1)
+    })
+    sdk.checkVoted = ['q1', 'q2']
+    reread()
+    act(() => probe.current?.readQuestion(1))
+    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 1 })
+    expect(probe.current?.state.sent['1']).toBe('0')
+    unmount()
+    await renderFlow()
+    act(() => probe.current?.readQuestion(1))
+    expect(probe.current?.screen).toEqual({ kind: 'roomRead', index: 1 })
+    expect(probe.current?.state.sent['1']).toBeUndefined()
+  })
+
+  it('a vote that does not show every question never browses', async () => {
+    sdk.voterQuestions = undefined
+    sdk.statuses = ['RESULTS', 'ONGOING', 'PAUSED']
+    await renderFlow()
+    expect(probe.current?.facts.browsable).toBe(false)
+    act(() => probe.current?.readQuestion(2))
+    expect(probe.current?.screen).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+  })
+})
diff --git a/src/components/Process/voter/parts/RoomRail.test.tsx b/src/components/Process/voter/parts/RoomRail.test.tsx
index 5b33f40c..96889715 100644
--- a/src/components/Process/voter/parts/RoomRail.test.tsx
+++ b/src/components/Process/voter/parts/RoomRail.test.tsx
@@ -138,4 +138,15 @@ describe('RoomStepProgress', () => {
     expect(screen.getByText('voter.progress.room_lost')).toBeInTheDocument()
     expect(screen.queryByText('voter.progress.room_voted')).toBeNull()
   })
+
+  it('makes each question a link to it when the vote shows every question', () => {
+    const flow = testFlow({
+      screen: { kind: 'roomQuestion', index: 1, paused: false },
+      election: testElection({ initialStatus: 'PAUSED', questions: questions(3) }),
+      facts: testFacts({ room: testRoom([['closed', 'recorded'], 'open', 'toOpen']), browsable: true }),
+    })
+    renderWithFlow(<RoomRail />, flow)
+    fireEvent.click(screen.getByRole('button', { name: /Question 3/ }))
+    expect(flow.readQuestion).toHaveBeenCalledWith(2)
+  })
 })
diff --git a/src/components/Process/voter/room.test.ts b/src/components/Process/voter/room.test.ts
index bf5f7546..7e9119c3 100644
--- a/src/components/Process/voter/room.test.ts
+++ b/src/components/Process/voter/room.test.ts
@@ -187,6 +187,7 @@ describe('room helpers', () => {
         'roomNotStarted',
         'roomOpen',
         'roomQuestion',
+        'roomRead',
         'roomSet',
         'roomSkipped',
         'roomVoted',
diff --git a/src/components/Process/voter/screens/RoomReadScreen.test.tsx b/src/components/Process/voter/screens/RoomReadScreen.test.tsx
new file mode 100644
index 00000000..7e29a9c6
--- /dev/null
+++ b/src/components/Process/voter/screens/RoomReadScreen.test.tsx
@@ -0,0 +1,82 @@
+import { fireEvent, screen } from '@testing-library/react'
+import { renderWithFlow, testElection, testFacts, testFlow, testRoom } from '../test-flow'
+import { initialVoterState } from '../voter-flow'
+import { RoomBrowse } from '../parts/RoomBrowse'
+import { RoomReadScreen } from './RoomReadScreen'
+
+const threeQuestions = testElection({
+  initialStatus: 'PAUSED',
+  questions: [1, 2, 3].map((n) => ({
+    id: `q${n}`,
+    title: { default: `Question ${n}` },
+    description: { default: `About ${n}` },
+    choices: [
+      { title: { default: `Yes ${n}` }, value: 0 },
+      { title: { default: `No ${n}` }, value: 1 },
+    ],
+    type: 'singlechoice',
+    status: 'ONGOING',
+  })),
+})
+const flowWith = (room: ReturnType<typeof testRoom>, over: Parameters<typeof testFlow>[0] = {}) =>
+  testFlow({
+    screen: { kind: 'roomRead', index: 2 },
+    election: threeQuestions,
+    facts: testFacts({ room, browsable: true, questionCount: 3 }),
+    ...over,
+  })
+
+describe('one question read-only (roomRead)', () => {
+  it('shows its state, title, description and options, disabled', () => {
+    renderWithFlow(<RoomReadScreen index={2} />, flowWith(testRoom([['closed', 'recorded'], 'toOpen', 'toOpen'])))
+    expect(screen.getByTestId('voter-screen')).toHaveAttribute('data-screen', 'roomRead')
+    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Question 3')
+    expect(screen.getByText('voter.room.state.waiting')).toBeInTheDocument()
+    expect(screen.getByText('About 3')).toBeInTheDocument()
+    expect(screen.getAllByRole('radio')).toHaveLength(2)
+    for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled()
+    expect(screen.queryByRole('status')).not.toBeInTheDocument()
+  })
+
+  it('says when a question opens, and links to its ballot', () => {
+    const flow = flowWith(testRoom([['closed', 'recorded'], 'open', 'toOpen']))
+    renderWithFlow(<RoomReadScreen index={2} />, flow)
+    expect(screen.getByRole('status')).toHaveTextContent('voter.room.open_title')
+    fireEvent.click(screen.getByRole('button', { name: 'voter.room.vote_question' }))
+    expect(flow.readQuestion).toHaveBeenCalledWith(1)
+  })
+
+  it('names the answer this session sent for a voted question', () => {
+    renderWithFlow(
+      <RoomReadScreen index={0} />,
+      flowWith(testRoom([['closed', 'recorded'], 'toOpen', 'toOpen']), {
+        screen: { kind: 'roomRead', index: 0 },
+        state: { ...initialVoterState, sent: { '0': '1' } },
+      })
+    )
+    expect(screen.getByText('voter.room.you_voted')).toBeInTheDocument()
+  })
+})
+
+describe('previous and next question (RoomBrowse)', () => {
+  it('moves over the questions this voter may vote', () => {
+    const room = testRoom(['closed', 'toOpen', 'toOpen', 'toOpen'])
+    room.questions[2] = { ...room.questions[2], eligible: false }
+    const flow = flowWith(room, { screen: { kind: 'roomRead', index: 1 } })
+    renderWithFlow(<RoomBrowse />, flow)
+    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_prev' }))
+    expect(flow.readQuestion).toHaveBeenLastCalledWith(0)
+    fireEvent.click(screen.getByRole('button', { name: 'voter.room.read_next' }))
+    expect(flow.readQuestion).toHaveBeenLastCalledWith(3)
+  })
+
+  it('offers no previous on the first question and nothing on a vote that does not show every question', () => {
+    const room = testRoom(['open', 'toOpen'])
+    const { unmount } = renderWithFlow(<RoomBrowse />, flowWith(room, { screen: { kind: 'roomRead', index: 0 } }))
+    expect(screen.queryByRole('button', { name: 'voter.room.read_prev' })).not.toBeInTheDocument()
+    expect(screen.getByRole('button', { name: 'voter.room.read_next' })).toBeInTheDocument()
+    unmount()
+    renderWithFlow(<RoomBrowse />, testFlow({ facts: testFacts({ room }), screen: { kind: 'roomRead', index: 0 } }))
+    expect(screen.queryByRole('button')).not.toBeInTheDocument()
+  })
+})
diff --git a/src/components/Process/voter/test-flow.tsx b/src/components/Process/voter/test-flow.tsx
index 63fe1e66..1e1c4d17 100644
--- a/src/components/Process/voter/test-flow.tsx
+++ b/src/components/Process/voter/test-flow.tsx
@@ -102,6 +102,7 @@ export const testFlow = (over: Partial<VoterFlow> = {}): VoterFlow => ({
   resume: vi.fn(),
   castQuestion: vi.fn(async () => undefined),
   castGroup: vi.fn(async () => undefined),
+  readQuestion: vi.fn(),
   leaveReceipt: vi.fn(),
   form: null,
   ...over,
diff --git a/src/components/Process/voter/voter-flow.test.ts b/src/components/Process/voter/voter-flow.test.ts
index eeaa6a44..758e8fd0 100644
--- a/src/components/Process/voter/voter-flow.test.ts
+++ b/src/components/Process/voter/voter-flow.test.ts
@@ -1032,6 +1032,42 @@ describe('deriveVoterScreen: question by question (boards V4VoterWideLive, M4Vot
     })
   })
 
+  describe('browsing every question one per screen (browsable: a paused vote that shows every question)', () => {
+    const browse = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
+      qbq(room, { browsable: true, ...over })
+    const room = roomOf([['closed', 'recorded', 1], 'open', 'toOpen'])
+
+    it('shows the question the voter is reading, read-only, and stays on it when another opens', () => {
+      expect(screen(browse(room), { reading: 'q3' })).toEqual({ kind: 'roomRead', index: 2 })
+      expect(screen(browse(room), { reading: 'q1' })).toEqual({ kind: 'roomRead', index: 0 })
+      const opened = roomOf([['closed', 'recorded', 1], 'open', 'open'])
+      expect(screen(browse(opened), { reading: 'q3' })).toEqual({ kind: 'roomRead', index: 2 })
+    })
+
+    it('without a question being read, the room decides as it does today', () => {
+      expect(screen(browse(room))).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+    })
+
+    it('never reads a question this voter may not vote, nor one on a vote that does not show every question', () => {
+      const ineligible = roomOf([['closed', 'recorded', 1], 'open', 'toOpen'])
+      ineligible.questions[2] = { ...ineligible.questions[2], eligible: false }
+      expect(screen(browse(ineligible), { reading: 'q3' })).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+      expect(screen(qbq(room), { reading: 'q3' })).toEqual({ kind: 'roomQuestion', index: 1, paused: false })
+    })
+
+    it('leaves the end and the results as they were', () => {
+      expect(screen(browse(room, { endedBySchedule: true }), { reading: 'q3' })).toEqual({ kind: 'closed' })
+      expect(screen(browse(room), { reading: 'q3', viewResults: true })).toEqual({ kind: 'results', state: 'hidden' })
+    })
+
+    it('reads a question, or stops reading, through the reducer; a sign-out forgets it', () => {
+      const reading = voterReducer(local(), { type: 'read', questionId: 'q2' })
+      expect(reading.reading).toBe('q2')
+      expect(voterReducer(reading, { type: 'read', questionId: null }).reading).toBeNull()
+      expect(voterReducer(reading, { type: 'signedOut' }).reading).toBeNull()
+    })
+  })
+
   describe('every question on one screen (allQuestions: a paused together vote that shows every question)', () => {
     const all = (room: RoomFacts, over: Partial<VoterFacts> = {}): Partial<VoterFacts> =>
       qbq(room, { openSetTogether: true, allQuestions: true, ...over })
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/components/Process/voter/screens/RoomReadScreen.test.tsx src/components/Process/voter/parts/RoomRail.test.tsx src/components/Process/voter/room.test.ts`
Expected: `Error: Failed to resolve import "../parts/RoomBrowse"` and `TypeError: probe.current?.readQuestion is not a function`; `Tests  7 failed | 277 passed (284)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/voter/VoterFlowProvider.tsx b/src/components/Process/voter/VoterFlowProvider.tsx
index f009df89..7545cb41 100644
--- a/src/components/Process/voter/VoterFlowProvider.tsx
+++ b/src/components/Process/voter/VoterFlowProvider.tsx
@@ -306,6 +306,8 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
   const room = roomFacts && (roomNeeded(roomFacts.questions) || togetherSet) && !classicPause ? roomFacts : null
   // A paused together vote that shows every question has one frame for all of it (`roomAll`).
   const allQuestions = togetherSet && showsAllQuestions(election)
+  // One question per screen with every question shown: the voter browses to any question they may vote.
+  const browsable = !together && showsAllQuestions(election)
 
   // The open set's key: a parked frame belongs to the set it was left on, so a changed set forgets it.
   const openKey = room ? roomGroupKey(room.questions) || null : null
@@ -336,6 +338,7 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     openSetTogether: together,
     togetherClassic,
     allQuestions,
+    browsable,
     byQuestion: !!election && isQuestionByQuestion(election),
     // `hydrating ||`: the first client render repeats the server's HTML, which read the server's own clock.
     endedBySchedule: (hydrating || clockTrusted) && (endPassed || (!!election && hasEndedBySchedule(election, now))),
@@ -634,6 +637,16 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
   if (!election) return null
 
   const first = openQuestionAfter(-1)
+  // An open question still to vote opens its ballot, as the room shows it; any other one is read (`roomRead`).
+  const readQuestion = (index: number) => {
+    const roomQuestions = latestRoom.current?.questions ?? []
+    const question = roomQuestions[index]
+    if (!browsable || !question || !isRoomEligible(question)) return
+    if (!roomGroup(roomQuestions).includes(index)) return dispatch({ type: 'read', questionId: question.id })
+    dispatch({ type: 'read', questionId: null })
+    groupIdsOf(index).forEach((questionId) => dispatch({ type: 'resume', questionId }))
+    if (steppedForm?.includes(index)) go({ name: 'question', index })
+  }
   const park = (index: number) => {
     const held = roomHeldSet(latestRoom.current?.questions ?? [], latestRoom.current?.voteState ?? 'live')
     dispatch({ type: 'park', questionId: held.map((member) => questions[member].id).join(',') || questions[index].id })
@@ -692,6 +705,7 @@ export const VoterFlowProvider = ({ brand, endPassed = false, children }: VoterF
     skip: (index) => groupIdsOf(index).forEach((questionId) => dispatch({ type: 'skip', questionId })),
     resume: (index) => groupIdsOf(index).forEach((questionId) => dispatch({ type: 'resume', questionId })),
     castQuestion,
+    readQuestion,
     castGroup: async () => {
       const group = roomGroup(latestRoom.current?.questions ?? [])
       if (group.length) await castQuestion(group[0], true)
diff --git a/src/components/Process/voter/VoterView.tsx b/src/components/Process/voter/VoterView.tsx
index f1451e60..a5982398 100644
--- a/src/components/Process/voter/VoterView.tsx
+++ b/src/components/Process/voter/VoterView.tsx
@@ -10,6 +10,7 @@ import { VoterLegalLinks } from './parts/VoterActionBar'
 import { VoterBrandLogo } from './parts/VoterBrandLogo'
 import { VoterRail } from './parts/VoterRail'
 import { VoterTopActions } from './parts/VoterTopActions'
+import { RoomBrowse } from './parts/RoomBrowse'
 import { RoomRail, RoomStepProgress } from './parts/RoomRail'
 import { VoteLiveLine, VoteStatusLine } from './parts/VoteStatusLine'
 import { CodeScreen } from './screens/CodeScreen'
@@ -19,6 +20,7 @@ import { ReceiptScreen } from './screens/ReceiptScreen'
 import { ResultsScreen } from './screens/ResultsScreen'
 import { RoomQuestionScreen } from './screens/RoomQuestionScreen'
 import { RoomAllScreen } from './screens/RoomAllScreen'
+import { RoomReadScreen } from './screens/RoomReadScreen'
 import { RoomSetScreen } from './screens/RoomSetScreen'
 import {
   RoomClosedVotedScreen,
@@ -61,6 +63,7 @@ const COLUMN: Partial<Record<VoterScreenKind, VoterShellColumn>> = {
   roomQuestion: 'rail',
   roomSet: 'rail',
   roomAll: 'rail',
+  roomRead: 'rail',
   roomVoted: 'rail',
   roomSkipped: 'rail',
   roomMissed: 'rail',
@@ -121,6 +124,8 @@ const Screen = ({ screen }: { screen: VoterScreen }) => {
     // One key for the whole vote: a question opening, closing or being cast changes it in place.
     case 'roomAll':
       return <RoomAllScreen />
+    case 'roomRead':
+      return <RoomReadScreen key={screen.index} index={screen.index} />
     case 'roomVoted':
       return (
         <RoomVotedScreen
@@ -223,6 +228,7 @@ export const VoterView = ({ publicLanguageLinks }: { publicLanguageLinks?: Recor
     >
       <DroppedAnswersNotice />
       <Screen screen={screen} />
+      {isRoomScreen(screen) && <RoomBrowse />}
       {showsLegalNotice(screen.kind) && <StaticLegalNotice orgName={brand.name} variant='voter' />}
     </VoterShell>
   )
diff --git a/src/components/Process/voter/flow-context.ts b/src/components/Process/voter/flow-context.ts
index 067b76fa..3a4baacb 100644
--- a/src/components/Process/voter/flow-context.ts
+++ b/src/components/Process/voter/flow-context.ts
@@ -61,6 +61,8 @@ export type VoterFlow = {
   castQuestion: (index: number) => Promise<void>
   /** Every question on one screen: casts the open questions this voter may vote, exactly those, read when pressed. */
   castGroup: () => Promise<void>
+  /** Browsing every question: goes to a question, its ballot when it is open and still to vote, else read-only. */
+  readQuestion: (index: number) => void
   /** Leaves "Comprova el teu vot" for the closed screen again. */
   leaveReceipt: () => void
 }
diff --git a/src/components/Process/voter/parts/RoomBrowse.tsx b/src/components/Process/voter/parts/RoomBrowse.tsx
new file mode 100644
index 00000000..14042f6e
--- /dev/null
+++ b/src/components/Process/voter/parts/RoomBrowse.tsx
@@ -0,0 +1,34 @@
+import { Button, HStack } from '@chakra-ui/react'
+import { useTranslation } from 'react-i18next'
+import { useVoterFlow } from '../flow-context'
+import { isRoomEligible } from '../voter-flow'
+
+/**
+ * "Previous question" and "Next question" on a vote that shows every question one per screen, over the questions this
+ * voter may vote: the way to browse them on every width (the rail links only from `lg`).
+ */
+export const RoomBrowse = () => {
+  const { t } = useTranslation()
+  const { facts, screen, readQuestion } = useVoterFlow()
+  if (!facts.browsable || !facts.room) return null
+  const votable = facts.room.questions.flatMap((question, index) => (isRoomEligible(question) ? [index] : []))
+  const current = 'index' in screen && screen.index !== undefined ? screen.index : -1
+  const previous = votable.filter((index) => index < current).pop()
+  const next = votable.find((index) => index > current)
+  return (
+    <HStack justify='space-between' mt='6'>
+      {previous !== undefined ? (
+        <Button variant='outline' size='ballot' onClick={() => readQuestion(previous)}>
+          {t('voter.room.read_prev')}
+        </Button>
+      ) : (
+        <span />
+      )}
+      {next !== undefined && (
+        <Button variant='outline' size='ballot' onClick={() => readQuestion(next)}>
+          {t('voter.room.read_next')}
+        </Button>
+      )}
+    </HStack>
+  )
+}
diff --git a/src/components/Process/voter/parts/RoomRail.tsx b/src/components/Process/voter/parts/RoomRail.tsx
index 939eef89..de2064a7 100644
--- a/src/components/Process/voter/parts/RoomRail.tsx
+++ b/src/components/Process/voter/parts/RoomRail.tsx
@@ -42,11 +42,12 @@ export const noteText = (t: TFunction, note: RoomNote): string => {
 
 /**
  * A question-by-question vote's agenda from `lg` (board V4VoterWideLive): each question's state for this voter, the
- * long agenda folded (1b). Not a navigation: the open question's ballot comes by itself.
+ * long agenda folded (1b). Not a navigation, the open question's ballot comes by itself, unless the vote shows every
+ * question: then each row goes to its question (`readQuestion`).
  */
 export const RoomRail = () => {
   const { t } = useTranslation()
-  const { election, facts, state } = useVoterFlow()
+  const { election, facts, state, readQuestion } = useVoterFlow()
   const [expanded, setExpanded] = useState<RoomRailExpanded>({ closed: false, more: false })
   if (!facts.room) return null
   const items: StepRailItem[] = roomRail(facts.room, state.skipped, expanded).map((entry) => {
@@ -89,6 +90,7 @@ export const RoomRail = () => {
       title: textOf(question.title as Parameters<typeof textOf>[0]),
       state: entry.state,
       detail: noteText(t, entry.note),
+      onSelect: facts.browsable ? () => readQuestion(entry.index) : undefined,
     }
   })
   return <StepRail items={items} />
@@ -99,6 +101,8 @@ const progressLabel = (t: TFunction, language: string, progress: RoomProgress):
   switch (progress.kind) {
     case 'notStarted':
       return t('voter.progress.room_not_started')
+    case 'read':
+      return t('voter.progress.question', { current, total })
     case 'open':
       return t('voter.progress.room_open', { current, total })
     case 'paused':
diff --git a/src/components/Process/voter/room.ts b/src/components/Process/voter/room.ts
index 9032a5e5..25f59d0d 100644
--- a/src/components/Process/voter/room.ts
+++ b/src/components/Process/voter/room.ts
@@ -27,6 +27,7 @@ export const ROOM_SCREENS: ReadonlySet<VoterScreenKind> = new Set<VoterScreenKin
   'roomQuestion',
   'roomSet',
   'roomAll',
+  'roomRead',
   'roomVoted',
   'roomSkipped',
   'roomMissed',
@@ -136,6 +137,7 @@ export const roomRail = (room: RoomFacts, skipped: readonly string[], expanded:
 
 export type RoomProgressKind =
   | 'notStarted'
+  | 'read'
   | 'open'
   | 'paused'
   | 'voted'
@@ -187,6 +189,8 @@ export const roomProgress = (room: RoomFacts, screen: VoterScreen): RoomProgress
     // An open set on one screen: its place is the set's last question (the line runs to it).
     case 'roomSet':
       return at(screen.paused ? 'paused' : 'open', screen.set[screen.set.length - 1])
+    case 'roomRead':
+      return at('read', screen.index)
     // Every question on one screen: the line runs to the last open one, or to the closed ones when none is open.
     case 'roomAll': {
       const group = roomGroup(room.questions)
diff --git a/src/components/Process/voter/screens/RoomReadScreen.tsx b/src/components/Process/voter/screens/RoomReadScreen.tsx
new file mode 100644
index 00000000..29e8d1de
--- /dev/null
+++ b/src/components/Process/voter/screens/RoomReadScreen.tsx
@@ -0,0 +1,35 @@
+import { Alert, Button } from '@chakra-ui/react'
+import { useTranslation } from 'react-i18next'
+import { useVoterFlow } from '../flow-context'
+import { QuestionReadOnly } from '../parts/QuestionReadOnly'
+import { VoterScreenFrame } from '../parts/ScreenParts'
+import { roomGroup } from '../voter-flow'
+
+/**
+ * One question read-only (`roomRead`), browsed to on a vote that shows every question one per screen. A question that
+ * opens meanwhile does not move the voter: a notice says so and links to its ballot.
+ */
+export const RoomReadScreen = ({ index }: { index: number }) => {
+  const { t } = useTranslation()
+  const { facts, readQuestion } = useVoterFlow()
+  const group = roomGroup(facts.room?.questions ?? [])
+  return (
+    <VoterScreenFrame kind='roomRead' privateContent>
+      {group.length > 0 && (
+        <Alert.Root status='info' layout='ballot' mb='6' role='status'>
+          <Alert.Content>
+            <Alert.Description>
+              {group.length > 1 ? t('voter.room.open_title_set') : t('voter.room.open_title')}{' '}
+              <Button variant='text-action' onClick={() => readQuestion(group[0])}>
+                {group.length > 1
+                  ? t('voter.room.vote_question_set')
+                  : t('voter.room.vote_question', { number: group[0] + 1 })}
+              </Button>
+            </Alert.Description>
+          </Alert.Content>
+        </Alert.Root>
+      )}
+      <QuestionReadOnly index={index} heading />
+    </VoterScreenFrame>
+  )
+}
diff --git a/src/components/Process/voter/voter-flow.ts b/src/components/Process/voter/voter-flow.ts
index 93b7ed09..c9bef2ae 100644
--- a/src/components/Process/voter/voter-flow.ts
+++ b/src/components/Process/voter/voter-flow.ts
@@ -54,6 +54,8 @@ export type VoterScreen =
   | { kind: 'roomSet'; set: number[]; paused: boolean }
   // Every question this voter may vote on one screen, the open ones answerable: the same frame for the whole vote.
   | { kind: 'roomAll' }
+  // A question the voter browsed to on a vote that shows every question, read-only: it does not follow the open set.
+  | { kind: 'roomRead'; index: number }
   | { kind: 'roomQuestion'; index: number; paused: boolean }
   // Together, two or more open questions cast: `set` names them all (the screen says so, never one number).
   | { kind: 'roomVoted'; index: number; record: RoomRecord; set?: number[] }
@@ -97,6 +99,8 @@ export type VoterFacts = {
   togetherClassic?: boolean
   /** A paused together vote of two or more questions whose voters see every question: one frame, `roomAll`. */
   allQuestions?: boolean
+  /** A paused vote, one question per screen, whose voters see every question: they browse to any one (`roomRead`). */
+  browsable?: boolean
   /** The scheduled end has passed by the clock, or the end-instant timer fired. */
   endedBySchedule: boolean
   /** The vote was created question by question (started paused): its results wait for each question to close (R11). */
@@ -196,6 +200,8 @@ export type VoterLocalState = {
   votedElsewhere: readonly string[]
   /** The questions the voter was seen ineligible for this session: kept once the check stops saying so (after the end). */
   ineligible: readonly string[]
+  /** Browsing every question: the question the voter is reading (`roomRead`), until they pick an open one to vote. */
+  reading: string | null
   notice: 'sessionExpired' | null
 }
 
@@ -217,6 +223,7 @@ export type VoterAction =
   | { type: 'castRefused'; questionId: string; message: string }
   | { type: 'ineligibleSeen'; questionIds: readonly string[] }
   | { type: 'openChanged'; questionId: string | null }
+  | { type: 'read'; questionId: string | null }
   | { type: 'checkReceipt' }
   | { type: 'leaveReceipt' }
   | { type: 'viewResults'; on: boolean }
@@ -260,6 +267,7 @@ export const initialVoterState: VoterLocalState = {
   late: [],
   votedElsewhere: [],
   ineligible: [],
+  reading: null,
   notice: null,
 }
 
@@ -380,6 +388,8 @@ export const voterReducer = (state: VoterLocalState, action: VoterAction): Voter
       return action.questionId === null || state.parked === null || state.parked === action.questionId
         ? state
         : { ...state, parked: null }
+    case 'read':
+      return { ...state, reading: action.questionId, viewResults: false }
     case 'checkReceipt':
       return { ...state, checkReceipt: true, viewResults: false }
     case 'leaveReceipt':
@@ -658,6 +668,10 @@ const deriveRoomScreen = (
   }
   if (local.viewResults) return results
   if (facts.allQuestions) return { kind: 'roomAll' }
+  if (facts.browsable && local.reading) {
+    const reading = questions.findIndex((question) => question.id === local.reading)
+    if (reading !== -1 && isRoomEligible(questions[reading])) return { kind: 'roomRead', index: reading }
+  }
   if (facts.togetherClassic) {
     // The cast that lands the last of them ends on the receipt (`castDone`); a voter back later reads the classic end.
     if (
diff --git a/src/i18n/locales/ca/common.json b/src/i18n/locales/ca/common.json
index 88496975..d3154d3f 100644
--- a/src/i18n/locales/ca/common.json
+++ b/src/i18n/locales/ca/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Aquestes preguntes estan en pausa",
       "preparing": "S'està preparant la pregunta següent. Apareixerà aquí sola quan s'obri.",
       "questions": "Les preguntes",
+      "read_next": "Pregunta següent",
+      "read_prev": "Pregunta anterior",
       "result_title": "Resultat",
       "show_them": "Mostra-les",
       "skip": "No votar aquesta pregunta",
diff --git a/src/i18n/locales/de/common.json b/src/i18n/locales/de/common.json
index f6151175..f12b9f0d 100644
--- a/src/i18n/locales/de/common.json
+++ b/src/i18n/locales/de/common.json
@@ -2040,6 +2040,8 @@
       "paused_title_set": "Diese Fragen sind pausiert",
       "preparing": "Die nächste Frage wird vorbereitet. Sie erscheint hier von selbst, sobald sie sich öffnet.",
       "questions": "Die Fragen",
+      "read_next": "Nächste Frage",
+      "read_prev": "Vorherige Frage",
       "result_title": "Ergebnis",
       "show_them": "Anzeigen",
       "skip": "Bei dieser Frage nicht abstimmen",
diff --git a/src/i18n/locales/el/common.json b/src/i18n/locales/el/common.json
index d595b8c4..2cfd1523 100644
--- a/src/i18n/locales/el/common.json
+++ b/src/i18n/locales/el/common.json
@@ -2040,6 +2040,8 @@
       "paused_title_set": "Αυτές οι ερωτήσεις είναι σε παύση",
       "preparing": "Η επόμενη ερώτηση ετοιμάζεται. Θα εμφανιστεί εδώ από μόνη της όταν ανοίξει.",
       "questions": "Οι ερωτήσεις",
+      "read_next": "Επόμενη ερώτηση",
+      "read_prev": "Προηγούμενη ερώτηση",
       "result_title": "Αποτέλεσμα",
       "show_them": "Εμφάνισή τους",
       "skip": "Μη ψήφιση αυτής της ερώτησης",
diff --git a/src/i18n/locales/en/common.json b/src/i18n/locales/en/common.json
index 8d42c5f8..db9abfb2 100644
--- a/src/i18n/locales/en/common.json
+++ b/src/i18n/locales/en/common.json
@@ -2040,6 +2040,8 @@
       "paused_title_set": "These questions are paused",
       "preparing": "The next question is being prepared. It will show here by itself when it opens.",
       "questions": "The questions",
+      "read_next": "Next question",
+      "read_prev": "Previous question",
       "result_title": "Result",
       "show_them": "Show them",
       "skip": "Do not vote on this question",
diff --git a/src/i18n/locales/es/common.json b/src/i18n/locales/es/common.json
index a1015ee3..3cb9aa0f 100644
--- a/src/i18n/locales/es/common.json
+++ b/src/i18n/locales/es/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Estas preguntas están en pausa",
       "preparing": "Se está preparando la siguiente pregunta. Aparecerá aquí sola cuando se abra.",
       "questions": "Las preguntas",
+      "read_next": "Pregunta siguiente",
+      "read_prev": "Pregunta anterior",
       "result_title": "Resultado",
       "show_them": "Muéstralas",
       "skip": "No votar esta pregunta",
diff --git a/src/i18n/locales/eu/common.json b/src/i18n/locales/eu/common.json
index fac076ce..c1e1f11d 100644
--- a/src/i18n/locales/eu/common.json
+++ b/src/i18n/locales/eu/common.json
@@ -2040,6 +2040,8 @@
       "paused_title_set": "Galdera hauek pausatuta daude",
       "preparing": "Hurrengo galdera prestatzen ari da. Hemen agertuko da bere kabuz, irekitzen denean.",
       "questions": "Galderak",
+      "read_next": "Hurrengo galdera",
+      "read_prev": "Aurreko galdera",
       "result_title": "Emaitza",
       "show_them": "Erakutsi",
       "skip": "Galdera hau ez bozkatu",
diff --git a/src/i18n/locales/fr/common.json b/src/i18n/locales/fr/common.json
index 88f6db69..900853a1 100644
--- a/src/i18n/locales/fr/common.json
+++ b/src/i18n/locales/fr/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Ces questions sont en pause",
       "preparing": "La question suivante est en préparation. Elle apparaîtra ici toute seule à son ouverture.",
       "questions": "Les questions",
+      "read_next": "Question suivante",
+      "read_prev": "Question précédente",
       "result_title": "Résultat",
       "show_them": "Les afficher",
       "skip": "Ne pas voter sur cette question",
diff --git a/src/i18n/locales/it/common.json b/src/i18n/locales/it/common.json
index 422a920f..a72350ae 100644
--- a/src/i18n/locales/it/common.json
+++ b/src/i18n/locales/it/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Queste domande sono in pausa",
       "preparing": "La domanda successiva è in preparazione. Comparirà qui da sola quando si aprirà.",
       "questions": "Le domande",
+      "read_next": "Domanda successiva",
+      "read_prev": "Domanda precedente",
       "result_title": "Risultato",
       "show_them": "Mostrale",
       "skip": "Non votare questa domanda",
diff --git a/src/i18n/locales/pt-br/common.json b/src/i18n/locales/pt-br/common.json
index 61648cd1..06d8f5fb 100644
--- a/src/i18n/locales/pt-br/common.json
+++ b/src/i18n/locales/pt-br/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Estas perguntas estão pausadas",
       "preparing": "A próxima pergunta está sendo preparada. Ela vai aparecer aqui sozinha quando abrir.",
       "questions": "As perguntas",
+      "read_next": "Próxima pergunta",
+      "read_prev": "Pergunta anterior",
       "result_title": "Resultado",
       "show_them": "Mostrar",
       "skip": "Não votar nesta pergunta",
diff --git a/src/i18n/locales/pt/common.json b/src/i18n/locales/pt/common.json
index ae1b278d..a4adcddc 100644
--- a/src/i18n/locales/pt/common.json
+++ b/src/i18n/locales/pt/common.json
@@ -2096,6 +2096,8 @@
       "paused_title_set": "Estas perguntas estão em pausa",
       "preparing": "A pergunta seguinte está a ser preparada. Vai aparecer aqui sozinha quando abrir.",
       "questions": "As perguntas",
+      "read_next": "Pergunta seguinte",
+      "read_prev": "Pergunta anterior",
       "result_title": "Resultado",
       "show_them": "Mostra-as",
       "skip": "Não votar nesta pergunta",
```
Run: `npx vitest run src/components/Process/voter/voter-flow.test.ts src/components/Process/voter/VoterFlowProvider.room.test.tsx src/components/Process/voter/screens/RoomReadScreen.test.tsx src/components/Process/voter/parts/RoomRail.test.tsx src/components/Process/voter/room.test.ts`
Expected: `Tests  289 passed (289)`
Then `pnpm translations`, fill the two keys, `npx tsc`, and `npx vitest run src/i18n src/theme src/components/Process src/utils`: only the 7 pre-existing act() failures.

Step 3: commit
`git add src/components/Process/voter/parts/RoomBrowse.tsx src/components/Process/voter/screens/RoomReadScreen.tsx src/components/Process/voter/screens/RoomReadScreen.test.tsx`, then `git -c commit.gpgsign=false commit -m "feat(voter): browse every question of a paused vote one per screen" -- src/components/Process/voter src/i18n/locales`

Interfaces this task provides to later tasks: screen kind `roomRead`; `VoterFacts.browsable`; `VoterLocalState.reading`; `VoterFlow.readQuestion(index)`.

### Task 7: Organizer summary: six lines for "How they are voted"
Model: fast   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: src/components/Process/Dashboard/VoteBallot.tsx (+test), locales
Goal: AC12: layout first, then mode. Rows 1, 3, 5 keep `votes.ballot.mode.all`, `.by_question`, `.by_question_together`; `all` is reworded to "All at once, one question per screen" because row 2's new line would otherwise read the same. New `all_together`, `by_question_all`, `by_question_together_all`. The count wording at `:49` still applies to paused votes only.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-7.patch

Step 1: write the failing test (apply this part of the patch)
```diff
diff --git a/src/components/Process/Dashboard/VoteBallot.test.tsx b/src/components/Process/Dashboard/VoteBallot.test.tsx
index 67a93cfb..658f6aa5 100644
--- a/src/components/Process/Dashboard/VoteBallot.test.tsx
+++ b/src/components/Process/Dashboard/VoteBallot.test.tsx
@@ -149,7 +149,7 @@ describe('VoteBallot', () => {
       .map((term) => term.textContent)
     expect(labels).toEqual(['Questions', 'How they are voted', 'Vote overwrite', 'Results'])
     expect(within(facts).getByText('2')).toBeInTheDocument()
-    expect(within(facts).getByText('All at once, on a single ballot')).toBeInTheDocument()
+    expect(within(facts).getByText('All at once, one question per screen')).toBeInTheDocument()
     expect(within(facts).getByText('Disabled')).toBeInTheDocument()
   })
 
@@ -176,6 +176,29 @@ describe('VoteBallot', () => {
     expect(screen.queryByText(/question by question/)).not.toBeInTheDocument()
   })
 
+  it.each([
+    [undefined, {}, 'All at once, one question per screen'],
+    [undefined, { voterLayout: 'together' }, 'All at once, on one screen'],
+    ['PAUSED', {}, 'Question by question, as they open'],
+    ['PAUSED', { voterQuestions: 'all' }, 'Question by question, with every question visible'],
+    ['PAUSED', { voterLayout: 'together' }, 'As they open, together on one screen'],
+    [
+      'PAUSED',
+      { voterLayout: 'together', voterQuestions: 'all' },
+      'As they open, on one screen with every question visible',
+    ],
+  ])('names how a vote is voted (initialStatus %s, metadata %o)', (initialStatus, metadata, line) => {
+    renderBallot(
+      createProcess({
+        ...(initialStatus ? { initialStatus } : {}),
+        questions: QUESTIONS.map((question) => ({ ...question, metadata })),
+      } as never)
+    )
+
+    const facts = screen.getByRole('region', { name: 'How voting works' })
+    expect(within(facts).getByText(line)).toBeInTheDocument()
+  })
+
   it('says the ballot is fixed and lets a manager cancel and duplicate a live vote', () => {
     renderBallot(createProcess())
 
```
Run: `npx vitest run src/components/Process/Dashboard/VoteBallot.test.tsx`
Expected: `Tests  5 failed | 13 passed (18)`

Step 2: implement (the rest of the patch)
```diff
diff --git a/src/components/Process/Dashboard/VoteBallot.tsx b/src/components/Process/Dashboard/VoteBallot.tsx
index e59d3eb1..eb3a83dd 100644
--- a/src/components/Process/Dashboard/VoteBallot.tsx
+++ b/src/components/Process/Dashboard/VoteBallot.tsx
@@ -9,7 +9,7 @@ import { useVoteText } from '~i18n/use-vote-text'
 import { getPublicProcessPath } from '~src/ssr/public-pages'
 import { ChevronRightIcon } from '~theme/icons'
 import { quantity } from '~utils/numbers'
-import { showsOpenSetTogether } from '~utils/voter-layout'
+import { showsAllQuestions, showsOpenSetTogether } from '~utils/voter-layout'
 import { BallotQuestion } from './ballot/BallotQuestion'
 import { BallotStatus } from './ballot/BallotStatus'
 import { SummaryCardHeader } from './summary/SummaryCardHeader'
@@ -46,7 +46,9 @@ const BallotPaper = ({ model }: { model: SummaryModel }) => {
   const { election, byQuestion, state, secret } = model
   const count = election.questions.length
   // Together, the count stays plain: the mode line already says the questions open together.
-  const togetherSet = byQuestion && showsOpenSetTogether(election)
+  const together = showsOpenSetTogether(election)
+  const togetherSet = byQuestion && together
+  const allQuestions = showsAllQuestions(election)
   const description = text(election.description)?.trim()
   const overwrite = shared(election.questions.map((question) => !!question.ballotProtocol?.maxVoteOverwrites))
   let results: string
@@ -66,11 +68,22 @@ const BallotPaper = ({ model }: { model: SummaryModel }) => {
     {
       id: 'mode',
       label: t('votes.ballot.label.mode', { defaultValue: 'How they are voted' }),
-      value: byQuestion
-        ? showsOpenSetTogether(election)
-          ? t('votes.ballot.mode.by_question_together', { defaultValue: 'As they open, together on one screen' })
-          : t('votes.ballot.mode.by_question', { defaultValue: 'Question by question, as they open' })
-        : t('votes.ballot.mode.all', { defaultValue: 'All at once, on a single ballot' }),
+      // One line per layout: one per screen or together, then whether voters of a paused vote see every question.
+      value: !byQuestion
+        ? together
+          ? t('votes.ballot.mode.all_together', { defaultValue: 'All at once, on one screen' })
+          : t('votes.ballot.mode.all', { defaultValue: 'All at once, one question per screen' })
+        : together
+          ? allQuestions
+            ? t('votes.ballot.mode.by_question_together_all', {
+                defaultValue: 'As they open, on one screen with every question visible',
+              })
+            : t('votes.ballot.mode.by_question_together', { defaultValue: 'As they open, together on one screen' })
+          : allQuestions
+            ? t('votes.ballot.mode.by_question_all', {
+                defaultValue: 'Question by question, with every question visible',
+              })
+            : t('votes.ballot.mode.by_question', { defaultValue: 'Question by question, as they open' }),
     },
     ...(overwrite === undefined
       ? []
diff --git a/src/i18n/locales/ca/common.json b/src/i18n/locales/ca/common.json
index d3154d3f..e4d96025 100644
--- a/src/i18n/locales/ca/common.json
+++ b/src/i18n/locales/ca/common.json
@@ -2327,9 +2327,12 @@
         "title": "La papereta ja no es pot canviar"
       },
       "mode": {
-        "all": "Totes alhora, en una sola papereta",
+        "all": "Totes alhora, una pregunta per pantalla",
+        "all_together": "Totes alhora, en una sola pantalla",
         "by_question": "Pregunta per pregunta, a mesura que s'obren",
-        "by_question_together": "A mesura que s'obren, totes juntes en una sola pantalla"
+        "by_question_all": "Pregunta per pregunta, amb totes les preguntes visibles",
+        "by_question_together": "A mesura que s'obren, totes juntes en una sola pantalla",
+        "by_question_together_all": "A mesura que s'obren, en una sola pantalla amb totes les preguntes visibles"
       },
       "options_label": "Opcions de la pregunta {{number}}",
       "points_one": "{{count, number}} punt",
diff --git a/src/i18n/locales/de/common.json b/src/i18n/locales/de/common.json
index f12b9f0d..2d077332 100644
--- a/src/i18n/locales/de/common.json
+++ b/src/i18n/locales/de/common.json
@@ -2259,9 +2259,12 @@
         "title": "Der Stimmzettel kann nicht mehr geändert werden"
       },
       "mode": {
-        "all": "Alle auf einmal, auf einem einzigen Stimmzettel",
+        "all": "Alle auf einmal, eine Frage pro Seite",
+        "all_together": "Alle auf einmal, auf einer Seite",
         "by_question": "Frage für Frage, sobald sie geöffnet werden",
-        "by_question_together": "Während sie geöffnet werden, gemeinsam auf einer Seite"
+        "by_question_all": "Frage für Frage, mit allen Fragen sichtbar",
+        "by_question_together": "Während sie geöffnet werden, gemeinsam auf einer Seite",
+        "by_question_together_all": "Während sie geöffnet werden, auf einer Seite mit allen Fragen sichtbar"
       },
       "options_label": "Optionen von Frage {{number}}",
       "points_one": "{{count, number}} Punkt",
diff --git a/src/i18n/locales/el/common.json b/src/i18n/locales/el/common.json
index 2cfd1523..e53731df 100644
--- a/src/i18n/locales/el/common.json
+++ b/src/i18n/locales/el/common.json
@@ -2259,9 +2259,12 @@
         "title": "Το ψηφοδέλτιο δεν μπορεί πλέον να αλλάξει"
       },
       "mode": {
-        "all": "Όλες ταυτόχρονα, σε ένα μόνο ψηφοδέλτιο",
+        "all": "Όλες ταυτόχρονα, μία ερώτηση ανά οθόνη",
+        "all_together": "Όλες ταυτόχρονα, σε μία οθόνη",
         "by_question": "Ερώτηση προς ερώτηση, καθώς ανοίγουν",
-        "by_question_together": "Καθώς ανοίγουν, όλες μαζί σε μία οθόνη"
+        "by_question_all": "Ερώτηση προς ερώτηση, με όλες τις ερωτήσεις ορατές",
+        "by_question_together": "Καθώς ανοίγουν, όλες μαζί σε μία οθόνη",
+        "by_question_together_all": "Καθώς ανοίγουν, σε μία οθόνη με όλες τις ερωτήσεις ορατές"
       },
       "options_label": "Επιλογές της ερώτησης {{number}}",
       "points_one": "{{count, number}} πόντος",
diff --git a/src/i18n/locales/en/common.json b/src/i18n/locales/en/common.json
index db9abfb2..deb1bc26 100644
--- a/src/i18n/locales/en/common.json
+++ b/src/i18n/locales/en/common.json
@@ -2259,9 +2259,12 @@
         "title": "The ballot can no longer be changed"
       },
       "mode": {
-        "all": "All at once, on a single ballot",
+        "all": "All at once, one question per screen",
+        "all_together": "All at once, on one screen",
         "by_question": "Question by question, as they open",
-        "by_question_together": "As they open, together on one screen"
+        "by_question_all": "Question by question, with every question visible",
+        "by_question_together": "As they open, together on one screen",
+        "by_question_together_all": "As they open, on one screen with every question visible"
       },
       "options_label": "Options of question {{number}}",
       "points_one": "{{count, number}} point",
diff --git a/src/i18n/locales/es/common.json b/src/i18n/locales/es/common.json
index 3cb9aa0f..151d4213 100644
--- a/src/i18n/locales/es/common.json
+++ b/src/i18n/locales/es/common.json
@@ -2327,9 +2327,12 @@
         "title": "La papeleta ya no se puede cambiar"
       },
       "mode": {
-        "all": "Todas a la vez, en una sola papeleta",
+        "all": "Todas a la vez, una pregunta por pantalla",
+        "all_together": "Todas a la vez, en una sola pantalla",
         "by_question": "Pregunta a pregunta, a medida que se abren",
-        "by_question_together": "A medida que se abren, todas juntas en una sola pantalla"
+        "by_question_all": "Pregunta a pregunta, con todas las preguntas visibles",
+        "by_question_together": "A medida que se abren, todas juntas en una sola pantalla",
+        "by_question_together_all": "A medida que se abren, en una sola pantalla con todas las preguntas visibles"
       },
       "options_label": "Opciones de la pregunta {{number}}",
       "points_one": "{{count, number}} punto",
diff --git a/src/i18n/locales/eu/common.json b/src/i18n/locales/eu/common.json
index c1e1f11d..8478be79 100644
--- a/src/i18n/locales/eu/common.json
+++ b/src/i18n/locales/eu/common.json
@@ -2259,9 +2259,12 @@
         "title": "Botoa ezin da jada aldatu"
       },
       "mode": {
-        "all": "Denak batera, boto-txartel bakarrean",
+        "all": "Denak batera, galdera bat pantaila bakoitzean",
+        "all_together": "Denak batera, pantaila bakarrean",
         "by_question": "Galderaz galdera, irekitzen diren heinean",
-        "by_question_together": "Irekitzen diren heinean, denak batera pantaila bakarrean"
+        "by_question_all": "Galderaz galdera, galdera guztiak ikusgai",
+        "by_question_together": "Irekitzen diren heinean, denak batera pantaila bakarrean",
+        "by_question_together_all": "Irekitzen diren heinean, pantaila bakarrean galdera guztiak ikusgai"
       },
       "options_label": "{{number}}. galderaren aukerak",
       "points_one": "{{count, number}} puntu",
diff --git a/src/i18n/locales/fr/common.json b/src/i18n/locales/fr/common.json
index 900853a1..65e351eb 100644
--- a/src/i18n/locales/fr/common.json
+++ b/src/i18n/locales/fr/common.json
@@ -2327,9 +2327,12 @@
         "title": "Le bulletin ne peut plus être modifié"
       },
       "mode": {
-        "all": "Toutes en même temps, sur un seul bulletin",
+        "all": "Toutes en même temps, une question par écran",
+        "all_together": "Toutes en même temps, sur un seul écran",
         "by_question": "Question par question, au fur et à mesure de leur ouverture",
-        "by_question_together": "Au fur et à mesure de leur ouverture, toutes ensemble sur un seul écran"
+        "by_question_all": "Question par question, avec toutes les questions visibles",
+        "by_question_together": "Au fur et à mesure de leur ouverture, toutes ensemble sur un seul écran",
+        "by_question_together_all": "Au fur et à mesure de leur ouverture, sur un seul écran avec toutes les questions visibles"
       },
       "options_label": "Options de la question {{number}}",
       "points_one": "{{count, number}} point",
diff --git a/src/i18n/locales/it/common.json b/src/i18n/locales/it/common.json
index a72350ae..7e40aece 100644
--- a/src/i18n/locales/it/common.json
+++ b/src/i18n/locales/it/common.json
@@ -2327,9 +2327,12 @@
         "title": "La scheda non può più essere modificata"
       },
       "mode": {
-        "all": "Tutte insieme, in un’unica scheda",
+        "all": "Tutte insieme, una domanda per schermata",
+        "all_together": "Tutte insieme, in un’unica schermata",
         "by_question": "Domanda per domanda, man mano che si aprono",
-        "by_question_together": "Man mano che si aprono, tutte insieme in un’unica schermata"
+        "by_question_all": "Domanda per domanda, con tutte le domande visibili",
+        "by_question_together": "Man mano che si aprono, tutte insieme in un’unica schermata",
+        "by_question_together_all": "Man mano che si aprono, in un’unica schermata con tutte le domande visibili"
       },
       "options_label": "Opzioni della domanda {{number}}",
       "points_one": "{{count, number}} punto",
diff --git a/src/i18n/locales/pt-br/common.json b/src/i18n/locales/pt-br/common.json
index 06d8f5fb..92b1f1eb 100644
--- a/src/i18n/locales/pt-br/common.json
+++ b/src/i18n/locales/pt-br/common.json
@@ -2327,9 +2327,12 @@
         "title": "A cédula não pode mais ser alterada"
       },
       "mode": {
-        "all": "Todas de uma vez, em uma única cédula",
+        "all": "Todas de uma vez, uma pergunta por tela",
+        "all_together": "Todas de uma vez, em uma única tela",
         "by_question": "Pergunta a pergunta, à medida que são abertas",
-        "by_question_together": "À medida que são abertas, todas juntas em uma única tela"
+        "by_question_all": "Pergunta a pergunta, com todas as perguntas visíveis",
+        "by_question_together": "À medida que são abertas, todas juntas em uma única tela",
+        "by_question_together_all": "À medida que são abertas, em uma única tela com todas as perguntas visíveis"
       },
       "options_label": "Opções da pergunta {{number}}",
       "points_one": "{{count, number}} ponto",
diff --git a/src/i18n/locales/pt/common.json b/src/i18n/locales/pt/common.json
index a4adcddc..191e43ed 100644
--- a/src/i18n/locales/pt/common.json
+++ b/src/i18n/locales/pt/common.json
@@ -2327,9 +2327,12 @@
         "title": "O boletim já não pode ser alterado"
       },
       "mode": {
-        "all": "Todas de uma vez, num só boletim",
+        "all": "Todas de uma vez, uma pergunta por ecrã",
+        "all_together": "Todas de uma vez, num só ecrã",
         "by_question": "Pergunta a pergunta, à medida que abrem",
-        "by_question_together": "À medida que abrem, todas juntas num só ecrã"
+        "by_question_all": "Pergunta a pergunta, com todas as perguntas visíveis",
+        "by_question_together": "À medida que abrem, todas juntas num só ecrã",
+        "by_question_together_all": "À medida que abrem, num só ecrã com todas as perguntas visíveis"
       },
       "options_label": "Opções da pergunta {{number}}",
       "points_one": "{{count, number}} ponto",
```
Run: `npx vitest run src/components/Process/Dashboard/VoteBallot.test.tsx`
Expected: `Tests  18 passed (18)`
Then `pnpm translations`, edit `votes.ballot.mode.all` by hand in `en` and every locale, fill the three new keys, and `npx vitest run src/i18n src/components/Process/Dashboard` → `Test Files  23 passed (23)`, `Tests  296 passed (296)`.

Step 3: commit
`git -c commit.gpgsign=false commit -m "feat(dashboard): name each voter layout in how a vote is voted" -- src/components/Process/Dashboard/VoteBallot.tsx src/components/Process/Dashboard/VoteBallot.test.tsx src/i18n/locales`

Interfaces this task provides to later tasks: none.

### Task 8: e2e journeys and docs
Model: standard   Repo: /home/lucasmenendez/vocdoni-app/.worktrees/feature-question-by-question-always-available   Files: e2e/helpers/flows.ts, e2e/voter-journey-all-at-once.e2e.ts, new e2e/voter-journey-one-screen.e2e.ts, e2e/README.md, README.md
Goal: AC8 and the docs: the create helper turns "Question by question" on unless a spec passes `oneByOne: false` (deviation 7); the all-at-once journey says so explicitly; a new journey votes two questions on one screen (`roomSet`) and reads the receipt with two codes. `README.md` and `e2e/README.md` describe the flag as governing the card's three switches.
Patch: .delivery/2026-12-03-voter-layout-options/patches/task-8.patch

Step 1: no unit test: the e2e suite needs the docker stack (`pnpm test:e2e:stack`, several minutes), run by the controller at the gate.

Step 2: implement (the whole patch)
```diff
diff --git a/README.md b/README.md
index 3358989d..77ac3dc9 100644
--- a/README.md
+++ b/README.md
@@ -118,11 +118,12 @@ there, here's a list of variables you can use:
   read at runtime, so a single build/image can be branded with `docker run -e SHOW_ORG_LOGO=true`.
 - `DISABLE_ANONYMOUS_VOTING` set it to `true` to hide the anonymous voting option from the process
   creation wizard. Unset or any other value leaves the option available. Read at runtime.
-- `QUESTION_BY_QUESTION` set it to `false` (or `0`) to hide the "Open the questions yourself" switch from the process
-  wizard, which starts a vote with its questions paused. Unset or any other value offers it. It only hides the
-  switch: votes that started paused are managed either way. While the questions start paused, the wizard also shows a
-  "Question by question" switch that decides whether questions opened together are answered one per screen or all on
-  one screen. Read at runtime.
+- `QUESTION_BY_QUESTION` set it to `false` (or `0`) to hide the voter layout card from the process wizard. Unset or
+  any other value offers it, with three switches: "Question by question" (voters answer one question per screen; off,
+  the default, shows them on one screen), "Open the questions yourself" (the vote starts with its questions paused)
+  and, on a paused vote, "Show every question" (voters see every question, not only the open ones; on by default). It
+  only hides the card: a draft that already made a choice shows it read-only and keeps it, and published votes keep
+  their layout either way. Read at runtime.
 - `CERT_GATEWAY_URL` the base https origin of the certificate gateway, port included (for example
   `https://cert.vocdoni.io:15140`). When unset, the "digital certificate" voter sign-in option is hidden.
   Each sign-in attempt goes to a fresh random subdomain of it, on the same port (for example
diff --git a/e2e/README.md b/e2e/README.md
index 64224062..77c8217f 100644
--- a/e2e/README.md
+++ b/e2e/README.md
@@ -99,17 +99,18 @@ plans were retired fails signup with `no default plan available`.
 
 ## What it covers
 
-| Spec                                 | Journey                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
-| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
-| `signup-otp.e2e.ts`                  | Register → read the verification code out of the emailed message (and check its link points back at this app) → verify → create an organization → land in `/admin`. Plus the negative case: a wrong code is rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
-| `csp-2fa-voting.e2e.ts`              | The whole organizer→voter chain: signup → organization → CSV memberbase import → create a process with `memberNumber` credentials and an **email 2FA** census → publish on-chain → then, in a separate browser context, identify as a voter, receive the OTP, submit it and cast a ballot. Plus: a non-member gets no OTP mailed to them.                                                                                                                                                                                                                                                                                                                                                                    |
-| `weighted-question-matrix.e2e.ts`    | The manual QA "creating processes matrix", folded into one journey: a **weighted** census (memberbase weight column → voting power) and one process mixing single+extended, multi+plain and multi+extended questions — each question its own on-chain election, voted in one batch. Asserts the voter sees their weight and that public tallies count it (7, not 1) per selected choice.                                                                                                                                                                                                                                                                                                                     |
-| `anonymous-voting.e2e.ts`            | The CSP + 2FA journey again, with **anonymous ballots** switched on in the wizard: the CSP blind-signs a ballot it never sees (a `blindPoint` → `blindSign` proof) instead of signing the voter's address. Asserts the one-time receipt notice after casting, and that a never-authenticated observer sees the ballot counted on-chain.                                                                                                                                                                                                                                                                                                                                                                      |
-| `member-password-voting.e2e.ts`      | A census authenticated by `memberNumber` + **member password**, no 2FA: the passwords come in through the CSV import, a wrong password gets the generic not-in-census error, the right one logs in and votes. Asserts no request from either browser carries a plaintext password (the app sends only the org-salted hash).                                                                                                                                                                                                                                                                                                                                                                                  |
-| `check-vote-after-end.e2e.ts`        | A plain CSP + email 2FA vote closing five minutes after publishing: a member votes and notes the receipt codes, then a storage-less context (another device) waits for the closed screen, clicks "Check your vote", identifies again and must see the same codes on the already-voted screen. A refusal from the backend names the step and the HTTP error. About ten minutes, so it sets its own timeout.                                                                                                                                                                                                                                                                                                   |
-| `question-by-question-voting.e2e.ts` | A question-by-question vote (create form "Open the questions yourself", auth-only `memberNumber` census), organiser and voter in two contexts: the voter identifies first and sees the not-started room, then follows the organiser with no reload through every room frame (open question, cast with exactly one ballot in the `sign-batch` request, the closed question's result, skip, back and "Vote now", missed, cast again), the closed screen and the results; a second context checks the receipt (two codes) and an observer reads the per-question counts. It fails if the app runs with `QUESTION_BY_QUESTION=false`, which hides the switch. Each wait on the voter's poll is up to 90 seconds. |
-| `voter-journey-all-at-once.e2e.ts`   | The all-at-once voter journey on a two-question email 2FA census: welcome, both questions, review, "Change" on the first question, cast and the receipt; a reload and a second identification for the already-voted screen and the provisional results; the paused screen for a second member and its move to welcome on resume; the end, the closed screen and the final results.                                                                                                                                                                                                                                                                                                                           |
-| `payg-checkout.e2e.ts`               | Opt-in (Stripe mode, see below): a census above the free size is refused at Publish for lack of balance → pay through Stripe Checkout Elements in the test sandbox → the backend credits the wallet, debits the process and publishes it. Also a wallet top-up from the billing page, checked against the ledger.                                                                                                                                                                                                                                                                                                                                                                                            |
+| Spec                                 | Journey                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
+| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
+| `signup-otp.e2e.ts`                  | Register → read the verification code out of the emailed message (and check its link points back at this app) → verify → create an organization → land in `/admin`. Plus the negative case: a wrong code is rejected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
+| `csp-2fa-voting.e2e.ts`              | The whole organizer→voter chain: signup → organization → CSV memberbase import → create a process with `memberNumber` credentials and an **email 2FA** census → publish on-chain → then, in a separate browser context, identify as a voter, receive the OTP, submit it and cast a ballot. Plus: a non-member gets no OTP mailed to them.                                                                                                                                                                                                                                                                                                                                                                                   |
+| `weighted-question-matrix.e2e.ts`    | The manual QA "creating processes matrix", folded into one journey: a **weighted** census (memberbase weight column → voting power) and one process mixing single+extended, multi+plain and multi+extended questions — each question its own on-chain election, voted in one batch. Asserts the voter sees their weight and that public tallies count it (7, not 1) per selected choice.                                                                                                                                                                                                                                                                                                                                    |
+| `anonymous-voting.e2e.ts`            | The CSP + 2FA journey again, with **anonymous ballots** switched on in the wizard: the CSP blind-signs a ballot it never sees (a `blindPoint` → `blindSign` proof) instead of signing the voter's address. Asserts the one-time receipt notice after casting, and that a never-authenticated observer sees the ballot counted on-chain.                                                                                                                                                                                                                                                                                                                                                                                     |
+| `member-password-voting.e2e.ts`      | A census authenticated by `memberNumber` + **member password**, no 2FA: the passwords come in through the CSV import, a wrong password gets the generic not-in-census error, the right one logs in and votes. Asserts no request from either browser carries a plaintext password (the app sends only the org-salted hash).                                                                                                                                                                                                                                                                                                                                                                                                 |
+| `check-vote-after-end.e2e.ts`        | A plain CSP + email 2FA vote closing five minutes after publishing: a member votes and notes the receipt codes, then a storage-less context (another device) waits for the closed screen, clicks "Check your vote", identifies again and must see the same codes on the already-voted screen. A refusal from the backend names the step and the HTTP error. About ten minutes, so it sets its own timeout.                                                                                                                                                                                                                                                                                                                  |
+| `question-by-question-voting.e2e.ts` | A question-by-question vote (create form "Open the questions yourself", auth-only `memberNumber` census), organiser and voter in two contexts: the voter identifies first and sees the not-started room, then follows the organiser with no reload through every room frame (open question, cast with exactly one ballot in the `sign-batch` request, the closed question's result, skip, back and "Vote now", missed, cast again), the closed screen and the results; a second context checks the receipt (two codes) and an observer reads the per-question counts. It fails if the app runs with `QUESTION_BY_QUESTION=false`, which hides the voter layout switches. Each wait on the voter's poll is up to 90 seconds. |
+| `voter-journey-one-screen.e2e.ts`    | A two-question email 2FA census created with "Question by question" off: welcome, then both questions on one screen (`roomSet`), one cast and the receipt with two codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
+| `voter-journey-all-at-once.e2e.ts`   | The all-at-once voter journey on a two-question email 2FA census created with "Question by question" on: welcome, both questions, review, "Change" on the first question, cast and the receipt; a reload and a second identification for the already-voted screen and the provisional results; the paused screen for a second member and its move to welcome on resume; the end, the closed screen and the final results.                                                                                                                                                                                                                                                                                                   |
+| `payg-checkout.e2e.ts`               | Opt-in (Stripe mode, see below): a census above the free size is refused at Publish for lack of balance → pay through Stripe Checkout Elements in the test sandbox → the backend credits the wallet, debits the process and publishes it. Also a wallet top-up from the billing page, checked against the ledger.                                                                                                                                                                                                                                                                                                                                                                                                           |
 
 Everything runs through the UI. Nothing is provisioned behind the app's back, so
 a break anywhere along that chain fails here.
@@ -119,7 +120,9 @@ The voter side drives the guided voter page (one screen at a time) through struc
 `question`, `review`, `receipt`, `results`...), `voter-continue` and `voter-cast` are the ballot's two buttons,
 `vote-receipt` is the receipt and `voter-show-results` the identify screen's link to the live count
 (`process-vote-count`, read by the observers). Questions are readable only after identifying, so the extended-info
-and weight assertions sit on the question and review screens.
+and weight assertions sit on the question and review screens. The create helper turns "Question by question" on unless a
+spec passes `oneByOne: false`, so the specs step one question per screen; the switch needs `QUESTION_BY_QUESTION` on, as
+`playwright.config.ts` pins it.
 
 ## Pay-per-process checkout
 
diff --git a/e2e/helpers/flows.ts b/e2e/helpers/flows.ts
index 0b73d9fb..5020a808 100644
--- a/e2e/helpers/flows.ts
+++ b/e2e/helpers/flows.ts
@@ -208,6 +208,11 @@ export type ProcessSpec = {
    * QUESTION_BY_QUESTION=false.
    */
   startPaused?: boolean
+  /**
+   * The create form's "Question by question" switch, off on a new form: voters answer one question per screen. On by
+   * default here, so the specs keep stepping through the questions; `false` keeps every question on one screen.
+   */
+  oneByOne?: boolean
   /**
    * "Show the results to voters": the voting page offers the live count and the results. Off by default, as in the
    * wizard, so a spec that reads results turns it on.
@@ -284,6 +289,12 @@ export const fillProcessWizard = async (page: Page, spec: ProcessSpec): Promise<
   await page.reload()
   await expect(page.locator('input[name="title"]')).toHaveValue(spec.title)
 
+  if (spec.oneByOne ?? true) {
+    const oneByOne = page.locator('input[name="oneByOne"]')
+    await toggleSwitch(page.locator('[data-scope="switch"]').filter({ has: oneByOne }))
+    await expect(oneByOne).toBeChecked()
+  }
+
   if (spec.startPaused) {
     // Same switch shape as the voter-results one below: the hidden input carries the form field name.
     const startPaused = page.locator('input[name="startPaused"]')
diff --git a/e2e/voter-journey-all-at-once.e2e.ts b/e2e/voter-journey-all-at-once.e2e.ts
index 343e024f..07d72162 100644
--- a/e2e/voter-journey-all-at-once.e2e.ts
+++ b/e2e/voter-journey-all-at-once.e2e.ts
@@ -50,6 +50,8 @@ test.describe('the all-at-once voter journey', () => {
       title: `E2E journey ${seed}`,
       questions: QUESTIONS,
       voterResults: true,
+      // One question per screen, the stepped flow this journey covers (the form's default is every question on one).
+      oneByOne: true,
     })
     expect(processId).toBeTruthy()
 
diff --git a/e2e/voter-journey-one-screen.e2e.ts b/e2e/voter-journey-one-screen.e2e.ts
new file mode 100644
index 00000000..85efdd40
--- /dev/null
+++ b/e2e/voter-journey-one-screen.e2e.ts
@@ -0,0 +1,64 @@
+import { makeMembers } from './helpers/data'
+import {
+  authenticateVoterWithOtp,
+  createAndPublishTwoFactorProcess,
+  importMembers,
+  type QuestionSpec,
+  receiptCodes,
+  signUpWithOrganization,
+  submitBallot,
+  voterScreen,
+} from './helpers/flows'
+import { expect, prepareContext, test } from './helpers/fixtures'
+
+/**
+ * The single-screen voter journey: a vote created with "Question by question" off. Email 2FA census of two
+ * single-choice questions: the welcome, both questions on one screen (`roomSet`), one cast and the receipt.
+ */
+
+const QUESTIONS: QuestionSpec[] = [
+  { title: 'First question', choices: [{ label: 'Agree first' }, { label: 'Disagree first' }] },
+  { title: 'Second question', choices: [{ label: 'Agree second' }, { label: 'Disagree second' }] },
+]
+
+test.describe('the single-screen voter journey', () => {
+  // Signup, publish and one vote.
+  test.setTimeout(15 * 60_000)
+
+  test('a member answers every question on one screen and casts them once', async ({ page, browser }) => {
+    const seed = String(Date.now()).slice(-6)
+    const members = makeMembers(2, seed)
+
+    await signUpWithOrganization(page, `One Screen Org ${seed}`)
+    await importMembers(page, members)
+    const processId = await createAndPublishTwoFactorProcess(page, {
+      title: `E2E one screen ${seed}`,
+      questions: QUESTIONS,
+      oneByOne: false,
+    })
+    expect(processId).toBeTruthy()
+
+    const voterContext = await browser.newContext()
+    await prepareContext(voterContext)
+    const voter = await voterContext.newPage()
+    try {
+      await voter.goto(`/processes/${processId}`)
+      await authenticateVoterWithOtp(voter, members[0])
+      await voterScreen(voter, 'welcome').locator('[data-scope="action-bar"] button').first().click()
+
+      const ballot = voterScreen(voter, 'roomSet')
+      await expect(ballot).toBeVisible({ timeout: 30_000 })
+      for (const question of QUESTIONS) {
+        const group = ballot.getByRole('radiogroup', { name: question.title })
+        // The fields stay disabled until the SDK reports the voter able to vote, which can land after identification.
+        await expect(group.locator('input[type="radio"]').first()).toBeEnabled({ timeout: 60_000 })
+        await group.locator('input[type="radio"][value="0"]').check({ force: true })
+      }
+
+      await submitBallot(voter)
+      expect(await receiptCodes(voter.getByTestId('vote-receipt'))).toHaveLength(2)
+    } finally {
+      await voterContext.close()
+    }
+  })
+})
```
Run: `npx tsc -p e2e && npx prettier --check e2e`
Expected: no output from `tsc`; `All matched files use Prettier code style!` (`README.md` is outside Prettier's scope: do not reformat it).
Controller at the gate: `pnpm test:e2e:stack` → every spec green, including `voter-journey-one-screen.e2e.ts` and `voter-journey-all-at-once.e2e.ts`.

Step 3: commit
`git add e2e/voter-journey-one-screen.e2e.ts`, then `git -c commit.gpgsign=false commit -m "test(e2e): cover the single-screen ballot and keep the stepped journey one per screen" -- README.md e2e/README.md e2e/helpers/flows.ts e2e/voter-journey-all-at-once.e2e.ts e2e/voter-journey-one-screen.e2e.ts`

Interfaces this task provides to later tasks: `ProcessSpec.oneByOne?: boolean` in the e2e helpers.

## Merge and release
1. Full suites, run in the scratch at the last task (9c8828cf):
   - lint (`tsc && tsc -p e2e && prettier --check src e2e && knip`) → clean (knip prints only its two existing configuration hints).
   - `npx vitest run` → `Test Files  2 failed | 368 passed | 2 skipped (372)`, `Tests  7 failed | 4226 passed | 2 skipped (4235)`. The 7 failures are the pre-existing act() ones; the base 3cc11047 gives `Test Files  2 failed | 366 passed | 2 skipped (370)`, `Tests  7 failed | 4168 passed | 2 skipped (4177)`, the same 7 tests.
   - `pnpm translations` → leaves the tree clean.
   - Not run here: `pnpm ui:snapshot` light and dark (AC7: the card, `roomAll`, `roomRead`, the browse buttons), `pnpm test:e2e:stack` (AC8). The controller runs both at the gate.
2. Merge order: the eight task commits on `feature/question-by-question-always-available` (base 3cc11047), then a PR to `develop` (stacked on nothing; CI runs lint, tests and build). The PR carries before and after screenshots of the create card and the voter screens, light and dark, and says that the card uses the existing `Card variant="section"` (no new variant).
3. Release: none in this repo beyond the PR to `develop` (deploys to app-dev); `develop` → `stage` → `main` through the normal release PRs.
4. **Owner OK required before:** pushing the branch; opening the PR; merging it into `develop`; any release PR to `stage` or `main`.
5. Post-release checks on app-dev: create a non-paused two-question vote with "Question by question" off and vote it (welcome, one screen, receipt); a paused vote with "Show every question" on, in each layout (one screen with closed and to-open questions disabled; browsing with previous/next and the rail); an existing paused vote and an existing regular vote still show their old screens; "How they are voted" on each.

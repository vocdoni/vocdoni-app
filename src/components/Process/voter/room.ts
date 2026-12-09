import type { RoomFacts, RoomQuestion, VoterScreen } from './voter-flow'
import { isRoomCast, isRoomEligible, roomGroup } from './voter-flow'

// The rail and the strip of the walk and of a together vote.

/** A question's look in the rail (ui/StepRail state) and which note goes under its title. */
export type RoomRowState = 'pending' | 'now' | 'done' | 'skipped'
export type RoomNote =
  | 'waiting'
  | 'open'
  | 'openVoted'
  | 'openSkipped'
  | 'openLost'
  | 'paused'
  | 'closed'
  | 'closedVoted'
  | 'closedMissed'
  | 'closedLost'
  | 'closedUnknown'
  | 'closedLate'
  | 'canceled'

const CLOSED = new Set(['closed', 'notOpened', 'canceled'])
const isClosed = (question: RoomQuestion) => CLOSED.has(question.state)

/**
 * One question's row: to open, open ("Oberta ara", or "No l'has votada" once skipped), cast and open ("Has votat.
 * Esperant que es tanqui."), closed and cast ("Tancada", a tick), closed and not cast ("Tancada. No l'has votada.", the
 * quiet ring). A held (paused) question stays current; a canceled one is quiet. Only a vote the chain holds (or the CSP
 * authorised, anonymous) gets the tick: a lost one says it was not recorded, one of unknown outcome that it could not
 * be confirmed (gate-3 F2, F3).
 */
export const roomRowOf = (question: RoomQuestion, skipped: boolean): { state: RoomRowState; note: RoomNote } => {
  switch (question.state) {
    case 'open':
      if (question.cast === 'lost') return { state: 'now', note: 'openLost' }
      if (isRoomCast(question)) return { state: 'done', note: 'openVoted' }
      return { state: 'now', note: skipped ? 'openSkipped' : 'open' }
    case 'paused':
      return { state: 'now', note: 'paused' }
    case 'closed':
      if (question.cast === 'lost') return { state: 'skipped', note: 'closedLost' }
      if (question.cast === 'unknown') return { state: 'skipped', note: 'closedUnknown' }
      if (question.cast === 'late') return { state: 'skipped', note: 'closedLate' }
      if (!isRoomCast(question)) return { state: 'skipped', note: 'closedMissed' }
      // "Tancada. Has votat." when the voter is shown the result and their vote is on chain.
      return { state: 'done', note: question.showsResult && question.cast === 'recorded' ? 'closedVoted' : 'closed' }
    case 'notOpened':
      // A question the vote ended before it ever opened: closed but never available to vote.
      return { state: 'pending', note: 'closed' }
    case 'canceled':
      return { state: 'pending', note: 'canceled' }
    default:
      return { state: 'pending', note: 'waiting' }
  }
}

/**
 * The tag beside a read-only question's title (spec D6): voted only for a vote the chain holds; an anonymous vote
 * authorised elsewhere (`signed`) or one the chain does not hold where the rail has no sentence for it (`unconfirmed`)
 * keeps the SDK's sentence; any other question its rail note. Muted: neither open nor voted.
 */
export type ReadOnlyTag = RoomNote | 'voted' | 'signed' | 'unconfirmed'

export const readOnlyTagOf = (
  entry: RoomQuestion | undefined,
  { skipped, voted, status }: { skipped: boolean; voted: boolean; status?: string }
): { tag: ReadOnlyTag; muted: boolean } => {
  const open = !entry || entry.state === 'open'
  if (voted) return { tag: 'voted', muted: false }
  if (entry?.cast === 'authorised' || status === 'signed') return { tag: 'signed', muted: !open }
  if (!entry) return { tag: status === 'unconfirmed' ? 'unconfirmed' : 'open', muted: false }
  // The rail has no sentence for a lost vote on a question that is paused or not open yet: the SDK's says it.
  if (entry.cast === 'lost' && entry.state !== 'open' && entry.state !== 'closed')
    return { tag: 'unconfirmed', muted: true }
  return { tag: roomRowOf(entry, skipped).note, muted: !open }
}

/** From this many questions the rail folds (board 1b is drawn with 20; plan Q5). */
const ROOM_RAIL_FOLD_FROM = 9
/** The questions shown after the open one (or the next to open) before the rest fold. */
const ROOM_RAIL_AHEAD = 3

export type RoomRailEntry =
  | { kind: 'row'; index: number; state: RoomRowState; note: RoomNote }
  /** "Preguntes 1 a 12. Tancades." (1-based numbers). */
  | { kind: 'closed'; from: number; to: number }
  /** "+4", "4 preguntes més. De la 17 a la 20." (1-based numbers). */
  | { kind: 'more'; from: number; to: number; count: number }

export type RoomRailExpanded = { closed: boolean; more: boolean }

// The open (or held) question, else the next to open, else past the end.
const anchorOf = (questions: readonly RoomQuestion[]): number => {
  const open = questions.findIndex((question) => question.state === 'open' || question.state === 'paused')
  if (open !== -1) return open
  const next = questions.findIndex((question) => question.state === 'toOpen')
  return next === -1 ? questions.length : next
}

/**
 * The rail's entries. A long agenda folds the closed run before the anchor into one row, keeps the anchor and the
 * three next, and folds the rest into a last row; each fold opens on its own ("Mostra-les"). A group folds only when it
 * would hide two rows or more. The folds count the rows shown: a question this voter may not vote has none.
 */
export const roomRail = (room: RoomFacts, skipped: readonly string[], expanded: RoomRailExpanded): RoomRailEntry[] => {
  const { questions } = room
  // Each row keeps its agenda number, so the numbers of the shown rows may skip.
  const shown = questions.flatMap((question, index) => (isRoomEligible(question) ? [index] : []))
  const rows = shown.map((index) => ({
    kind: 'row' as const,
    index,
    ...roomRowOf(questions[index], skipped.includes(questions[index].id)),
  }))
  if (rows.length < ROOM_RAIL_FOLD_FROM) return rows
  const visible = shown.map((index) => questions[index])
  const anchor = anchorOf(visible)
  let closedRun = 0
  while (closedRun < anchor && isClosed(visible[closedRun])) closedRun++
  const foldClosed = !expanded.closed && closedRun >= 2
  const moreFrom = anchor + ROOM_RAIL_AHEAD + 1
  const moreCount = rows.length - moreFrom
  const foldMore = !expanded.more && moreCount >= 2
  const entries: RoomRailEntry[] = foldClosed
    ? [{ kind: 'closed', from: rows[0].index + 1, to: rows[closedRun - 1].index + 1 }]
    : []
  rows.forEach((row, position) => {
    if ((foldClosed && position < closedRun) || (foldMore && position >= moreFrom)) return
    entries.push(row)
  })
  if (foldMore) {
    entries.push({
      kind: 'more',
      from: rows[moreFrom].index + 1,
      to: rows[rows.length - 1].index + 1,
      count: moreCount,
    })
  }
  return entries
}

export type RoomProgressKind = 'open' | 'skipped' | 'none'
/** What a together vote's strip says and how far its line goes: `value` of `total` (StepProgress). */
export type RoomProgress = { kind: RoomProgressKind; current: number; closed: number; total: number; value: number }

/**
 * A together vote's strip below `lg`: the open set's last question with "open now", or "You haven't voted on it" once
 * skipped (line to its place); "No question open. 3 of 4 closed" (line to the closed ones). Null on any other screen.
 */
export const roomProgress = (room: RoomFacts, screen: VoterScreen): RoomProgress | null => {
  // The strip counts the questions this voter may vote, so its places run over those alone (the rail keeps the numbers).
  const votable = room.questions.filter(isRoomEligible)
  const total = votable.length
  const closed = votable.filter(isClosed).length
  const at = (kind: RoomProgressKind, index: number): RoomProgress => {
    const current = votable.indexOf(room.questions[index]) + 1
    return { kind, current, closed, total, value: current }
  }
  switch (screen.kind) {
    case 'roomOpen':
      return at('open', screen.index)
    case 'roomSet':
      return at('open', screen.set[screen.set.length - 1])
    // Every question on one screen: the line runs to the last open one, or to the closed ones when none is open.
    case 'roomAll': {
      const group = roomGroup(room.questions)
      if (group.length) return at('open', group[group.length - 1])
      return { kind: 'none', current: 0, closed, total, value: closed }
    }
    case 'roomSkipped':
      return at('skipped', screen.index)
    default:
      return null
  }
}

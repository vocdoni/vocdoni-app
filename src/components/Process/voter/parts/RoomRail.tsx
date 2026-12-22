import { Button } from '@chakra-ui/react'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StepProgress } from '~components/ui/StepProgress'
import { StepRail, type StepRailItem } from '~components/ui/StepRail'
import { useVoterFlow } from '../flow-context'
import { textOf } from '../format'
import { SUMMARY } from '../voter-flow'
import { roomProgress, roomRail, type RoomNote, type RoomProgress, type RoomRailExpanded } from '../room'

// Literal keys, so the extractor sees every one.
export const noteText = (t: TFunction, note: RoomNote): string => {
  switch (note) {
    case 'waiting':
      return t('voter.room.state.waiting')
    case 'open':
      return t('voter.room.state.open')
    case 'openVoted':
      return t('voter.room.state.open_voted')
    case 'openSkipped':
      return t('voter.room.state.open_skipped')
    case 'openLost':
      return t('voter.room.state.open_lost')
    case 'paused':
      return t('voter.room.state.paused')
    case 'closed':
      return t('voter.room.state.closed')
    case 'closedVoted':
      return t('voter.room.state.closed_voted')
    case 'closedMissed':
      return t('voter.room.state.closed_missed')
    case 'closedLost':
      return t('voter.room.state.closed_lost')
    case 'closedUnknown':
      return t('voter.room.state.closed_unknown')
    case 'closedLate':
      return t('voter.room.state.closed_late')
    case 'canceled':
      return t('voter.room.state.canceled')
  }
}

/**
 * The agenda from `lg`: each question's state for this voter, the long agenda folded. On the walk every question of
 * it but the one on screen is a link to its screen, a canceled one stays unlinked, and a last row goes to the summary.
 * A together vote's rows are not links: its questions are on one screen.
 */
export const RoomRail = () => {
  const { t } = useTranslation()
  const { facts, screen, walk, casting, goTo, election } = useVoterFlow()
  const onScreen = screen.kind === 'question' ? screen.index : -1
  const [expanded, setExpanded] = useState<RoomRailExpanded>({ closed: false, more: false })
  if (!facts.room) return null
  const onWalk = !facts.openSetTogether
  const items: StepRailItem[] = roomRail(facts.room, expanded).map((entry) => {
    if (entry.kind === 'closed') {
      return {
        id: 'fold-closed',
        number: '',
        title: t('voter.room.fold_closed', { from: entry.from, to: entry.to }),
        state: 'done',
        detail: (
          <>
            {t('voter.room.fold_closed_note')}{' '}
            <Button variant='text-action' onClick={() => setExpanded((open) => ({ ...open, closed: true }))}>
              {t('voter.room.show_them')}
            </Button>
          </>
        ),
      }
    }
    if (entry.kind === 'more') {
      return {
        id: 'fold-more',
        number: `+${entry.count}`,
        title: t('voter.room.fold_more', { count: entry.count }),
        state: 'more',
        detail: (
          <>
            {t('voter.room.fold_more_note', { from: entry.from, to: entry.to })}{' '}
            <Button variant='text-action' onClick={() => setExpanded((open) => ({ ...open, more: true }))}>
              {t('voter.room.show_them')}
            </Button>
          </>
        ),
      }
    }
    const question = election.questions[entry.index]
    return {
      id: question.id,
      number: String(entry.index + 1),
      title: textOf(question.title as Parameters<typeof textOf>[0]),
      state: entry.state,
      current: entry.index === onScreen,
      detail: noteText(t, entry.note),
      // Not the question on screen: a move to it would push a duplicate step and drop its cast's sentence.
      onSelect:
        onWalk && walk.includes(entry.index) && entry.index !== onScreen && !casting
          ? () => goTo({ name: 'question', index: entry.index })
          : undefined,
    }
  })
  // The rail is not drawn on the summary itself (`VoterView`), so its row is never the current one.
  if (onWalk) {
    items.push({
      id: 'summary',
      number: '',
      title: t('voter.walk.summary'),
      state: 'pending',
      onSelect: casting ? undefined : () => goTo(SUMMARY),
    })
  }
  return <StepRail items={items} />
}

const progressLabel = (t: TFunction, progress: RoomProgress): string => {
  const { current, total, closed } = progress
  switch (progress.kind) {
    case 'open':
      return t('voter.progress.room_open', { current, total })
    case 'none':
      return t('voter.progress.room_none', { count: closed, total })
  }
}

/**
 * The strip's label and line below `lg`. On the walk: "Question N of M" over the walk, with the way to the summary
 * beside it (the summary itself shows no step). A together vote: its set's place (`roomProgress`).
 */
export const RoomStepProgress = () => {
  const { t } = useTranslation()
  const { facts, screen, walk, casting, goTo } = useVoterFlow()
  if (screen.kind === 'question') {
    const current = walk.indexOf(screen.index) + 1
    return (
      <StepProgress
        label={t('voter.progress.question', { current, total: walk.length })}
        value={current}
        total={walk.length}
        action={
          <Button variant='text-action' disabled={casting} onClick={() => goTo(SUMMARY)}>
            {t('voter.walk.summary')}
          </Button>
        }
      />
    )
  }
  const progress = facts.room ? roomProgress(facts.room, screen) : null
  if (!progress) return null
  return <StepProgress label={progressLabel(t, progress)} value={progress.value} total={progress.total} />
}

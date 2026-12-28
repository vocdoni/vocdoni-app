import { Box, Heading, Status, useSlotRecipe } from '@chakra-ui/react'
import { BallotType, tryInferQuestionBallotType } from '@vocdoni/ballot'
import {
  getQuestionChoiceMeta,
  hasExtendedChoiceMeta,
  QuestionChoice,
  useReactComponentsLocalize,
} from '@vocdoni/react-components'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Markdown } from '~components/ui/Markdown'
import { visibleChoices } from '~utils/question-tally'
import { useVoterFlow } from '../flow-context'
import { describeAnswer, textOf } from '../format'
import { questionResultShown } from '../question-result'
import { readOnlyTagOf, type ReadOnlyTag } from '../room'
import { questionTitleId } from '../voter-components'
import { isVoteOver } from '../voter-flow'
import { QuestionResultCard } from './QuestionResultCard'
import { QuestionVote } from './QuestionVote'
import { WillVoteHint } from './RoomCastControls'
import { noteText } from './RoomRail'
import { ScreenHeading, ScreenHelp } from './ScreenParts'
import { VoterDescription } from './VoterDescription'

const tagText = (t: TFunction, localize: (key: string) => string, tag: ReadOnlyTag): string => {
  switch (tag) {
    case 'voted':
      return t('voter.room.state.voted')
    case 'signed':
      return localize('vote.disabled.signed')
    case 'unconfirmed':
      return localize('vote.disabled.unconfirmed')
    default:
      return noteText(t, tag)
  }
}

/** What a question's tag and "You voted" line read: its state for this voter, and the answer this session landed. */
export const useQuestionRecord = (index: number, { skipped }: { skipped: boolean }) => {
  const { t } = useTranslation()
  const { election, facts, state, chain, statuses } = useVoterFlow()
  const question = election.questions[index]
  const entry = facts.room?.questions[index]
  // In the room its cast says it; outside it, every question is open and the chain record says it (the same inputs).
  const voted = entry ? entry.cast === 'recorded' : chain[index] === 'recorded'
  const { tag, muted } = readOnlyTagOf(entry, { skipped, voted, status: statuses[index] })
  const type = tryInferQuestionBallotType(question as Parameters<typeof tryInferQuestionBallotType>[0])
  // Only a vote this session landed names its answer: one found already voted is another device's.
  const landed =
    voted && !state.dropped.some((drop) => drop.questionId === question.id) ? state.landed[String(index)] : undefined
  // A ranking reads as positions, not ticks.
  const chosen = type === BallotType.Ranked ? [] : [landed ?? []].flat()
  const ticked = question.choices.some((choice) => chosen.includes(String(choice.value)))
  // The answer this session landed, in words ("You voted: X"); empty when none is known.
  const answer =
    landed !== undefined
      ? describeAnswer(
          question,
          landed,
          {
            blank: t('voter.question.blank'),
            ranked: (position: number, label: string) => t('voter.answer.ranked_item', { position, label }),
          },
          { positions: true }
        )
      : ''
  return { entry, tag, muted, type, chosen, ticked, answer }
}

/** A question's state tag for this voter ("Voted", "Closed. You didn't vote on it."…), in the ballot's status line. */
export const QuestionTag = ({ tag }: { tag: ReadOnlyTag }) => {
  const { t } = useTranslation()
  const localize = useReactComponentsLocalize()
  return (
    // The tag's word carries the state; a muted title only echoes it.
    <Status.Root size='ballot' tone={tag === 'voted' || tag === 'open' ? 'success' : 'gray'}>
      <Status.Indicator />
      {tagText(t, localize, tag)}
    </Status.Root>
  )
}

/**
 * A question the voter cannot answer now, read-only: its state tag, title, description, the receipt of a vote the
 * chain holds, and either its disabled options or, while the vote runs, its result when `questionResultShown`: the
 * result names every option. Only a cast this session landed ticks its answer (in words with no options to tick, and
 * for a ranking). `heading`: the screen's own h1, else an h2.
 */
export const QuestionReadOnly = ({
  index,
  heading = false,
  focus,
}: {
  index: number
  heading?: boolean
  /** Whether the heading takes the focus when it mounts; the screen's own rule (`moved`) by default. */
  focus?: boolean
}) => {
  const { t } = useTranslation()
  const { election, facts, state, moved } = useVoterFlow()
  const question = election.questions[index]
  const grid = question.choices.some((choice) => !!getQuestionChoiceMeta(choice).image)
  const styles = useSlotRecipe({ key: 'ElectionQuestions' })({ layout: grid ? 'voterGrid' : 'voter' })
  const { entry, tag, muted, type, chosen, ticked, answer } = useQuestionRecord(index, { skipped: false })
  const running = !isVoteOver(facts) && facts.room?.voteState !== 'closed'
  const result = running && !!entry && questionResultShown(election, question, entry)
  const title = textOf(question.title as Parameters<typeof textOf>[0])
  const description = textOf(question.description as Parameters<typeof textOf>[0])
  const titleId = questionTitleId(String(index))
  const multiple = type === BallotType.MultiChoice || type === BallotType.Approval
  const presentation = question.choices.some(hasExtendedChoiceMeta) ? 'extended' : 'basic'

  return (
    <>
      <QuestionTag tag={tag} />
      {heading ? (
        <ScreenHeading focus={focus ?? moved} id={titleId} muted={muted}>
          {title}
        </ScreenHeading>
      ) : (
        <Heading as='h2' id={titleId} textStyle='ballot-open-title' mt='1.5' color={muted ? 'fg.muted' : undefined}>
          {title}
        </Heading>
      )}
      {description ? (
        <VoterDescription mt='2.5'>
          <Markdown>{description}</Markdown>
        </VoterDescription>
      ) : null}
      {!result && (
        <Box css={styles.container}>
          <Box role='group' aria-labelledby={titleId} aria-disabled css={styles.stack}>
            {visibleChoices(question.choices).map((choice) => (
              <QuestionChoice
                key={choice.value}
                choice={choice}
                value={String(choice.value)}
                controlType={multiple ? 'checkbox' : 'radio'}
                selectionMode={multiple ? 'multiple' : 'single'}
                presentation={presentation}
                compact={!grid}
                // The recipe places the radio, image and text by these hooks, as on the live ballot. The card
                // keeps out `data-choice-card`: it marks an option the voter can choose.
                dataAttrs={{
                  'data-choice-control': '',
                  'data-choice-media': '',
                  'data-choice-body': '',
                  'data-layout': grid ? 'grid' : 'list',
                }}
                selected={chosen.includes(String(choice.value))}
                disabled
                onSelect={() => undefined}
              />
            ))}
          </Box>
        </Box>
      )}
      {/* A ticked answer says itself; a ranking, a blank vote or one with no options on screen keeps the line. */}
      <WillVoteHint answer={ticked && !result ? '' : answer} sent />
      {state.votedElsewhere.includes(question.id) && <ScreenHelp>{t('voter.room.voted_elsewhere')}</ScreenHelp>}
      <QuestionVote index={index} />
      {result && <QuestionResultCard index={index} />}
    </>
  )
}

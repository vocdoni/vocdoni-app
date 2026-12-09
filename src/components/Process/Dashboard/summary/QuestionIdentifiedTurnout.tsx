import { Separator, Span, Stack, type StackProps } from '@chakra-ui/react'
import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { Trans, useTranslation } from 'react-i18next'
import { TurnoutBar } from '~components/ui/TurnoutBar'
import { quantity } from '~utils/numbers'
import { percentOf } from '~utils/vote-state'

/**
 * The identified members a question's votes are measured against, or undefined when its row keeps the turnout over
 * the census: the count is not served, nobody identified, or the question has its own electorate (how many of the
 * identified may vote it is not known: vocdoni/saas-backend#962).
 */
export const questionIdentified = (question: VotingProcessQuestion, identified: number | undefined) =>
  identified && !question.eligibleMemberIds?.length ? identified : undefined

type QuestionIdentifiedTurnoutProps = Omit<StackProps, 'children'> & {
  /** Votes on this question. */
  votes: number
  /** From `questionIdentified`. */
  identified: number
  /** The question's number, for the bar's name. */
  number: number
  /** The question is over: past tense and the bar in ink. */
  closed: boolean
}

/**
 * Under a question's results: "231 of the 252 identified members voted, 92%" and the abstention among them, over
 * the bar. A member can vote one question and leave another, so each question has its own.
 */
export const QuestionIdentifiedTurnout = ({
  votes,
  identified,
  number,
  closed,
  ...props
}: QuestionIdentifiedTurnoutProps) => {
  const { t } = useTranslation()
  // Whoever voted identified first: a count that lags behind the votes is raised to them.
  const entered = Math.max(identified, votes)
  const abstained = entered - votes
  const values = { voted: quantity(votes), identified: quantity(entered), percent: percentOf(votes, entered) }
  const components = { b: <Span />, q: <Span color='fg.subtle' fontWeight='normal' /> }

  return (
    <Stack gap='3' {...props}>
      <Separator />
      <TurnoutBar
        caption={
          closed ? (
            <Trans
              i18nKey='votes.summary.identified_turnout.closed'
              defaults='<b>{{voted}} of the {{identified}} identified members voted</b><q>, {{percent}}%</q>'
              values={values}
              components={components}
            />
          ) : (
            <Trans
              i18nKey='votes.summary.identified_turnout.live'
              defaults='<b>{{voted}} of the {{identified}} identified members have voted</b><q>, {{percent}}%</q>'
              values={values}
              components={components}
            />
          )
        }
        aside={t('votes.summary.identified_turnout.abstention', {
          defaultValue: 'Abstention: {{abstained}}, {{percent}}%',
          abstained: quantity(abstained),
          percent: percentOf(abstained, entered),
        })}
        value={votes}
        max={entered}
        layout='compact'
        closed={closed}
        label={t('votes.summary.identified_turnout.label', {
          defaultValue:
            '{{voted}} of the {{identified}} identified members voted on question {{number}}, {{percent}}%.',
          ...values,
          number,
        })}
      />
    </Stack>
  )
}

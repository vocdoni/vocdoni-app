import { Box, Card, chakra, Image, Tag, useSlotRecipe } from '@chakra-ui/react'
import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Markdown } from '~components/ui/Markdown'
import { useVoteText } from '~i18n/use-vote-text'
import { LockIcon } from '~theme/icons'
import { visibleChoices } from '~utils/question-tally'
import { questionRule } from './question-rule'

type BallotQuestionProps = {
  question: VotingProcessQuestion
  index: number
  /** Title and options alone, no mark, note or tag: the fallback when the rule cannot be drawn. */
  plain?: boolean
  /** Closed while the rest of the ballot is being edited: says why it has no fields. */
  locked?: boolean
}

const imageOf = (choice: VotingProcessQuestion['choices'][number]) => {
  const image = choice.meta?.image as string | { default?: string; thumbnail?: string } | undefined
  return typeof image === 'string' ? image : (image?.thumbnail ?? image?.default)
}

/**
 * One question as voters will read it: number, title, its text, how it is answered (a sentence and a tag) and each option
 * with the empty mark the voter will fill, its image and its description.
 */
export const BallotQuestion = ({ question, index, plain = false, locked = false }: BallotQuestionProps) => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  const rule = useMemo(() => (plain ? null : questionRule(t, question)), [plain, t, question])
  const styles = useSlotRecipe({ key: 'ballotPaper' })({ kind: rule?.mark })
  const number = index + 1
  // What voters read under the title, as they read it: markdown.
  const description = question.description ? text(question.description) : ''

  return (
    <Card.Root as='li' variant='frame' overflow='hidden'>
      <Box css={styles.head}>
        <chakra.span css={styles.number}>{number}</chakra.span>
        <chakra.h3 css={styles.title}>{text(question.title)}</chakra.h3>
        {description && (
          <Box css={styles.description}>
            <Markdown components={{ p: ({ children }) => <chakra.p>{children}</chakra.p> }}>{description}</Markdown>
          </Box>
        )}
        {rule && <chakra.p css={styles.note}>{rule.note}</chakra.p>}
        {locked && (
          <chakra.p css={styles.lock}>
            <LockIcon aria-hidden />
            {t('votes.edit_content.locked_question', { defaultValue: 'Question closed. It can no longer be changed.' })}
          </chakra.p>
        )}
        {rule && (
          <Tag.Root variant='kind' size='md' css={styles.tag}>
            <Tag.Label>{rule.tag}</Tag.Label>
          </Tag.Root>
        )}
      </Box>
      <chakra.ul
        aria-label={t('votes.ballot.options_label', { defaultValue: 'Options of question {{number}}', number })}
      >
        {visibleChoices(question.choices).map((choice, position) => {
          const image = imageOf(choice)
          const note = choice.meta?.description
          return (
            <chakra.li
              key={`${choice.value}-${position}`}
              css={styles.option}
              data-tall={!!(image || note) || undefined}
            >
              {rule && (
                <chakra.span aria-hidden css={styles.mark}>
                  {rule.mark === 'points' ? 0 : null}
                </chakra.span>
              )}
              {image && <Image src={image} alt='' css={styles.image} />}
              <Box minW='0'>
                {text(choice.title)}
                {note && <chakra.p css={styles.optionNote}>{note}</chakra.p>}
              </Box>
            </chakra.li>
          )
        })}
      </chakra.ul>
    </Card.Root>
  )
}

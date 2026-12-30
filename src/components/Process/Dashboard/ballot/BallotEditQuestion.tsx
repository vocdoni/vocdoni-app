import { Box, Card, chakra, Flex, Link, Text, useSlotRecipe } from '@chakra-ui/react'
import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { useMemo, useState } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ImageSwap } from '~components/Layout/Uploader'
import { useVoteText } from '~i18n/use-vote-text'
import { visibleChoices } from '~utils/question-tally'
import { useFieldLabel } from './ballot-edit-labels'
import { BallotTextField, UndoLink } from './BallotTextField'
import { DEFAULT_LANG, type ContentForm } from './content-form'
import { questionRule } from './question-rule'

type EditOptionProps = {
  question: number
  choice: number
  lang: string
  initial: ContentForm['questions'][number]['choices'][number]
  mark?: { styles: object; text: string | null }
}

const EditOption = ({ question, choice, lang, initial, mark }: EditOptionProps) => {
  const { t } = useTranslation()
  const label = useFieldLabel()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const { control } = useFormContext<ContentForm>()
  const at = `questions.${question}.choices.${choice}` as const
  const where = { question: question + 1, choice: choice + 1 }
  const image = useWatch({ control, name: `${at}.image` })
  const newImage = image !== initial.image
  const [imageError, setImageError] = useState<string>()
  const description = useWatch({ control, name: `${at}.description` })
  const [adding, setAdding] = useState(false)
  const addDescription = t('votes.edit_content.add_description', { defaultValue: 'Add a description' })
  return (
    <chakra.li css={styles.option}>
      {mark && (
        <Box css={styles.lead} data-with-image={initial.image ? true : undefined} aria-hidden>
          <chakra.span css={mark.styles}>{mark.text}</chakra.span>
        </Box>
      )}
      {/* An image can be replaced, not added or removed. */}
      {initial.image && (
        <ImageSwap
          name={`${at}.image`}
          label={`${t('votes.edit_content.change_image', { defaultValue: 'Change the image' })}: ${label({
            field: 'choiceTitle',
            ...where,
          })}`}
          changed={newImage}
          onError={setImageError}
        />
      )}
      <Box css={styles.fields}>
        <BallotTextField
          key={lang}
          path={`${at}.title.${lang}`}
          label={label({ field: 'choiceTitle', ...where })}
          initial={initial.title[lang] ?? ''}
          look='option'
          required={lang === DEFAULT_LANG}
        />
        {initial.description || description || adding ? (
          <BallotTextField
            path={`${at}.description`}
            label={label({ field: 'choiceDescription', ...where })}
            caption={t('votes.edit_content.label.description', { defaultValue: 'Description' })}
            initial={initial.description}
            look='quiet'
            autoFocus={adding}
            multiline
          />
        ) : (
          <Link asChild variant='row-action' fontSize='sm' alignSelf='start'>
            <button
              type='button'
              aria-label={`${addDescription}: ${label({ field: 'choiceTitle', ...where })}`}
              onClick={() => setAdding(true)}
            >
              {addDescription}
            </button>
          </Link>
        )}
        {imageError && (
          <Text role='alert' textStyle='body-sm' color='fg.error'>
            {imageError}
          </Text>
        )}
        {newImage && (
          <Flex align='center' gap='3' pos='relative'>
            <Text textStyle='body-sm' color='fg.subtle'>
              {t('votes.edit_content.image_after', { defaultValue: 'New image' })}
            </Text>
            <UndoLink
              path={`${at}.image`}
              initial={initial.image}
              label={label({ field: 'choiceImage', ...where })}
              inline
            />
          </Flex>
        )}
      </Box>
    </chakra.li>
  )
}

type BallotEditQuestionProps = {
  index: number
  lang: string
  initial: ContentForm['questions'][number]
  question: VotingProcessQuestion
}

/**
 * One question of the ballot with its texts as fields, each where its text sits: the title and its description, and
 * the options after their mark. The blank vote's label is the voting's own, so it stays as text.
 */
export const BallotEditQuestion = ({ index, lang, initial, question }: BallotEditQuestionProps) => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  const label = useFieldLabel()
  const rule = useMemo(() => questionRule(t, question), [t, question])
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const paper = useSlotRecipe({ key: 'ballotPaper' })({ kind: rule?.mark })
  const number = index + 1
  const at = `questions.${index}` as const
  const mark = rule ? { styles: paper.mark, text: rule.mark === 'points' ? '0' : null } : undefined
  const blank = visibleChoices(question.choices).find((choice) => choice.blank)
  return (
    <Card.Root as='li' variant='frame' overflow='hidden'>
      <Box css={styles.head}>
        <chakra.span css={{ ...paper.number, ...styles.number }}>{number}</chakra.span>
        <Box css={styles.fields}>
          <BallotTextField
            key={`title.${lang}`}
            path={`${at}.title.${lang}`}
            label={label({ field: 'questionTitle', question: number })}
            initial={initial.title[lang] ?? ''}
            look='title'
            required={lang === DEFAULT_LANG}
          />
          <BallotTextField
            key={`description.${lang}`}
            path={`${at}.description.${lang}`}
            label={label({ field: 'questionDescription', question: number })}
            caption={t('votes.edit_content.label.optional_description', { defaultValue: 'Description (optional)' })}
            initial={initial.description[lang] ?? ''}
            look='quiet'
            multiline
          />
        </Box>
      </Box>
      <chakra.ul
        aria-label={t('votes.ballot.options_label', { defaultValue: 'Options of question {{number}}', number })}
      >
        {initial.choices.map((choice, position) =>
          question.choices[position]?.blank ? null : (
            <EditOption key={position} question={index} choice={position} lang={lang} initial={choice} mark={mark} />
          )
        )}
        {blank && (
          <chakra.li css={paper.option}>
            {rule && <chakra.span aria-hidden css={paper.mark} />}
            <span>{text(blank.title)}</span>
          </chakra.li>
        )}
      </chakra.ul>
    </Card.Root>
  )
}

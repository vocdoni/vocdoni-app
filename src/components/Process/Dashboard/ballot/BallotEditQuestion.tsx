import { Box, chakra, useSlotRecipe } from '@chakra-ui/react'
import type { VotingProcessQuestion } from '@vocdoni/api-types'
import { useMemo, useState, type ReactNode } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ImageSwap } from '~components/Layout/Uploader'
import { QuestionOpen, QuestionOption, QuestionOptions } from '~components/Process/QuestionSheet'
import { useVoteText } from '~i18n/use-vote-text'
import { AddIcon } from '~theme/icons'
import { visibleChoices } from '~utils/question-tally'
import { useFieldLabel } from './ballot-edit-labels'
import { BallotTextField, UndoLink } from './BallotTextField'
import { DEFAULT_LANG, sameChoice, type ContentForm } from './content-form'
import { questionRule } from './question-rule'

type EditOptionProps = {
  question: number
  choice: number
  lang: string
  layout: 'list' | 'grid'
  initial: ContentForm['questions'][number]['choices'][number]
  mark?: ReactNode
}

const EditOption = ({ question, choice, lang, layout, initial, mark }: EditOptionProps) => {
  const { t } = useTranslation()
  const label = useFieldLabel()
  const styles = useSlotRecipe({ key: 'questionSheet' })()
  const { control } = useFormContext<ContentForm>()
  const at = `questions.${question}.choices.${choice}` as const
  const where = { question: question + 1, choice: choice + 1 }
  const current = useWatch({ control, name: at })
  const newImage = current.image !== initial.image
  return (
    <QuestionOption
      layout={layout}
      mark={mark}
      changed={!sameChoice(initial, current)}
      picture={
        // An image can be replaced, not added or removed.
        initial.image ? (
          <ImageSwap
            name={`${at}.image`}
            label={`${t('votes.edit_content.change_image', { defaultValue: 'Change the image' })}: ${label({
              field: 'choiceTitle',
              ...where,
            })}`}
            changed={newImage}
          >
            {newImage && (
              <Box css={styles.note}>
                {t('votes.edit_content.image_after', { defaultValue: 'New image' })}
                <UndoLink
                  path={`${at}.image`}
                  initial={initial.image}
                  label={label({ field: 'choiceImage', ...where })}
                  at='flow'
                />
              </Box>
            )}
          </ImageSwap>
        ) : undefined
      }
    >
      <BallotTextField
        key={lang}
        path={`${at}.title.${lang}`}
        label={label({ field: 'choiceTitle', ...where })}
        initial={initial.title[lang] ?? ''}
        look='option'
        stacked={layout === 'grid'}
        required={lang === DEFAULT_LANG}
      />
      <BallotTextField
        path={`${at}.description`}
        label={label({ field: 'choiceDescription', ...where })}
        placeholder={t('votes.edit_content.optional_description', { defaultValue: 'Description (optional)' })}
        initial={initial.description}
        look='description'
        stacked={layout === 'grid'}
        multiline
      />
    </QuestionOption>
  )
}

type BallotEditQuestionProps = {
  index: number
  total: number
  lang: string
  initial: ContentForm['questions'][number]
  question: VotingProcessQuestion
  /** Whether it was opened by hand, so the focus follows. */
  focus?: boolean
}

/**
 * The open question of the ballot, its texts typed where voters read them. The blank vote's label is the voting's own,
 * so it stays as text.
 */
export const BallotEditQuestion = ({ index, total, lang, initial, question, focus }: BallotEditQuestionProps) => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  const label = useFieldLabel()
  const { control } = useFormContext<ContentForm>()
  const rule = useMemo(() => questionRule(t, question), [t, question])
  const styles = useSlotRecipe({ key: 'questionSheet' })()
  const paper = useSlotRecipe({ key: 'ballotPaper' })({ kind: rule?.mark })
  const number = index + 1
  const at = `questions.${index}` as const
  const context = useWatch({ control, name: `${at}.description.${lang}` })
  const [adding, setAdding] = useState(false)
  const layout = initial.choices.some((choice) => choice.image) ? 'grid' : 'list'
  const mark = rule && <chakra.span css={paper.mark}>{rule.mark === 'points' ? 0 : null}</chakra.span>
  const blank = visibleChoices(question.choices).find((choice) => choice.blank)
  return (
    <QuestionOpen number={number} total={total} focus={focus}>
      <BallotTextField
        key={`title.${lang}`}
        path={`${at}.title.${lang}`}
        label={label({ field: 'questionTitle', question: number })}
        initial={initial.title[lang] ?? ''}
        look='question'
        required={lang === DEFAULT_LANG}
      />
      {initial.description[lang] || context || adding ? (
        <BallotTextField
          key={`description.${lang}`}
          path={`${at}.description.${lang}`}
          label={label({ field: 'questionDescription', question: number })}
          initial={initial.description[lang] ?? ''}
          look='context'
          autoFocus={adding}
          multiline
        />
      ) : (
        <chakra.button type='button' css={styles.add} onClick={() => setAdding(true)}>
          <AddIcon aria-hidden />
          {t('votes.edit_content.add_context', { defaultValue: 'Add context for voters' })}
        </chakra.button>
      )}
      <QuestionOptions
        layout={layout}
        label={t('votes.ballot.options_label', { defaultValue: 'Options of question {{number}}', number })}
      >
        {initial.choices.map((choice, position) =>
          question.choices[position]?.blank ? null : (
            <EditOption
              key={position}
              question={index}
              choice={position}
              lang={lang}
              layout={layout}
              initial={choice}
              mark={mark}
            />
          )
        )}
        {blank && (
          <QuestionOption layout={layout} mark={mark && <chakra.span css={paper.mark} />} locked>
            {text(blank.title)}
          </QuestionOption>
        )}
      </QuestionOptions>
    </QuestionOpen>
  )
}

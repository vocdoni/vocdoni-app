import { Box, chakra, useSlotRecipe } from '@chakra-ui/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LockIcon } from '~theme/icons'

type QuestionFoldProps = {
  number: number
  title: string
  /** At the end of the line: how it is answered, or what is up with it. */
  note?: ReactNode
  tone?: 'changed' | 'error'
  /** Without it the question cannot be opened. */
  onOpen?: () => void
}

/** A question of the sheet folded in one line. */
export const QuestionFold = ({ number, title, note, tone, onOpen }: QuestionFoldProps) => {
  const styles = useSlotRecipe({ key: 'questionSheet' })()
  const line = (
    <>
      <chakra.span css={styles.number}>{number}</chakra.span>
      <chakra.span css={styles.foldTitle}>{title}</chakra.span>
      {note && (
        <chakra.span css={styles.foldNote} data-tone={tone}>
          {note}
        </chakra.span>
      )}
    </>
  )
  return (
    <li>
      <h3>
        {onOpen ? (
          <chakra.button type='button' css={styles.fold} aria-expanded={false} onClick={onOpen}>
            {line}
          </chakra.button>
        ) : (
          <chakra.span css={styles.fold}>{line}</chakra.span>
        )}
      </h3>
    </li>
  )
}

type QuestionOpenProps = {
  number: number
  total: number
  /** Takes the focus on opening: the line that was pressed is gone. */
  focus?: boolean
  children: ReactNode
}

/** The open question of the sheet: its place among the others, then its texts and options. */
export const QuestionOpen = ({ number, total, focus, children }: QuestionOpenProps) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'questionSheet' })()
  const place = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focus) place.current?.focus()
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <chakra.li css={styles.sheet}>
      <chakra.h3 ref={place} tabIndex={-1} css={styles.place}>
        {t('votes.question_sheet.place', { defaultValue: 'Question {{number}} of {{total}}', number, total })}
      </chakra.h3>
      {children}
    </chakra.li>
  )
}

type OptionLayout = 'list' | 'grid'

type QuestionOptionsProps = { layout: OptionLayout; label: string; children: ReactNode }

/** The options of the open question: rows of one box or, when any has an image, the cards voters see. */
export const QuestionOptions = ({ layout, label, children }: QuestionOptionsProps) => (
  <chakra.ul aria-label={label} css={useSlotRecipe({ key: 'questionSheet' })({ layout }).options}>
    {children}
  </chakra.ul>
)

type QuestionOptionProps = {
  layout: OptionLayout
  /** The empty mark the voter will fill. */
  mark?: ReactNode
  /** Its image, in a card. */
  picture?: ReactNode
  changed?: boolean
  /** Its text is not the organiser's to write. */
  locked?: boolean
  children: ReactNode
}

export const QuestionOption = ({ layout, mark, picture, changed, locked, children }: QuestionOptionProps) => {
  const styles = useSlotRecipe({ key: 'questionSheet' })({ layout })
  return (
    <chakra.li css={styles.option} data-changed={changed || undefined} data-locked={locked || undefined}>
      {layout === 'grid' && (picture ?? <Box css={styles.media} data-empty />)}
      <Box css={styles.foot}>
        {mark && (
          <Box css={styles.lead} aria-hidden>
            {mark}
          </Box>
        )}
        <Box css={styles.body}>{children}</Box>
        {locked && (
          <Box css={styles.lock} aria-hidden>
            <LockIcon />
          </Box>
        )}
      </Box>
    </chakra.li>
  )
}

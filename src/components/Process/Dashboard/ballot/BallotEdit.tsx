import { Box, Button, Card, chakra, Flex, Grid, Image, Stack, Text, useSlotRecipe } from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FormProvider, useForm, useWatch, type Path } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { QuestionFold } from '~components/Process/QuestionSheet'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { DashboardLayoutContext } from '~elements/DashboardLayoutContext'
import { questionContentEditable, type ProcessMetadata } from '~queries/process-metadata'
import { InfoIcon, LockIcon } from '~theme/icons'
import { quantity } from '~utils/numbers'
import { useLeaveGuard } from '~utils/use-leave-guard'
import { SummaryCardHeader } from '../summary/SummaryCardHeader'
import { SUMMARY_COLUMNS } from '../summary/SummaryHero'
import { useChangeLabel, useFieldLabel, useLanguageName } from './ballot-edit-labels'
import { BallotEditQuestion } from './BallotEditQuestion'
import { BallotNotice } from './BallotNotice'
import { BallotTextField } from './BallotTextField'
import {
  contentChanges,
  contentLanguages,
  DEFAULT_LANG,
  isMissingTitle,
  toContentForm,
  toProcessMetadata,
  type ContentChange,
  type ContentForm,
} from './content-form'
import { questionRule } from './question-rule'

type LanguageSwitchProps = { langs: string[]; lang: string; onChange: (lang: string) => void }

/** Which language the text fields edit; only shown on a vote that carries more than one. */
const LanguageSwitch = ({ langs, lang, onChange }: LanguageSwitchProps) => {
  const { t } = useTranslation()
  const name = useLanguageName()
  const id = useId()
  return (
    <Flex gap='2' wrap='wrap' align='center' role='group' aria-labelledby={id}>
      <Text id={id} textStyle='body-sm' color='fg.muted'>
        {t('votes.edit_content.lang_switch', { defaultValue: 'Language of the texts' })}
      </Text>
      {langs.map((code) => (
        <Button
          key={code}
          size='xs'
          variant={code === lang ? 'solid' : 'outline'}
          aria-pressed={code === lang}
          onClick={() => onChange(code)}
        >
          {name(code)}
        </Button>
      ))}
    </Flex>
  )
}

/** "Changes": every field changed so far, by its name, so the organiser sees what the save will touch. */
const ChangesCard = ({ changes, multilingual }: { changes: ContentChange[]; multilingual: boolean }) => {
  const { t } = useTranslation()
  const label = useChangeLabel(multilingual)
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const id = useId()
  return (
    <Card.Root variant='frame' as='section' aria-labelledby={id} overflow='hidden'>
      <SummaryCardHeader
        id={id}
        title={t('votes.edit_content.changes.title', { defaultValue: 'Changes' })}
        count={changes.length || undefined}
      />
      {changes.length ? (
        <chakra.ul css={styles.rows}>
          {changes.map((change) => (
            <chakra.li key={change.path} css={styles.row}>
              {label(change)}
            </chakra.li>
          ))}
        </chakra.ul>
      ) : (
        <chakra.p css={styles.empty}>
          {t('votes.edit_content.changes.empty', { defaultValue: "You haven't changed anything yet." })}
        </chakra.p>
      )}
    </Card.Root>
  )
}

const Shown = ({ value, image }: { value: string; image: boolean }) => {
  const { t } = useTranslation()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  if (!value)
    return (
      <Text as='span' color='fg.subtle'>
        {t('votes.edit_content.empty_value', { defaultValue: '(empty)' })}
      </Text>
    )
  return image ? (
    <Image src={value} alt='' css={styles.thumb} />
  ) : (
    <Text as='span' whiteSpace='pre-wrap' wordBreak='break-word'>
      {value}
    </Text>
  )
}

type ReviewProps = {
  open: boolean
  changes: ContentChange[]
  votes: number
  multilingual: boolean
  onKeepEditing: () => void
  onSave: () => void
}

/** "Review the changes": each change before and after, and a warning once anyone has voted. */
const ReviewDialog = ({ open, changes, votes, multilingual, onKeepEditing, onSave }: ReviewProps) => {
  const { t } = useTranslation()
  const label = useChangeLabel(multilingual)
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={({ open }) => !open && onKeepEditing()}
      layout='review'
      tone='primary'
      title={t('votes.edit_content.review_title', { defaultValue: 'Review the changes' })}
      description={t('votes.edit_content.voters_notice', {
        defaultValue: 'Voters will see that the texts have changed.',
      })}
      warning={
        votes > 0
          ? t('votes.edit_content.votes_warning', {
              defaultValue_one:
                '{{votes}} member has already voted. Correct mistakes, but do not change the meaning of a question or an option.',
              defaultValue_other:
                '{{votes}} members have already voted. Correct mistakes, but do not change the meaning of a question or an option.',
              count: votes,
              votes: quantity(votes),
            })
          : undefined
      }
      cancelText={t('votes.edit_content.keep_editing', { defaultValue: 'Keep editing' })}
      onCancel={onKeepEditing}
      confirmText={t('votes.edit_content.save', { defaultValue: 'Save the changes' })}
      onConfirm={onSave}
      list={
        // Focusable: a long list must scroll from the keyboard too.
        <chakra.ul css={styles.diffs} tabIndex={0}>
          {changes.map((change) => {
            const image = change.field === 'choiceImage'
            return (
              <chakra.li key={change.path} css={styles.diff}>
                <chakra.p css={styles.where}>{label(change)}</chakra.p>
                <Box css={styles.pair}>
                  <chakra.span css={styles.when}>
                    {t('votes.edit_content.before', { defaultValue: 'Before' })}
                  </chakra.span>
                  <Box color='fg.subtle'>
                    <Shown value={change.before} image={image} />
                  </Box>
                  <chakra.span css={styles.when}>{t('votes.edit_content.after', { defaultValue: 'Now' })}</chakra.span>
                  <Box>
                    <Shown value={change.after} image={image} />
                  </Box>
                </Box>
              </chakra.li>
            )
          })}
        </chakra.ul>
      }
    />
  )
}

type DiscardProps = { open: boolean; count: number; onKeepEditing: () => void; onDiscard: () => void }

/** Asked before unsaved changes are lost, by the bar's button or by leaving the page. */
const DiscardDialog = ({ open, count, onKeepEditing, onDiscard }: DiscardProps) => {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={({ open }) => !open && onKeepEditing()}
      title={t('votes.edit_content.discard_dialog.title', {
        defaultValue_one: 'Discard the change?',
        defaultValue_other: 'Discard the {{count, number}} changes?',
        count,
      })}
      cancelText={t('votes.edit_content.keep_editing', { defaultValue: 'Keep editing' })}
      onCancel={onKeepEditing}
      confirmText={t('votes.edit_content.discard_dialog.confirm', {
        defaultValue_one: 'Discard it',
        defaultValue_other: 'Discard them',
        count,
      })}
      onConfirm={onDiscard}
    />
  )
}

type EditBarProps = { count: number; incomplete: boolean; onLeave: () => void; onReview: () => void }

/** The page's bottom bar: how many texts changed, and what to do with them. */
const EditBar = ({ count, incomplete, onLeave, onReview }: EditBarProps) => {
  const { t } = useTranslation()
  const reduced = useContext(DashboardLayoutContext)?.reduced
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  return (
    <Box css={styles.bar} data-bottom-bar data-reduced={reduced || undefined}>
      <Box css={styles.barRow}>
        <chakra.span css={styles.count} role='status'>
          {count > 0 &&
            t('votes.edit_content.bar.count', {
              defaultValue_one: '{{count, number}} text changed',
              defaultValue_other: '{{count, number}} texts changed',
              count,
            })}
        </chakra.span>
        <Box css={styles.actions}>
          <Button variant='outline' onClick={onLeave}>
            {count
              ? t('votes.edit_content.discard', { defaultValue: 'Discard the changes' })
              : t('votes.edit_content.close', { defaultValue: 'Close editing' })}
          </Button>
          {/* With a title left empty it still answers: it goes to that field. */}
          <Button
            variant={incomplete ? 'off' : 'solid'}
            aria-disabled={incomplete || undefined}
            disabled={!count}
            onClick={onReview}
          >
            {t('votes.edit_content.review', { defaultValue: 'Review and save' })}
          </Button>
        </Box>
      </Box>
    </Box>
  )
}

type BallotEditProps = {
  election: VotingProcessResponse
  stored: ProcessMetadata
  /** Texts of a save that failed: the form opens with them as unsaved changes. */
  draft?: ProcessMetadata
  votes: number
  /** The page's title line, the same as on the ballot. */
  header: ReactNode
  onClose: () => void
  onSave: (metadata: ProcessMetadata, changes: number) => void
  /** How many unsaved changes there are, for whoever closes the form from outside. */
  onChangeCount?: (count: number) => void
}

type FoldedQuestionProps = {
  index: number
  title: string
  question: VotingProcessResponse['questions'][number]
  changes: ContentChange[]
  /** Closed: it keeps its texts, so it does not open. */
  locked: boolean
  onOpen: () => void
}

/** A question whose texts are not in sight: how it is answered or, first, what the organiser has to know of it. */
const FoldedQuestion = ({ index, title, question, changes, locked, onOpen }: FoldedQuestionProps) => {
  const { t } = useTranslation()
  if (locked)
    return (
      <QuestionFold
        number={index + 1}
        title={title}
        note={
          <>
            <LockIcon aria-hidden />
            {t('votes.edit_content.locked_question', { defaultValue: 'Question closed. It can no longer be changed.' })}
          </>
        }
      />
    )
  const incomplete = changes.some(isMissingTitle)
  const rule = questionRule(t, question)
  const note = incomplete
    ? t('votes.edit_content.required', { defaultValue: 'A text is needed.' })
    : changes.length
      ? t('votes.edit_content.question_changes', {
          defaultValue_one: '{{count, number}} change',
          defaultValue_other: '{{count, number}} changes',
          count: changes.length,
        })
      : rule?.mark === 'one'
        ? t('votes.question_sheet.pick_one', { defaultValue: 'Pick one' })
        : rule?.tag
  return (
    <QuestionFold
      number={index + 1}
      title={title}
      note={note}
      tone={incomplete ? 'error' : changes.length ? 'changed' : undefined}
      onOpen={onOpen}
    />
  )
}

/**
 * Papereta in edit mode (boards V4VoteEdit and M4VoteEdit, with the questions of V4CreatePlay): the vote's texts, then
 * its questions, one open at a time; the changes beside them, and a bar to discard them or review and save. Questions
 * and options are fixed.
 */
export const BallotEdit = ({
  election,
  stored,
  draft,
  votes,
  header,
  onClose,
  onSave,
  onChangeCount,
}: BallotEditProps) => {
  const { t, i18n } = useTranslation()
  const label = useFieldLabel()
  const styles = useSlotRecipe({ key: 'ballotEdit' })()
  const langs = useMemo(() => contentLanguages(stored), [stored])
  const multilingual = langs.length > 1
  const [lang, setLang] = useState(DEFAULT_LANG)
  const initial = useMemo(() => toContentForm(stored, langs), [stored, langs])
  const methods = useForm<ContentForm>({ defaultValues: initial, mode: 'onChange' })
  const { setValue, trigger, getValues, reset } = methods
  // A newer read of the texts comes in under what the organiser is changing. By hand, as the form's `keepDirtyValues`
  // misses the fields of a question that has not been opened.
  const read = useRef(initial)
  useLayoutEffect(() => {
    if (read.current === initial) return
    const mine = contentChanges(read.current, getValues())
    read.current = initial
    reset(initial)
    mine.forEach(({ path, after }) => setValue(path as Path<ContentForm>, after, { shouldDirty: true }))
  }, [initial, getValues, reset, setValue])
  const current = useWatch({ control: methods.control }) as ContentForm
  const changes = useMemo(() => contentChanges(initial, { ...initial, ...current }), [initial, current])
  const count = changes.length
  const missing = changes.find(isMissingTitle)

  const [reviewing, setReviewing] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toFix, setToFix] = useState<Path<ContentForm>>()
  const [closedNow, setClosedNow] = useState<number[]>([])
  const locked = election.questions.map((question) => !questionContentEditable(question))
  const lockedKey = locked.join()
  const [chosen, setChosen] = useState<{ question: number; byHand: boolean }>({ question: 0, byHand: false })
  // A question that closes folds, and the next one that can be edited takes its place.
  const open = locked[chosen.question] ? locked.indexOf(false) : chosen.question

  useEffect(() => {
    if (!draft) return
    contentChanges(initial, toContentForm(draft, langs)).forEach(({ path, question, after }) => {
      if (!question || !locked[question - 1])
        setValue(path as Path<ContentForm>, after, { shouldDirty: true, shouldValidate: true })
    })
    // Once: after that the form is the organiser's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A question that closes meanwhile keeps its texts, so its changes are dropped and said so.
  useEffect(() => {
    const dropped = changes.filter(({ question }) => question && locked[question - 1])
    if (!dropped.length) return
    dropped.forEach(({ path, before }) => setValue(path as Path<ContentForm>, before, { shouldDirty: true }))
    setClosedNow([...new Set(dropped.map(({ question }) => question!))])
    setReviewing(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedKey])

  // After the render that shows its language and its question, so the field is there to take the focus.
  useEffect(() => {
    if (!toFix) return
    void trigger(toFix, { shouldFocus: true })
    setToFix(undefined)
  }, [toFix, trigger])

  useEffect(() => {
    onChangeCount?.(count)
  }, [count, onChangeCount])

  const unsaved = count > 0 && !saving
  useLeaveGuard(unsaved)
  const blocker = useBlocker(unsaved)
  const blocked = blocker.state === 'blocked'

  const review = () => {
    if (!missing) return setReviewing(true)
    setLang(DEFAULT_LANG)
    if (missing.question) setChosen({ question: missing.question - 1, byHand: false })
    setToFix(missing.path as Path<ContentForm>)
  }
  const save = () => {
    setSaving(true)
    setReviewing(false)
    onSave(toProcessMetadata(stored, getValues()), count)
  }
  const keepEditing = () => {
    setDiscarding(false)
    if (blocker.state === 'blocked') blocker.reset()
  }
  const discard = () => {
    setDiscarding(false)
    if (blocker.state === 'blocked') blocker.proceed()
    else onClose()
  }

  return (
    <FormProvider {...methods}>
      <chakra.form onSubmit={(event) => event.preventDefault()} noValidate css={styles.page}>
        <Grid
          templateColumns={{ base: 'minmax(0, 1fr)', xl: SUMMARY_COLUMNS }}
          columnGap='6'
          rowGap='4'
          alignItems='start'
        >
          <Stack gap='4' minW='0'>
            {closedNow.length > 0 && (
              <BallotNotice icon={<InfoIcon />}>
                {t('votes.edit_content.dropped.question', {
                  defaultValue_one: 'Question {{numbers}} has closed. The changes you had made to it were discarded.',
                  defaultValue_other:
                    'Questions {{numbers}} have closed. The changes you had made to them were discarded.',
                  count: closedNow.length,
                  numbers: new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(closedNow.map(String)),
                })}
              </BallotNotice>
            )}
            {header}
            <Text textStyle='control-touch' color='fg.muted'>
              {t('votes.edit_content.note', {
                defaultValue: 'You can change the texts. Questions and options cannot be added or removed.',
              })}
            </Text>
            {multilingual && <LanguageSwitch langs={langs} lang={lang} onChange={setLang} />}
            <Card.Root variant='frame' overflow='hidden'>
              <Card.Body css={styles.texts}>
                <BallotTextField
                  key={`title.${lang}`}
                  path={`title.${lang}`}
                  label={label({ field: 'title' })}
                  initial={initial.title[lang] ?? ''}
                  look='heading'
                  required={lang === DEFAULT_LANG}
                />
                <BallotTextField
                  key={`description.${lang}`}
                  path={`description.${lang}`}
                  label={label({ field: 'description' })}
                  initial={initial.description[lang] ?? ''}
                  look='boxed'
                  placeholder={t('votes.edit_content.description_placeholder', {
                    defaultValue: 'Explain what is being voted on and what voters should know before voting',
                  })}
                  rows={2}
                  multiline
                />
                <BallotTextField
                  path='streamUri'
                  label={label({ field: 'streamUri' })}
                  initial={initial.streamUri}
                  look='boxed'
                  type='url'
                />
              </Card.Body>
              <chakra.ol aria-label={t('process.questions')}>
                {initial.questions.map((question, index) =>
                  index === open ? (
                    <BallotEditQuestion
                      key={index}
                      index={index}
                      total={initial.questions.length}
                      lang={lang}
                      initial={question}
                      question={election.questions[index]}
                      focus={chosen.byHand}
                    />
                  ) : (
                    <FoldedQuestion
                      key={index}
                      index={index}
                      title={
                        current.questions?.[index]?.title[lang] ||
                        current.questions?.[index]?.title[DEFAULT_LANG] ||
                        question.title[DEFAULT_LANG]
                      }
                      question={election.questions[index]}
                      changes={changes.filter((change) => change.question === index + 1)}
                      locked={locked[index]}
                      onOpen={() => setChosen({ question: index, byHand: true })}
                    />
                  )
                )}
              </chakra.ol>
            </Card.Root>
          </Stack>
          <Box css={styles.aside}>
            <ChangesCard changes={changes} multilingual={multilingual} />
          </Box>
        </Grid>
        <EditBar
          count={count}
          incomplete={!!missing}
          onLeave={() => (count ? setDiscarding(true) : onClose())}
          onReview={review}
        />
      </chakra.form>
      <ReviewDialog
        open={reviewing}
        changes={changes}
        votes={votes}
        multilingual={multilingual}
        onKeepEditing={() => setReviewing(false)}
        onSave={save}
      />
      <DiscardDialog open={discarding || blocked} count={count} onKeepEditing={keepEditing} onDiscard={discard} />
    </FormProvider>
  )
}

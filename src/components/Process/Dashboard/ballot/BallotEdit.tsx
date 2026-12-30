import { Box, Button, Card, chakra, Flex, Grid, Image, Stack, Text, useSlotRecipe } from '@chakra-ui/react'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import { useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { FormProvider, useForm, useWatch, type Path } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { DashboardLayoutContext } from '~elements/DashboardLayoutContext'
import { questionContentEditable, type ProcessMetadata } from '~queries/process-metadata'
import { InfoIcon } from '~theme/icons'
import { quantity } from '~utils/numbers'
import { useLeaveGuard } from '~utils/use-leave-guard'
import { SummaryCardHeader } from '../summary/SummaryCardHeader'
import { SUMMARY_COLUMNS } from '../summary/SummaryHero'
import { useChangeLabel, useFieldLabel, useLanguageName } from './ballot-edit-labels'
import { BallotEditQuestion } from './BallotEditQuestion'
import { BallotNotice } from './BallotNotice'
import { BallotQuestion } from './BallotQuestion'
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

/**
 * Papereta in edit mode (boards V4VoteEdit and M4VoteEdit): each text is a field where it was, the changes beside them,
 * and a bar to discard them or review and save. Questions and options are fixed; closed questions keep their texts.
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
  // `values` follows a newer read of the texts; `keepDirtyValues` leaves what the organiser is changing alone.
  const methods = useForm<ContentForm>({
    values: initial,
    resetOptions: { keepDirtyValues: true },
    mode: 'onChange',
  })
  const { setValue, trigger, getValues } = methods
  // Read so the form keeps track of it: `keepDirtyValues` goes by it.
  void methods.formState.dirtyFields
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

  // After the render that shows its language, so the field is there to take the focus.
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
            <Card.Root variant='frame'>
              <Card.Body css={styles.texts}>
                <BallotTextField
                  key={`title.${lang}`}
                  path={`title.${lang}`}
                  label={label({ field: 'title' })}
                  initial={initial.title[lang] ?? ''}
                  look='title'
                  labelled
                  required={lang === DEFAULT_LANG}
                />
                <BallotTextField
                  key={`description.${lang}`}
                  path={`description.${lang}`}
                  label={label({ field: 'description' })}
                  initial={initial.description[lang] ?? ''}
                  look='option'
                  labelled
                  multiline
                />
                <BallotTextField
                  path='streamUri'
                  label={label({ field: 'streamUri' })}
                  initial={initial.streamUri}
                  look='option'
                  labelled
                  type='url'
                />
              </Card.Body>
            </Card.Root>
            <Stack as='ol' gap='4' aria-label={t('process.questions')}>
              {initial.questions.map((question, index) =>
                locked[index] ? (
                  <BallotQuestion key={index} question={election.questions[index]} index={index} locked />
                ) : (
                  <BallotEditQuestion
                    key={index}
                    index={index}
                    lang={lang}
                    initial={question}
                    question={election.questions[index]}
                  />
                )
              )}
            </Stack>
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

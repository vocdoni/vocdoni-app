import { Box, Card, chakra, Flex, Grid, Icon, Link, Stack, Text, useSlotRecipe } from '@chakra-ui/react'
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '~components/Layout/ErrorBoundary'
import { FactList, type Fact } from '~components/ui/FactList'
import { InlineLoader } from '~components/ui/Loader'
import { Markdown } from '~components/ui/Markdown'
import { usePublicLanguage } from '~i18n/usePublicLanguage'
import { useProcessMetadata, useProcessMetadataEdit, type ProcessMetadata } from '~queries/process-metadata'
import { useVoteText } from '~i18n/use-vote-text'
import { getPublicProcessPath } from '~src/ssr/public-pages'
import { ChevronRightIcon, InfoIcon } from '~theme/icons'
import { quantity } from '~utils/numbers'
import { showsOpenSetTogether } from '~utils/voter-layout'
import { BallotEdit } from './ballot/BallotEdit'
import { BallotEditBanner } from './ballot/BallotEditBanner'
import { BallotEditHistory } from './ballot/BallotEditHistory'
import { BallotNotice } from './ballot/BallotNotice'
import { BallotQuestion } from './ballot/BallotQuestion'
import { BallotStatus, ballotTextsEditable } from './ballot/BallotStatus'
import { SummaryCardHeader } from './summary/SummaryCardHeader'
import { SUMMARY_COLUMNS } from './summary/SummaryHero'
import { useSummaryModel, type SummaryModel } from './summary/use-summary-model'

// The one value every question shares, or undefined when they differ (the vote has no single answer then).
const shared = <T,>(values: T[]): T | undefined =>
  values.length && values.every((value) => value === values[0]) ? values[0] : undefined

/** What voters read before the questions: the description, as markdown in plain paragraphs, and the live video. */
const BallotIntro = ({ description, streamUri }: { description?: string; streamUri?: string }) => {
  const { t } = useTranslation()
  const titleId = useId()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  // Only a web address becomes a link: `javascript:` and the like could run code for whoever clicks.
  const video = streamUri && /^https?:\/\//i.test(streamUri) ? streamUri : undefined
  return (
    <Card.Root variant='frame' as='section' aria-labelledby={titleId} css={styles.intro}>
      <chakra.h3 id={titleId} css={styles.introLabel}>
        {t('votes.ballot.intro', { defaultValue: 'Vote description' })}
      </chakra.h3>
      <Box css={styles.introText}>
        {description ? (
          <Markdown components={{ p: ({ children }) => <chakra.p>{children}</chakra.p> }}>{description}</Markdown>
        ) : (
          <Text color='fg.subtle'>{t('votes.ballot.no_intro', { defaultValue: 'No text.' })}</Text>
        )}
      </Box>
      {video && (
        <chakra.p css={styles.introVideo}>
          <span>{t('votes.edit_content.field.stream_uri', { defaultValue: 'Live video' })}</span>
          <Link href={video} target='_blank' rel='noopener noreferrer'>
            {video.replace(/^https?:\/\//, '')}
          </Link>
        </chakra.p>
      )}
    </Card.Root>
  )
}

/** "What voters see", how many questions, and the way to the voters' page. */
const BallotHeader = ({ model }: { model: SummaryModel }) => {
  const { t } = useTranslation()
  const publicLanguage = usePublicLanguage()
  const styles = useSlotRecipe({ key: 'ballotPaper' })()
  const { election, byQuestion } = model
  const count = election.questions.length
  // Together, the count stays plain: the mode line already says the questions open together.
  const togetherSet = byQuestion && showsOpenSetTogether(election)
  return (
    <Flex css={styles.header}>
      <Box css={styles.heading}>
        <chakra.h2>{t('votes.ballot.title', { defaultValue: 'What voters see' })}</chakra.h2>
        <Text as='span' css={styles.count}>
          {togetherSet
            ? t('votes.list.meta_questions', {
                defaultValue_one: '{{count, number}} question',
                defaultValue_other: '{{count, number}} questions',
                count,
              })
            : byQuestion
              ? t('votes.ballot.count_by_question', {
                  defaultValue_one: '{{count, number}} question',
                  defaultValue_other: '{{count, number}} questions, question by question',
                  count,
                })
              : t('votes.ballot.count_all', {
                  defaultValue_one: '{{count, number}} question',
                  defaultValue_other: '{{count, number}} questions, all at once',
                  count,
                })}
        </Text>
      </Box>
      <Link
        variant='row-action'
        href={getPublicProcessPath({ id: election.id, language: publicLanguage })}
        target='_blank'
        rel='noopener noreferrer'
      >
        {t('votes.page.show_as_voter', { defaultValue: 'Show as voter' })}
        <Icon as={ChevronRightIcon} boxSize={{ base: '3.5', lg: 'icon.xs' }} />
      </Link>
    </Flex>
  )
}

/** "How voting works": the rules of the vote, which no edit changes. */
const BallotRules = ({ model }: { model: SummaryModel }) => {
  const { t } = useTranslation()
  const factsId = useId()
  const { election, byQuestion, state, secret } = model
  const count = election.questions.length
  const together = showsOpenSetTogether(election)
  const overwrite = shared(election.questions.map((question) => !!question.ballotProtocol?.maxVoteOverwrites))
  let results: string
  if (state === 'closed') results = t('votes.summary.fact.results_out', { defaultValue: 'public' })
  else if (!secret) results = t('votes.summary.fact.results_live', { defaultValue: 'live, during the vote' })
  else if (byQuestion)
    results = t('votes.summary.fact.results_hidden_by_question', { defaultValue: 'when each question closes' })
  else results = t('votes.summary.fact.results_hidden', { defaultValue: 'when the vote closes' })
  // "Unanswered question" is left out: the process does not say whether a question may be left blank (the voter's form
  // decides it). Vote overwrite only when every question agrees.
  const facts: Fact[] = [
    {
      id: 'questions',
      label: t('votes.summary.label.questions', { defaultValue: 'Questions' }),
      value: quantity(count),
    },
    {
      id: 'mode',
      label: t('votes.ballot.label.mode', { defaultValue: 'How they are voted' }),
      value: !byQuestion
        ? together
          ? t('votes.ballot.mode.all_together', { defaultValue: 'All at once, on one screen' })
          : t('votes.ballot.mode.all', { defaultValue: 'All at once, one question per screen' })
        : together
          ? t('votes.ballot.mode.by_question_together', { defaultValue: 'As they open, together on one screen' })
          : t('votes.ballot.mode.by_question', { defaultValue: 'Question by question, as they open' }),
    },
    ...(overwrite === undefined
      ? []
      : [
          {
            id: 'overwrite',
            label: t('votes.summary.label.overwrite', { defaultValue: 'Vote overwrite' }),
            value: overwrite
              ? t('votes.summary.fact.overwrite_allowed', { defaultValue: 'Enabled' })
              : t('votes.summary.fact.overwrite_not_allowed', { defaultValue: 'Disabled' }),
          },
        ]),
    { id: 'results', label: t('votes.summary.label.results', { defaultValue: 'Results' }), value: results },
  ]

  return (
    <Card.Root variant='frame' as='section' aria-labelledby={factsId}>
      <SummaryCardHeader id={factsId} title={t('votes.ballot.rules_title', { defaultValue: 'How voting works' })} />
      <FactList facts={facts} />
    </Card.Root>
  )
}

type BallotPaperProps = {
  model: SummaryModel
  header: ReactNode
  /** Where the last edit stands, over the ballot. */
  banner: ReactNode
  /** What can still change, over the rules of the vote. */
  status: ReactNode
}

const BallotPaper = ({ model, header, banner, status }: BallotPaperProps) => {
  const { t } = useTranslation()
  const { text } = useVoteText()
  const { election } = model
  const description = text(election.description)?.trim()
  // The questions render through the ballot type, which cannot be inferred for some legacy processes: each card
  // falls back to its title and options, and the list degrades on its own instead of taking the page down.
  const fallback = (
    <Text color='fg.muted'>{t('error.loading_section', { defaultValue: 'This section could not be loaded' })}</Text>
  )

  return (
    <Grid templateColumns={{ base: 'minmax(0, 1fr)', xl: SUMMARY_COLUMNS }} columnGap='6' rowGap='4' alignItems='start'>
      <Stack gap={{ base: '5', md: '6', lg: '4' }} minW='0'>
        {banner}
        {header}
        <Stack gap='4'>
          <BallotIntro description={description} streamUri={election.streamUri} />
          <ErrorBoundary fallback={fallback} resetKeys={[election]}>
            <Stack as='ol' gap='4' aria-label={t('process.questions')}>
              {election.questions.map((question, index) => (
                <ErrorBoundary
                  key={question.id}
                  fallback={<BallotQuestion question={question} index={index} plain />}
                  resetKeys={[question]}
                >
                  <BallotQuestion question={question} index={index} />
                </ErrorBoundary>
              ))}
            </Stack>
          </ErrorBoundary>
        </Stack>
      </Stack>
      <Stack gap='4' minW='0'>
        {status}
        <BallotRules model={model} />
      </Stack>
    </Grid>
  )
}

type BallotEditorProps = {
  model: SummaryModel
  header: ReactNode
  draft?: ProcessMetadata
  onClose: () => void
  onSave: (metadata: ProcessMetadata, changes: number) => void
  onChangeCount: (count: number) => void
}

/** Edit mode: the stored content is read first, so the form starts from what the chain commits. */
const BallotEditor = ({ model, ...props }: BallotEditorProps) => {
  const { t } = useTranslation()
  const { data, isError, isFetchedAfterMount } = useProcessMetadata(model.election.id)
  if (isError)
    return (
      <Text color='fg.muted' role='alert'>
        {t('error.loading_section', { defaultValue: 'This section could not be loaded' })}
      </Text>
    )
  if (!data || !isFetchedAfterMount) return <InlineLoader />
  return <BallotEdit election={model.election} stored={data} votes={model.count} {...props} />
}

/** The vote closed under someone with unsaved changes: they are gone, and this says so. */
const DroppedNotice = ({ canceled }: { canceled: boolean }) => {
  const { t } = useTranslation()
  return (
    <BallotNotice icon={<InfoIcon />}>
      {canceled
        ? t('votes.edit_content.dropped.canceled', {
            defaultValue: 'The vote was canceled. The unsaved changes were discarded.',
          })
        : t('votes.edit_content.dropped.ended', {
            defaultValue: 'The vote has ended. The unsaved changes were discarded.',
          })}
    </BallotNotice>
  )
}

/**
 * Papereta: the ballot as voters will read it (the intro text and each question with its options and how it is
 * answered), and beside it what can still change and the rules of the vote. Its texts are corrected here while the
 * vote allows it (boards V4VotePaper, M4VotePaper, V4VoteEdit and M4VoteEdit).
 */
export const VoteBallot = () => {
  const model = useSummaryModel()
  const edit = useProcessMetadataEdit(model?.election.id)
  const [editing, setEditing] = useState(false)
  const [sent, setSent] = useState<{ metadata: ProcessMetadata; changes: number }>()
  const [draft, setDraft] = useState<ProcessMetadata>()
  const [dropped, setDropped] = useState<'ended' | 'canceled'>()
  const unsaved = useRef(0)
  const top = useRef<HTMLDivElement>(null)
  const onChangeCount = useCallback((count: number) => {
    unsaved.current = count
  }, [])
  const editable = !!model?.canManage && ballotTextsEditable(model)
  const canceled = model?.state === 'canceled'

  useEffect(() => {
    if (!editing || editable) return
    if (unsaved.current) setDropped(canceled ? 'canceled' : 'ended')
    setEditing(false)
  }, [editing, editable, canceled])

  // The form and the ballot differ in height: whoever was down the page starts at the top of what replaces it.
  useEffect(() => {
    const start = top.current
    if (start && start.getBoundingClientRect().top < 0) start.scrollIntoView({ block: 'start' })
  }, [editing])

  if (!model) return null

  const send = (metadata: ProcessMetadata, changes: number) => {
    setSent({ metadata, changes })
    setEditing(false)
    void edit.save(metadata)
  }
  const open = () => {
    // A save that failed did not lose its texts: the form opens with them.
    setDraft(edit.outcome && !edit.outcome.ok ? sent?.metadata : undefined)
    setDropped(undefined)
    unsaved.current = 0
    edit.reset()
    setEditing(true)
  }
  const header = <BallotHeader model={model} />
  let banner: ReactNode
  if (edit.pending || edit.outcome)
    banner = (
      <BallotEditBanner
        election={model.election}
        pending={edit.pending}
        changes={sent?.changes ?? 0}
        outcome={edit.outcome}
        onRetry={() => sent && send(sent.metadata, sent.changes)}
      />
    )
  else if (dropped) banner = <DroppedNotice canceled={dropped === 'canceled'} />

  return (
    <Box ref={top} scrollMarginTop={{ base: '[{sizes.dashboard.topbar}]', lg: '4' }}>
      {editing && editable ? (
        <BallotEditor
          model={model}
          header={header}
          draft={draft}
          onClose={() => setEditing(false)}
          onSave={send}
          onChangeCount={onChangeCount}
        />
      ) : (
        <BallotPaper
          model={model}
          header={header}
          banner={banner}
          status={
            <>
              <BallotStatus model={model} editBusy={edit.pending} onEdit={editable ? open : undefined} />
              {model.canManage && model.election.published && <BallotEditHistory processId={model.election.id} />}
            </>
          }
        />
      )}
    </Box>
  )
}

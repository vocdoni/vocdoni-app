import { Box, Button, Flex, Icon, Link, Stack, VisuallyHidden } from '@chakra-ui/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { generatePath, Link as RouterLink, useBlocker, useNavigate, useSearchParams } from 'react-router'
import { useOrganization } from '@vocdoni/react-components'
import { useAuth } from '~components/Auth/useAuth'
import { censusGrowthPaymentErrorMessage, paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import { useBuyRoomAction } from '~components/Pricing/useBuyRoomAction'
import ErrorMissingData from '~components/Spreadsheet/errors/ErrorMissingData'
import { type DateOrder, detectDateOrder, retable, type Table } from '~components/Spreadsheet/readTable'
import { useToast } from '~components/Toast'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { PageSection } from '~components/ui/PageContainer'
import { PageSubtitle, PageTitle } from '~components/ui/PageTitle'
import { Routes } from '~routes'
import { ChevronLeftIcon } from '~theme/icons'
import { useAddMembers, useMembersCount } from '~src/queries/members'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { hashMemberPasswords } from '~utils/member-password'
import { type MemberFieldId, useMemberFields } from '../fields'
import { getStoredImportJobId, readAccountId, setStoredImportJobId } from '../importJobStorage'
import { membersListPath } from '../membersHandoff'
import { autoMatch, type ColumnTarget } from './autoMatch'
import { canSkipMatch, detectNameOrder, type NameOrder } from './columns'
import { detectIssues, type DuplicateGroup, hasInvalidPassword, hasNoName } from './detectIssues'
import { DoneStep, type NextAction } from './DoneStep'
import { FileSummary } from './FileSummary'
import { MatchStep } from './MatchStep'
import {
  buildMembersPayload,
  type DroppedContact,
  type DuplicateDecision,
  includedRows,
  type RowEdits,
  toRecords,
} from './payload'
import { buildReceipt } from './receipt'
import { returnToKind, safeReturnTo } from './returnTo'
import { ReviewStep } from './ReviewStep'
import { type ImportStep, Stepper } from './Stepper'
import { LARGE_FILE_ROWS, UploadStep, useUntitledColumn } from './UploadStep'
import { useImportJob } from './useImportJob'

type Submitted = {
  jobId: string | null
  sent: number
  sourceRows: number[]
  europeanDates: number
  dropped: DroppedContact[]
}

/** The values of the column matched to `target`, none when no column is */
const valuesOf = (table: Table | undefined, targets: ColumnTarget[], target: ColumnTarget): string[] => {
  const column = targets.indexOf(target)
  return table && column >= 0 ? table.rows.map((row) => row[column] ?? '') : []
}

/** The analytics of leaving the columns step (or skipping it): how many columns matched by themselves */
const trackMapped = (table: Table, autoTargets: ColumnTarget[], targets: ColumnTarget[], isTemplate: boolean) => {
  const matched = autoTargets.filter((target) => target !== 'skip').length
  trackAnalyticsEvent({
    name: AnalyticsEvents.MembersImportMapped,
    props: {
      auto_pct: table.header.length ? Math.round((matched / table.header.length) * 100) : 0,
      is_template: isTemplate,
      extra_columns: targets.filter((target) => target === 'extra').length,
    },
  })
}

/** Asks before leaving while there's a matched or reviewed file that hasn't been sent. */
const useLeaveGuard = (active: boolean) => {
  useEffect(() => {
    if (!active) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Older browsers show the prompt only when a value is set
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}

/**
 * The member import, a full page in four steps: upload a file, match its columns, review the rows'
 * problems, and a receipt of what happened.
 */
export const MembersImport = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const buyRoomAction = useBuyRoomAction()
  const { organization } = useOrganization()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { currentAddress } = useAuth()
  const fields = useMemberFields()
  const addMembers = useAddMembers(true)
  const returnTo = safeReturnTo(params.get('returnTo'))

  const [step, setStep] = useState<ImportStep>('upload')
  const [table, setTable] = useState<Table>()
  const [autoTargets, setAutoTargets] = useState<ColumnTarget[]>([])
  const [targets, setTargets] = useState<ColumnTarget[]>([])
  const [isTemplate, setIsTemplate] = useState(false)
  const [edits, setEdits] = useState<RowEdits>({})
  const [decisions, setDecisions] = useState<Record<string, DuplicateDecision>>({})
  // The orders the admin picked; until then they follow the file's full-name and birth date columns
  const [nameOrderChoice, setNameOrderChoice] = useState<NameOrder>()
  const [dateOrderChoice, setDateOrderChoice] = useState<DateOrder>()
  // The columns were all known, so the file went straight to the review: the columns step is one click away
  const [skipped, setSkipped] = useState(false)
  const [headerError, setHeaderError] = useState<string>()
  const untitledColumn = useUntitledColumn()
  const [submitted, setSubmitted] = useState<Submitted>()
  // Hashing the passwords runs before the request, so the button's pending state alone is too late
  const [isSubmitting, setIsSubmitting] = useState(false)
  // A ref, not the state: a second click can land before the state update has rendered
  const submitGuard = useRef(false)
  // Shared with the receipt: the title and the stepper need to know whether the job is still running
  const job = useImportJob(step === 'done' ? (submitted?.jobId ?? null) : null)
  const { total } = useMembersCount()

  // A step change swaps the whole page under the same URL: the new title takes the focus, not the first render
  const title = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef(step)
  const [outcome, setOutcome] = useState('')
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    title.current?.focus()
  }, [step])

  // Matched or reviewed rows that aren't sent yet: leaving the page or the app would drop them
  const isUnsent = (step === 'match' || step === 'review') && !addMembers.isPending && !isSubmitting
  const blocker = useBlocker(isUnsent)
  useLeaveGuard(isUnsent)

  const labels = useMemo(
    () => Object.fromEntries(fields.map((field) => [field.id, field.label])) as Record<MemberFieldId, string>,
    [fields]
  )

  const nameOrder = useMemo(
    () => nameOrderChoice ?? detectNameOrder(valuesOf(table, targets, 'fullName')),
    [nameOrderChoice, table, targets]
  )
  const dateOrder = useMemo(
    () => dateOrderChoice ?? detectDateOrder(valuesOf(table, targets, 'birthDate')),
    [dateOrderChoice, table, targets]
  )
  const records = useMemo(
    () => (table ? toRecords(table, targets, edits, nameOrder) : []),
    [table, targets, edits, nameOrder]
  )
  const report = useMemo(() => detectIssues(records), [records])
  const included = useMemo(
    () => includedRows(records.length, report.duplicates, decisions),
    [records.length, report.duplicates, decisions]
  )

  const onTable = useCallback(
    (next: Table) => {
      const match = autoMatch(next.header, labels)
      setTable(next)
      setAutoTargets(match.targets)
      setTargets(match.targets)
      setIsTemplate(match.isTemplate)
      setEdits({})
      setDecisions({})
      setNameOrderChoice(undefined)
      setDateOrderChoice(undefined)
      setHeaderError(undefined)
      setSkipped(false)
      // A big file stays on the upload step, where a call with our team is offered
      if (next.rows.length > LARGE_FILE_ROWS) return
      // Every column is known by its name: there is nothing to match, so the file goes straight to the review
      if (canSkipMatch(match.targets, next)) {
        trackMapped(next, match.targets, match.targets, match.isTemplate)
        setSkipped(true)
        setStep('review')
        return
      }
      setStep('match')
    },
    [labels]
  )

  // Picks another row as the header: the columns are matched again, and what was chosen for them goes
  const pickHeaderRow = (headerRowNumber: number): boolean => {
    if (!table) return false
    let next: Table
    try {
      next = retable(table, headerRowNumber, { untitledColumn })
    } catch (error) {
      if (!(error instanceof ErrorMissingData)) throw error
      setHeaderError(
        t('members.import.header.no_members', {
          defaultValue: 'There are no members under that row. Mark the row with the column names.',
        })
      )
      return false
    }
    const match = autoMatch(next.header, labels)
    setTable(next)
    setAutoTargets(match.targets)
    setTargets(match.targets)
    setIsTemplate(match.isTemplate)
    setEdits({})
    setDecisions({})
    setNameOrderChoice(undefined)
    setDateOrderChoice(undefined)
    setHeaderError(undefined)
    return true
  }

  // Back to the columns step, from the review: the file is no longer one that skipped it
  const goToMatch = () => {
    setSkipped(false)
    setStep('match')
  }

  // Going back to the review: the outcome of the job that failed is no longer the one on screen
  const onRetry = () => {
    setOutcome('')
    setStep('review')
  }

  // Starts over with another file: the choices made for this one go with it
  const onAgain = () => {
    setTable(undefined)
    setAutoTargets([])
    setTargets([])
    setEdits({})
    setDecisions({})
    setNameOrderChoice(undefined)
    setDateOrderChoice(undefined)
    setSkipped(false)
    setHeaderError(undefined)
    setSubmitted(undefined)
    // Cleared, so that an outcome with the same text is announced again
    setOutcome('')
    setStep('upload')
  }

  const leaveMatch = () => {
    if (!table) return
    trackMapped(table, autoTargets, targets, isTemplate)
    setSkipped(false)
    setStep('review')
  }

  const submit = async () => {
    if (!table || submitGuard.current) return
    // A password that doesn't meet the requirements, or a row without a name, leaves its whole row out
    const unnamed = included.filter((row) => hasNoName(records[row]))
    const skipped = included.filter((row) => !hasNoName(records[row]) && hasInvalidPassword(records[row]))
    const rows = included.filter((row) => !hasNoName(records[row]) && !hasInvalidPassword(records[row]))
    if (!rows.length) return
    const payload = buildMembersPayload(table, targets, records, rows, dateOrder)
    submitGuard.current = true
    setIsSubmitting(true)
    try {
      // The plaintext never leaves the browser: each password is sent as its hash
      payload.members = await hashMemberPasswords(organization?.address ?? '', payload.members)
      trackAnalyticsEvent({
        name: AnalyticsEvents.MembersImportStarted,
        props: { total_rows: payload.members.length, method: 'file' },
      })
      const response = await addMembers.mutateAsync({ members: payload.members })
      const jobId = response?.jobId ?? null
      if (jobId) setStoredImportJobId(jobId, readAccountId(currentAddress))
      setSubmitted({
        jobId,
        sent: payload.members.length,
        sourceRows: payload.sourceRows,
        europeanDates: payload.europeanDates,
        dropped: payload.dropped,
      })
      setStep('done')
      if (skipped.length) {
        toast({
          type: 'warning',
          description: t('memberbase.import.password_rows_skipped', {
            defaultValue_one:
              '{{count}} row was not imported because its password does not meet the requirements (at least 6 characters, including a letter and a number): line {{lines}}.',
            defaultValue_other:
              '{{count}} rows were not imported because their password does not meet the requirements (at least 6 characters, including a letter and a number): lines {{lines}}.',
            count: skipped.length,
            lines: skipped.map((row) => table.rowNumbers[row]).join(', '),
          }),
          duration: null,
          isClosable: true,
        })
      }
      if (unnamed.length) {
        toast({
          type: 'warning',
          description: t('memberbase.import.name_rows_skipped', {
            defaultValue_one: '{{count}} row was not imported because it has no name or surname: line {{lines}}.',
            defaultValue_other:
              '{{count}} rows were not imported because they have no name or surname: lines {{lines}}.',
            count: unnamed.length,
            lines: unnamed.map((row) => table.rowNumbers[row]).join(', '),
          }),
          duration: null,
          isClosable: true,
        })
      }
    } catch (error) {
      console.error(error)
      const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
      toast({
        type: 'error',
        title: t('members.import.failed', { defaultValue: 'The import couldn’t start' }),
        description: paymentMessage ?? (error instanceof Error ? error.message : undefined),
        action: buyRoomAction(error),
        ...(paymentMessage ? paymentErrorToastOptions : {}),
      })
    } finally {
      submitGuard.current = false
      setIsSubmitting(false)
    }
  }

  // The receipt reports how the job went, so the members list needn't follow it
  const onSettled = useCallback(() => {
    const account = readAccountId(currentAddress)
    if (submitted?.jobId && getStoredImportJobId(account) === submitted.jobId) setStoredImportJobId(null, account)
  }, [currentAddress, submitted?.jobId])

  const onNext = (next: NextAction) => {
    trackAnalyticsEvent({ name: AnalyticsEvents.MembersImportNextClicked, props: { next } })
    if (next === 'create_vote') navigate(generatePath(Routes.processes.create))
    else if (next === 'return' && returnTo) navigate(returnTo)
    else navigate(membersListPath)
  }

  const receipt = useMemo(() => {
    if (!table || !submitted) return []
    const fixes = [...table.fixes]
    if (submitted.europeanDates) fixes.push({ kind: 'european_dates', count: submitted.europeanDates })
    return buildReceipt({
      header: table.header,
      autoTargets,
      targets,
      fixes,
      duplicatesLeftOut: records.length - included.length,
    })
  }, [table, submitted, autoTargets, targets, records.length, included.length])

  const decide = (group: DuplicateGroup, decision: DuplicateDecision) =>
    setDecisions((previous) => ({ ...previous, [group.id]: decision }))
  const edit = (row: number, field: MemberFieldId, value: string) =>
    setEdits((previous) => ({ ...previous, [row]: { ...previous[row], [field]: value } }))

  const pageCopy = (): { title: string; subtitle?: string } => {
    if (step === 'match')
      return {
        title: t('members.import.title_match', { defaultValue: 'What is in each column?' }),
        subtitle: t('members.import.sub_match', {
          defaultValue: 'We matched each column of your file with a detail. If one is wrong, change it.',
        }),
      }
    if (step === 'review')
      return {
        title: t('members.import.title_review', { defaultValue: 'Check the members' }),
        subtitle: t('members.import.sub_review', {
          defaultValue: 'This is what will be imported when you press the button below.',
        }),
      }
    // A lost poll is not a running import: the result title fits the card that says so
    if (step === 'done' && job.pending && !job.lost)
      return { title: t('members.import.title_running', { defaultValue: 'Importing' }) }
    if (step === 'done') return { title: t('members.import.title_done', { defaultValue: 'Import result' }) }
    return {
      title: t('members.import.title', { defaultValue: 'Add members' }),
      subtitle:
        total === undefined
          ? undefined
          : total
            ? t('members.import.sub_upload', {
                count: total,
                defaultValue_one: 'You now have {{count}} member.',
                defaultValue_other: 'You now have {{count}} members.',
              })
            : t('members.import.sub_upload_none', {
                defaultValue: 'You have no members yet. Import your list or add them one by one.',
              }),
    }
  }
  const copy = pageCopy()
  const changeFile = (
    <Button size='sm' variant='outline' onClick={() => setStep('upload')}>
      {t('members.import.change_file', { defaultValue: 'Choose another file' })}
    </Button>
  )

  return (
    // data-step: the e2e suite's copy-free way to know which step is showing
    <PageSection data-step={step} w='full'>
      <Stack gap='6'>
        <Stack gap='3'>
          <Link asChild variant='back'>
            <RouterLink to={membersListPath}>
              <Icon as={ChevronLeftIcon} display={{ lg: 'none' }} />
              {t('memberbase.title', { defaultValue: 'Members' })}
            </RouterLink>
          </Link>
          <Flex direction={{ base: 'column', md: 'row' }} justify='space-between' align={{ md: 'flex-end' }} gap='3'>
            <Box minW='0'>
              <PageTitle ref={title} tabIndex={-1}>
                {copy.title}
              </PageTitle>
              {copy.subtitle && <PageSubtitle>{copy.subtitle}</PageSubtitle>}
            </Box>
            {step !== 'upload' && (
              <Stepper current={step} finished={step === 'done' && (!submitted?.jobId || job.completed)} />
            )}
          </Flex>
        </Stack>

        {step === 'upload' && <UploadStep table={table} onTable={onTable} onContinue={goToMatch} />}
        {step === 'match' && table && (
          <>
            <FileSummary table={table} action={changeFile} headerRow={{ error: headerError, onPick: pickHeaderRow }} />
            <MatchStep
              table={table}
              targets={targets}
              autoMatched={autoTargets.filter((target) => target !== 'skip').length}
              nameOrder={nameOrder}
              dateOrder={dateOrder}
              onChange={setTargets}
              onNameOrderChange={setNameOrderChoice}
              onDateOrderChange={setDateOrderChoice}
              onCancel={() => navigate(membersListPath)}
              onContinue={leaveMatch}
            />
          </>
        )}
        {step === 'review' && table && (
          <>
            <FileSummary table={table} action={changeFile} skipped={skipped ? { onReview: goToMatch } : undefined} />
            <ReviewStep
              table={table}
              records={records}
              report={report}
              included={included}
              decisions={decisions}
              onDecide={decide}
              onEdit={edit}
              onBack={goToMatch}
              onCancel={() => navigate(membersListPath)}
              onSubmit={submit}
              submitting={addMembers.isPending || isSubmitting}
            />
          </>
        )}
        {step === 'done' && table && submitted && (
          <DoneStep
            jobId={submitted.jobId}
            table={table}
            targets={targets}
            records={records}
            sent={submitted.sent}
            sourceRows={submitted.sourceRows}
            dropped={submitted.dropped}
            receipt={receipt}
            returnTo={returnTo ? returnToKind(returnTo) : null}
            onNext={onNext}
            onRetry={onRetry}
            onAgain={onAgain}
            onSettled={onSettled}
            onAnnounce={setOutcome}
          />
        )}
      </Stack>
      {/* Always mounted: a live region that appears with its text is often not read out */}
      <VisuallyHidden role='status'>{outcome}</VisuallyHidden>
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={({ open }) => (!open ? blocker.reset?.() : undefined)}
        title={t('members.import.leave.title', { defaultValue: 'Leave it here?' })}
        description={t('members.import.leave.description', {
          defaultValue:
            'Nothing has been imported and no member has changed. If you leave now, what you chose for this file is lost and you will have to choose it again.',
        })}
        confirmText={t('members.import.leave.confirm', { defaultValue: 'Yes, leave without importing' })}
        cancelText={t('members.import.leave.stay', { defaultValue: 'Carry on with the file' })}
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </PageSection>
  )
}

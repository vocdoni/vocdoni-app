import { Box, Button, Flex, Icon, Link, Stack, VisuallyHidden } from '@chakra-ui/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { generatePath, Link as RouterLink, useBlocker, useNavigate, useSearchParams } from 'react-router'
import { useOrganization } from '@vocdoni/react-components'
import { ApiError, apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { useAuth } from '~components/Auth/useAuth'
import { importInProgressMessage } from '~components/Memberbase/importErrors'
import { labelWriteErrorMessage } from '~components/Memberbase/labelErrors'
import { normalizeLabelName } from '~components/Memberbase/labelName'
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
import { useMembersCount } from '~src/queries/members'
import { type MemberCheckRow, useCheckMembers, useImportMembers } from '~queries/member-imports'
import { type MemberLabel, useCreateLabel, useDeleteLabel, useLabels } from '~src/queries/labels'
import { AnalyticsEvents, trackAnalyticsEvent } from '~utils/analytics'
import { hashMemberPasswords } from '~utils/member-password'
import { type MemberFieldId, useMemberFields } from '../fields'
import { getStoredImportJobId, readAccountId, setStoredImportJobId } from '../importJobStorage'
import { membersImportPath, membersListPath, membersReviewPath } from '../membersHandoff'
import { autoMatch, type ColumnTarget } from './autoMatch'
import { canSkipMatch, detectNameOrder, type NameOrder } from './columns'
import { buildCheckPlan, type CheckAnswers, type DroppableField, droppedRows } from './checkPlan'
import { CheckStep } from './CheckStep'
import { detectIssues, type IssueReport, type MemberRecord } from './detectIssues'
import { DoneStep, type NextAction } from './DoneStep'
import { FileSummary } from './FileSummary'
import {
  buildLabelPlan,
  type LabelChoice,
  type LabelColumn,
  type LabelRef,
  labelChoiceError,
  resolveLabelRefs,
} from './labelPlan'
import { LabelsBox } from './LabelsBox'
import { MatchStep } from './MatchStep'
import {
  buildMembersPayload,
  type DroppedContact,
  type MembersPayload,
  type RowEdits,
  sendMembers,
  toRecords,
  withRowLabels,
} from './payload'
import { buildReceipt } from './receipt'
import { returnToKind, safeReturnTo } from './returnTo'
import { type ImportStep, Stepper } from './Stepper'
import { LARGE_FILE_ROWS, UploadStep, useUntitledColumn } from './UploadStep'
import { useImportJob } from './useImportJob'

type Submitted = {
  jobId: string
  importId: string
  sourceRows: number[]
  europeanDates: number
  dropped: DroppedContact[]
  /** Rows of a file duplicate that were left out */
  duplicatesLeftOut: number
  /** Rows of the file that were not sent: left out by the user, or not answered */
  notImported: number
  /** The labels the import puts on its members, by name */
  labelNames: string[]
  /** The labels created for this import, by name: they stay when the import fails */
  createdLabels: string[]
}

// The dry run is sent in chunks of this many rows, one after the other
const CHECK_CHUNK_ROWS = 2000

const noAnswers = (): CheckAnswers => ({ keeps: {}, without: {}, out: new Set() })

// The rows the answers drop from the check, as a key: when it changes, the rows put back are checked again
const droppedKey = (report: IssueReport, answers: CheckAnswers) =>
  [...droppedRows(report, answers)].sort((a, b) => a - b).join(',')

const NO_LABELS: MemberLabel[] = []

// The labels box starts with nothing ticked, and its labels go to the new members only
const noLabelChoice = (): LabelChoice => ({ labelIds: [], newName: null, scope: 'new' })

/** A request's `labels`, left out when there are none */
const labelsField = (labels: string[]) => (labels.length ? { labels } : {})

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
 * The member import, a full page in four steps: upload a file, match its columns, check the file against the
 * members, and a receipt of what happened.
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
  const checkMembers = useCheckMembers()
  const importMembers = useImportMembers()
  const returnTo = safeReturnTo(params.get('returnTo'))

  const [step, setStep] = useState<ImportStep>('upload')
  const [table, setTable] = useState<Table>()
  const [autoTargets, setAutoTargets] = useState<ColumnTarget[]>([])
  const [targets, setTargets] = useState<ColumnTarget[]>([])
  const [isTemplate, setIsTemplate] = useState(false)
  const [edits, setEdits] = useState<RowEdits>({})
  const [answers, setAnswers] = useState<CheckAnswers>(noAnswers)
  // The latest verdict of each row, by file row; a row with no verdict yet is pending
  const [verdicts, setVerdicts] = useState<MemberCheckRow[]>([])
  const [checking, setChecking] = useState(false)
  // A quiet run is in flight: the verdicts on screen are still shown, but the import waits for the new answers
  const [refreshing, setRefreshing] = useState(false)
  const [checkError, setCheckError] = useState<unknown>()
  // Each check run numbers its rows' requests: an answer only lands for the request its row still waits on
  const checkRun = useRef(0)
  const checkTicket = useRef(0)
  const checkOwner = useRef<Record<number, number>>({})
  // The labels box's choice, and the values ticked in the labels column: both are for this file only
  const [labelChoice, setLabelChoice] = useState<LabelChoice>(noLabelChoice)
  const [labelPicked, setLabelPicked] = useState<string[]>([])
  const { data: labelsData } = useLabels()
  const createLabel = useCreateLabel()
  const deleteLabel = useDeleteLabel()
  const memberLabels = labelsData?.labels ?? NO_LABELS
  const labelsMax = labelsData?.max ?? 0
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
  const isUnsent = (step === 'match' || step === 'review') && !importMembers.isPending && !isSubmitting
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
  const plan = useMemo(
    () => buildCheckPlan({ report, verdicts, answers, memberTotal: total ?? 0 }),
    [report, verdicts, answers, total]
  )
  const hasKey = targets.some((target) => target === 'memberNumber' || target === 'nationalId' || target === 'email')
  const hasUncompared = targets.some((target) => target === 'phone' || target === 'password')
  const labelColumn = useMemo<LabelColumn>(
    () => ({ values: valuesOf(table, targets, 'labels'), picked: labelPicked }),
    [table, targets, labelPicked]
  )
  // The dry run gets every label that exists, so each row's `newLabels` says which of them it lacks: the box and the
  // column choose among those answers here, without a new check
  const labelIds = useMemo(() => memberLabels.map((label) => label.id).sort(), [memberLabels])
  const labelIdsKey = labelIds.join(',')
  const checkedLabelIds = useRef(labelIdsKey)
  const checkedDropped = useRef('')
  const sendRows = useMemo(() => plan.send.map((send) => send.row), [plan])
  const labelPlan = useMemo(
    () =>
      buildLabelPlan({
        labels: memberLabels,
        max: labelsMax,
        rows: sendRows,
        verdicts,
        choice: labelChoice,
        column: labelColumn,
      }),
    [memberLabels, labelsMax, sendRows, verdicts, labelChoice, labelColumn]
  )
  // A name that cannot be created, or no room for the labels, stops the import until the box is fixed
  const labelsBlocked =
    labelChoiceError(labelChoice, memberLabels) !== null || labelPlan.noRoom || labelPlan.invalid.length > 0
  // The unchanged members the labels reach: they are sent with no other change, so the check step counts them
  const labelledUnchanged = useMemo(() => {
    const unchanged = new Set(plan.groups.unchanged.map(({ row }) => row))
    return labelPlan.labelledRows.filter((row) => unchanged.has(row)).length
  }, [plan, labelPlan])
  // The unchanged members with a mobile or a password: the check cannot compare those, so the import is sent for them
  const uncomparedUnchanged = useMemo(
    () => plan.groups.unchanged.filter(({ verdict }) => verdict.uncompared?.length).length,
    [plan]
  )

  // The picked values are the labels column's: another column, or none, starts them over
  const onTargetsChange = (next: ColumnTarget[]) => {
    if (next.indexOf('labels') !== targets.indexOf('labels')) setLabelPicked([])
    setTargets(next)
  }

  const onTable = useCallback(
    (next: Table) => {
      const match = autoMatch(next.header, labels)
      setTable(next)
      setAutoTargets(match.targets)
      setTargets(match.targets)
      setIsTemplate(match.isTemplate)
      setEdits({})
      setAnswers(noAnswers())
      setLabelChoice(noLabelChoice())
      setLabelPicked([])
      setNameOrderChoice(undefined)
      setDateOrderChoice(undefined)
      setHeaderError(undefined)
      setSkipped(false)
      // A big file stays on the upload step, where a call with our team is offered
      if (next.rows.length > LARGE_FILE_ROWS) return
      // Every column is known by its name: there is nothing to match, so the file goes straight to the review
      if (canSkipMatch(match, next)) {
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
    setAnswers(noAnswers())
    setLabelPicked([])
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
    setAnswers(noAnswers())
    setLabelChoice(noLabelChoice())
    setLabelPicked([])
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

  // Sends the rows to the dry run, a chunk at a time. A verdict lands only while its row is still owned by this request.
  // A `keep` run leaves the verdicts on screen until their answers replace them, and skips the rows a newer check
  // (a saved fix) answered after `since`, the ticket read before its members were hashed.
  const checkRows = async (
    rows: number[],
    members: MembersPayload['members'],
    current: () => boolean,
    since: number,
    keep = false
  ) => {
    for (let start = 0; start < rows.length; start += CHECK_CHUNK_ROWS) {
      if (!current()) return
      const owned = rows
        .slice(start, start + CHECK_CHUNK_ROWS)
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => !keep || (checkOwner.current[row] ?? 0) <= since)
      if (owned.length === 0) continue
      const ticket = ++checkTicket.current
      owned.forEach(({ row }) => (checkOwner.current[row] = ticket))
      if (!keep)
        setVerdicts((previous) => {
          const next = [...previous]
          owned.forEach(({ row }) => delete next[row])
          return next
        })
      const response = await checkMembers.mutateAsync({
        members: owned.map(({ index }) => members[start + index]),
        ...labelsField(labelIds),
      })
      if (!current()) return
      setVerdicts((previous) => {
        const next = [...previous]
        owned.forEach(({ row }, index) => {
          if (checkOwner.current[row] === ticket) next[row] = response.rows[index]
        })
        return next
      })
    }
  }

  // The whole file, checked when the review opens or its file, columns or orders change. A `quiet` run, for a new
  // label, keeps the verdicts and the step on screen while the answers replace them.
  const runCheck = async (quiet = false) => {
    if (!table) return
    const run = ++checkRun.current
    // A settled duplicate is left out of the check: the kept row is judged without the copies it replaces
    const dropped = droppedRows(report, answers)
    checkedDropped.current = droppedKey(report, answers)
    const rows = table.rows.map((_, row) => row).filter((row) => !dropped.has(row))
    if (quiet) setRefreshing(true)
    else {
      setVerdicts([])
      setCheckError(undefined)
      setChecking(true)
    }
    try {
      // Read before hashing: a fix saved meanwhile takes a newer ticket and keeps its verdict
      const since = checkTicket.current
      const members = await hashMemberPasswords(
        organization?.address ?? '',
        buildMembersPayload(table, targets, records, rows, dateOrder).members
      )
      await checkRows(rows, members, () => run === checkRun.current, since, quiet)
    } catch (error) {
      if (run === checkRun.current) setCheckError(error)
    } finally {
      // The latest run ends both: a quiet run may have taken over a full one, which then never reaches its own end
      if (run === checkRun.current) {
        setChecking(false)
        setRefreshing(false)
      }
    }
  }

  // One row after a change to it: its verdict is pending until the answer comes back
  const checkRow = (row: number, current: MemberRecord[]) => {
    if (!table) return
    // A run started since (a full check, or another one of this row) takes over: this answer is then dropped
    const run = checkRun.current
    const since = checkTicket.current
    hashMemberPasswords(
      organization?.address ?? '',
      buildMembersPayload(table, targets, current, [row], dateOrder).members
    )
      .then((member) => checkRows([row], member, () => run === checkRun.current, since))
      .catch((error) => {
        if (run === checkRun.current) setCheckError(error)
      })
  }

  // Not on every edit: a fix re-checks its row alone
  useEffect(() => {
    if (step !== 'review') return
    void runCheck()
    // Leaving the review, or a change of its inputs, ends the run: its chunks are not sent and its answers dropped
    return () => {
      checkRun.current++
    }
  }, [step, table, targets, nameOrder, dateOrder])

  // A label created or deleted since the check: the rows are checked again for the labels they lack, quietly. Not while
  // an import is being sent: a label it creates is checked once the submit has ended, if the import was refused.
  useEffect(() => {
    if (checkedLabelIds.current === labelIdsKey || isSubmitting || step !== 'review') return
    checkedLabelIds.current = labelIdsKey
    void runCheck(true)
  }, [labelIdsKey, isSubmitting, step])

  // The rows a settled duplicate drops changed: the rows put back are checked, quietly, as the labels are
  const droppedIds = droppedKey(report, answers)
  useEffect(() => {
    if (checkedDropped.current === droppedIds || isSubmitting || step !== 'review') return
    void runCheck(true)
  }, [droppedIds, isSubmitting, step])

  // Deletes the labels this submit created, when the import is refused or a label cannot be created. A label that
  // cannot be deleted stays ticked; the box's new label is typed again only when its label was deleted.
  const undoCreatedLabels = async (createdIdsByName: Record<string, string>, boxName: string | null) => {
    const removed: string[] = []
    for (const [name, id] of Object.entries(createdIdsByName)) {
      try {
        await deleteLabel.mutateAsync(id)
        removed.push(name)
      } catch (error) {
        console.error(error)
      }
    }
    if (!removed.length) return
    const removedIds = removed.map((name) => createdIdsByName[name])
    setLabelChoice((previous) => ({
      ...previous,
      labelIds: previous.labelIds.filter((id) => !removedIds.includes(id)),
      newName: boxName !== null && removed.includes(normalizeLabelName(boxName)) ? boxName : previous.newName,
    }))
  }

  const submit = async () => {
    if (!table || submitGuard.current || labelsBlocked) return
    const sends = plan.send
    if (!sends.length) return
    const payload = buildMembersPayload(
      table,
      targets,
      records,
      sends.map((send) => send.row),
      dateOrder
    )
    const duplicateRows = new Set(report.duplicates.flatMap((group) => group.rows))
    submitGuard.current = true
    setIsSubmitting(true)
    // The labels the import creates, and whether its request went out: a failure after that may have started the import
    const createdIdsByName: Record<string, string> = {}
    let requestSent = false
    try {
      // The labels the import creates come first, one after the other: each one counts against the limit
      try {
        for (const name of labelPlan.create) {
          const created = await createLabel.mutateAsync(name)
          createdIdsByName[name] = created.id
          // The box's new label is ticked from now on: a retry must not create it again, whatever the refetch says
          if (labelChoice.newName !== null && normalizeLabelName(labelChoice.newName) === name)
            setLabelChoice((previous) => ({ ...previous, labelIds: [...previous.labelIds, created.id], newName: null }))
        }
      } catch (error) {
        console.error(error)
        await undoCreatedLabels(createdIdsByName, labelChoice.newName)
        toast({
          type: 'error',
          title: t('members.import.labels.create_failed', {
            defaultValue: 'Nothing has been imported. A label could not be created.',
          }),
          description: labelWriteErrorMessage(t, error) ?? (error instanceof Error ? error.message : undefined),
        })
        return
      }
      const refs = resolveLabelRefs(labelPlan, createdIdsByName)
      const nameById = new Map([
        ...memberLabels.map((label) => [label.id, label.name] as const),
        ...Object.entries(createdIdsByName).map(([name, id]) => [id, name] as const),
      ])
      const rowLabels: Record<number, string[]> = Object.fromEntries(refs.rows.map(({ row, labels }) => [row, labels]))
      // The plaintext never leaves the browser: each password is sent as its hash
      const members = await hashMemberPasswords(
        organization?.address ?? '',
        sendMembers(
          withRowLabels(
            payload.members,
            sends.map((send) => send.row),
            rowLabels
          ),
          sends
        )
      )
      trackAnalyticsEvent({
        name: AnalyticsEvents.MembersImportStarted,
        props: { total_rows: members.length, method: 'file' },
      })
      requestSent = true
      const response = await importMembers.mutateAsync({
        members,
        ...labelsField(refs.labels),
        source: { name: table.fileName },
      })
      setStoredImportJobId(response.jobId, readAccountId(currentAddress))
      setSubmitted({
        jobId: response.jobId,
        importId: response.importId,
        sourceRows: payload.sourceRows,
        europeanDates: payload.europeanDates,
        dropped: payload.dropped,
        duplicatesLeftOut: plan.leftOut.filter(({ row }) => duplicateRows.has(row)).length,
        notImported: plan.counts.leftOut,
        labelNames: [...new Set([...refs.labels, ...refs.rows.flatMap((row) => row.labels)])].flatMap(
          (id) => nameById.get(id) ?? []
        ),
        createdLabels: Object.keys(createdIdsByName),
      })
      setStep('done')
    } catch (error) {
      console.error(error)
      const status = error instanceof ApiError ? error.response?.status : undefined
      // Without a usable answer, the import may have started: a proxy 5xx carries no backend code, while the backend's
      // own 5xx has one and is written before the job starts
      const unconfirmed =
        requestSent &&
        (!(error instanceof ApiError) || (apiErrorDetails(error)?.code === undefined && (status ?? 0) >= 500))
      // A refused import adds no members, so the labels created for it are deleted
      if (!unconfirmed && status !== undefined && status >= 400 && status < 500)
        await undoCreatedLabels(createdIdsByName, labelChoice.newName)
      if (unconfirmed) {
        toast({
          type: 'error',
          title: t('members.import.unconfirmed', { defaultValue: 'We could not confirm that the import started' }),
          description: t('members.import.unconfirmed_hint', {
            defaultValue: 'Check your connection and look at Members before you try again.',
          }),
        })
        return
      }
      const paymentMessage = censusGrowthPaymentErrorMessage(t, error)
      const inProgress = apiErrorDetails(error)?.code === ErrorCode.ImportInProgress
      toast({
        type: 'error',
        title: t('members.import.failed', { defaultValue: 'The import couldn’t start' }),
        description: inProgress
          ? importInProgressMessage(t)
          : (paymentMessage ?? (error instanceof Error ? error.message : undefined)),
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
    else if (next === 'new_members' && submitted) navigate(membersImportPath(submitted.importId))
    else if (next === 'review') navigate(membersReviewPath)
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
      duplicatesLeftOut: submitted.duplicatesLeftOut,
    })
  }, [table, submitted, autoTargets, targets])

  // A fix is saved into the row and that row alone is checked again
  const onFix = (row: number, field: MemberFieldId, value: string) => {
    if (!table) return
    const nextEdits = { ...edits, [row]: { ...edits[row], [field]: value } }
    setEdits(nextEdits)
    checkRow(row, toRecords(table, targets, nextEdits, nameOrder))
  }

  // A row whose answer changes what the check said about it waits for the check again, not for its old verdict
  const forgetVerdict = (row: number) =>
    setVerdicts((previous) => {
      if (previous[row] === undefined) return previous
      const next = [...previous]
      delete next[row]
      return next
    })

  // The rows the keep drops change: the check runs again for the rows left in it (see `droppedIds`)
  const onKeep = (groupId: string, row: number | null) => {
    setAnswers((previous) => {
      const keeps = { ...previous.keeps }
      if (row !== null) {
        keeps[groupId] = row
        return { ...previous, keeps }
      }
      // A group settled by elimination left its other rows out: reopening puts them back. A row the admin left out
      // before an explicit keep stays out: reopening only drops the keep.
      const settledByElimination = keeps[groupId] === undefined
      delete keeps[groupId]
      if (!settledByElimination) return { ...previous, keeps }
      const rows = report.duplicates.find((group) => group.id === groupId)?.rows ?? []
      const out = new Set([...previous.out].filter((left) => !rows.includes(left)))
      return { ...previous, keeps, out }
    })
    if (row !== null) forgetVerdict(row)
  }

  const onWithout = (row: number, field: DroppableField, without: boolean) =>
    setAnswers((previous) => {
      const others = (previous.without[row] ?? []).filter((value) => value !== field)
      return { ...previous, without: { ...previous.without, [row]: without ? [...others, field] : others } }
    })

  // Leaving out a group's kept row drops its keep, so putting it back reopens the group
  const onOut = (row: number, out: boolean) => {
    setAnswers((previous) => {
      const next = new Set(previous.out)
      if (out) next.add(row)
      else next.delete(row)
      const keeps = { ...previous.keeps }
      if (out) Object.keys(keeps).forEach((groupId) => keeps[groupId] === row && delete keeps[groupId])
      return { ...previous, keeps, out: next }
    })
    // The one row left in its group is kept by elimination: its verdict waits for the check again
    const duplicate = report.duplicates.find((group) => group.rows.includes(row))
    if (!out || !duplicate) return
    const left = duplicate.rows.filter((member) => member !== row && !answers.out.has(member))
    if (left.length === 1) forgetVerdict(left[0])
  }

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
              <Stepper current={step} finished={step === 'done' && (!submitted || job.completed)} />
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
              labels={{
                labels: memberLabels,
                max: labelsMax,
                newName: labelChoice.newName,
                picked: labelPicked,
                onPickedChange: setLabelPicked,
              }}
              onChange={onTargetsChange}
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
            <CheckStep
              table={table}
              targets={targets}
              records={records}
              report={report}
              plan={plan}
              answers={answers}
              hasKey={hasKey}
              hasUncompared={hasUncompared}
              checking={checking}
              checkError={checkError}
              onRetry={() => void runCheck()}
              onKeep={onKeep}
              onWithout={onWithout}
              onOut={onOut}
              onFix={onFix}
              onBack={goToMatch}
              onCancel={() => navigate(membersListPath)}
              onSubmit={() => void submit()}
              submitting={importMembers.isPending || isSubmitting}
              labelsBox={
                labelsData && (
                  <LabelsBox
                    labels={memberLabels}
                    max={labelsMax}
                    choice={labelChoice}
                    onChange={setLabelChoice}
                    plan={labelPlan}
                  />
                )
              }
              labelsBlocked={labelsBlocked}
              labelled={labelledUnchanged}
              uncomparedUnchanged={uncomparedUnchanged}
              refreshing={refreshing}
            />
          </>
        )}
        {step === 'done' && table && submitted && (
          <DoneStep
            jobId={submitted.jobId}
            importId={submitted.importId}
            table={table}
            targets={targets}
            records={records}
            sourceRows={submitted.sourceRows}
            dropped={submitted.dropped}
            notImported={submitted.notImported}
            labelNames={submitted.labelNames}
            createdLabels={submitted.createdLabels}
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

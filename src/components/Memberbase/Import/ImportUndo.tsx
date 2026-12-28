import { Alert, Button, Flex, Icon, Text } from '@chakra-ui/react'
import { useEffect, useState } from 'react'
import type { TFunction } from 'i18next'
import { Trans, useTranslation } from 'react-i18next'
import { SupportLink } from '~components/Layout/SupportLink'
import { useToast } from '~components/Toast'
import { Footnote } from '~components/ui/Footnote'
import { type ImportRecord, useImportRecord } from '~queries/member-imports'
import { ResetIcon } from '~theme/icons'
import { KeptMembers, useKeptMemberNames } from './keptMembers'
import { RevertRefusalMessage, RevertUnconfirmedMessage, UndoImportDialog } from './UndoImportDialog'
import { type RevertState, useRevertJob } from './useRevertJob'

/** How often the undo window is checked against the clock, so the undo line goes once it has passed */
const UNDO_CHECK_MS = 60_000

type ImportUndoProps = {
  /** The import's record: without it, only an undo's outcome can show */
  record?: ImportRecord
  undo: ReturnType<typeof useRevertJob>
  /** The import put labels on members, from the request or from a column: the undo takes them off */
  hadLabels: boolean
  /** The end of the undo window from `useUndoableUntil`: a caller that has it passes it, so the clock runs once */
  undoableUntil?: string | null
  /** `header` puts the sentence and the button at the end of a page header, `line` under the content */
  layout?: 'line' | 'header'
}

type ImportUndoLineProps = Omit<ImportUndoProps, 'undoableUntil'> & { undoableUntil: string | null }

/**
 * The time the undo window closes, while the undo can still be offered: a refusal that says it has closed, or a record
 * that is not completed, ends it.
 */
export const useUndoableUntil = (record: ImportRecord | undefined, undo: ImportUndoProps['undo']) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), UNDO_CHECK_MS)
    return () => clearInterval(timer)
  }, [])
  // Only a record that completed can be undone, and only until its window closes or a refusal says it has
  const revertibleUntil = record?.status === 'completed' ? record.revertibleUntil : null
  const undoClosed =
    undo.state.status === 'refused' &&
    (undo.state.refusal.kind === 'pastWindow' || undo.state.refusal.kind === 'notRevertible')
  return !undoClosed && revertibleUntil && now < Date.parse(revertibleUntil) ? revertibleUntil : null
}

const ImportUndoLine = ({ record, undo, hadLabels, undoableUntil, layout = 'line' }: ImportUndoLineProps) => {
  const { t, i18n } = useTranslation()
  const [undoOpen, setUndoOpen] = useState(false)
  // The dialog closes once the undo has an outcome: a refusal or a failure is shown in place, and a retry reopens it
  const undoStatus = undo.state.status
  useEffect(() => {
    if (undoStatus !== 'idle' && undoStatus !== 'pending') setUndoOpen(false)
  }, [undoStatus])

  const undoFailure = () => {
    switch (undo.state.status) {
      case 'refused':
        return (
          <Alert.Root status='error' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {t('members.import.undo.not_undone', { defaultValue: 'The import was not undone. Nothing changed.' })}
              </Alert.Title>
              <Alert.Description>
                <RevertRefusalMessage refusal={undo.state.refusal} />
              </Alert.Description>
            </Alert.Content>
            {undo.state.canRetry && (
              <Button size='sm' variant='outline' onClick={undo.start}>
                {t('common.retry', { defaultValue: 'Try again' })}
              </Button>
            )}
          </Alert.Root>
        )
      case 'failed':
        return (
          <Alert.Root status='error' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {t('members.import.undo.failed', { defaultValue: 'The import could not be undone.' })}
              </Alert.Title>
              {!undo.state.canRetry && (
                <Alert.Description>
                  {t('members.import.undo.failed_no_retry', {
                    defaultValue: 'Reload the page to see its current state.',
                  })}
                </Alert.Description>
              )}
            </Alert.Content>
            {undo.state.canRetry && (
              <Button size='sm' variant='outline' onClick={undo.start}>
                {t('common.retry', { defaultValue: 'Try again' })}
              </Button>
            )}
          </Alert.Root>
        )
      case 'expired':
        return (
          <Alert.Root status='error' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {t('members.import.undo.failed', { defaultValue: 'The import could not be undone.' })}
              </Alert.Title>
              <Alert.Description>
                <Trans
                  i18nKey='members.import.undo.expired'
                  defaults='It can no longer be undone: the time to try again has passed. Write to us from <support>Support</support>.'
                  components={{ support: <SupportLink variant='inline' /> }}
                />
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )
      case 'unconfirmed':
        return (
          <Alert.Root status='warning' layout='compact' role='alert'>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                <RevertUnconfirmedMessage />
              </Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )
      default:
        return null
    }
  }

  const when = undoableUntil
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'long', timeStyle: 'short' }).format(
        new Date(undoableUntil)
      )
    : null
  const undoButton = (
    <Button size='sm' variant='outline' onClick={() => setUndoOpen(true)}>
      <Icon as={ResetIcon} />
      {t('members.import.undo.open', { defaultValue: 'Undo this import' })}
    </Button>
  )
  const dialog = record && (
    <UndoImportDialog
      // A retry from the alert has no confirmation: its pending run shows here
      open={undoOpen || undo.state.status === 'pending'}
      onOpenChange={({ open }) => setUndoOpen(open)}
      record={record}
      hadLabels={hadLabels}
      pending={undo.state.status === 'pending'}
      onConfirm={undo.start}
    />
  )

  if (layout === 'header')
    return (
      <Flex direction='column' align={{ base: 'flex-start', md: 'flex-end' }} gap='2' textAlign={{ md: 'end' }}>
        {undoFailure()}
        {when && (
          <>
            <Text textStyle='body-sm' color='fg.subtle'>
              {t('members.import.undo.until', { when, defaultValue: 'It can be undone until {{when}}.' })}
            </Text>
            {undoButton}
          </>
        )}
        {dialog}
      </Flex>
    )

  return (
    <>
      {undoFailure()}

      {when && (
        <Footnote display='flex' alignItems='center' justifyContent='space-between' gap='3' flexWrap='wrap' pt='4'>
          <Text>
            {t('members.import.undo.line', { when, defaultValue: 'Wrong file? You can undo it until {{when}}.' })}
          </Text>
          {undoButton}
        </Footnote>
      )}

      {dialog}
    </>
  )
}

/** Runs the undo window's clock for a caller that does not have the window's end yet. */
const ImportUndoClocked = (props: Omit<ImportUndoProps, 'undoableUntil'>) => (
  <ImportUndoLine {...props} undoableUntil={useUndoableUntil(props.record, props.undo)} />
)

const CENSUS_PARTIAL = 'Some censuses could not be updated. Check your censuses.'
const UNKNOWN_UNDONE = 'The import was undone, but we couldn’t check whether every member was. Check your members.'

type UndoneState = Extract<RevertState, { status: 'done' }>

/**
 * The title of a finished undo. A clean "Import undone" is said only when the finished job was read and had no errors,
 * so every other outcome names what was left as it is.
 */
export const undoneTitle = (t: TFunction, undone: UndoneState) => {
  if (undone.otherErrors)
    return t('members.import.undone.partial_announce', {
      defaultValue: 'Import undone, but some censuses could not be updated.',
    })
  if (undone.keptMembers)
    return t('members.import.undone.kept_announce', { defaultValue: 'Import undone, except for some members.' })
  if (undone.unknown) return t('members.import.undone.unknown', { defaultValue: UNKNOWN_UNDONE })
  return t('members.import.undone.announce', { defaultValue: 'Import undone.' })
}

/** What a finished undo left as it is, or could not check, for the page that shows the undo. */
export const UndoneNotes = ({ undone }: { undone: UndoneState }) => {
  const { t } = useTranslation()
  const kept = undone.keptMembers ?? []
  const keptNames = useKeptMemberNames(kept)
  if (undone.unknown)
    return <Text color='fg.muted'>{t('members.import.undone.unknown', { defaultValue: UNKNOWN_UNDONE })}</Text>
  return (
    <>
      {kept.length > 0 && (
        <Text color='fg.muted'>
          <KeptMembers count={kept.length} names={keptNames} />
        </Text>
      )}
      {undone.otherErrors && (
        <Text color='fg.muted'>{t('members.import.undone.census_partial', { defaultValue: CENSUS_PARTIAL })}</Text>
      )}
    </>
  )
}

/** The undo of an import: its line while the window is open, the dialog that asks, and an undo that was not done. */
export const ImportUndo = ({ undoableUntil, ...props }: ImportUndoProps) =>
  undoableUntil === undefined ? (
    <ImportUndoClocked {...props} />
  ) : (
    <ImportUndoLine {...props} undoableUntil={undoableUntil} />
  )

type ImportViewUndoProps = {
  importId: string
  /** The undo is done: the members list leaves the import's view */
  onDone: () => void
}

/** The undo on the members list of an import, for as long as its window is open. */
export const ImportViewUndo = ({ importId, onDone }: ImportViewUndoProps) => {
  const { t } = useTranslation()
  const toast = useToast()
  const record = useImportRecord(importId)
  const undo = useRevertJob(importId)
  const undoStatus = undo.state.status
  // An undo that kept members or left a census unsized is not a clean success: the toast says so, and stays until closed
  const undone = undo.state.status === 'done' ? undo.state : undefined
  const undoKept = undone?.keptMembers ?? []
  const undoKeptNames = useKeptMemberNames(undoKept)
  // Keyed on the status alone: the toast and onDone are new on every render, so listing them would repeat the toast
  // for as long as the undo stays done
  useEffect(() => {
    if (undoStatus !== 'done') return
    if (undone?.keptMembers || undone?.otherErrors || undone?.unknown) {
      toast({
        title: undoneTitle(t, undone),
        description: !undone.unknown && (
          <>
            {undoKept.length > 0 && <KeptMembers count={undoKept.length} names={undoKeptNames} />}
            {undoKept.length > 0 && undone.otherErrors && ' '}
            {undone.otherErrors && t('members.import.undone.census_partial', { defaultValue: CENSUS_PARTIAL })}
          </>
        ),
        type: 'warning',
        duration: null,
        isClosable: true,
      })
    } else {
      toast({ title: t('members.import.undone.announce', { defaultValue: 'Import undone.' }), type: 'success' })
    }
    onDone()
  }, [undoStatus])
  const undoableUntil = useUndoableUntil(record.data, undo)
  const hasOutcome =
    undoStatus === 'refused' || undoStatus === 'failed' || undoStatus === 'expired' || undoStatus === 'unconfirmed'
  const inFlow = !!undoableUntil || hasOutcome
  // The record lists only the request's labels; a labels column's are stored per member, so any matched
  // member may have gained one (a label-only row counts as unchanged)
  const hadLabels =
    (record.data?.labels.length ?? 0) > 0 || (record.data?.updated ?? 0) + (record.data?.unchanged ?? 0) > 0
  // A pending undo keeps its dialog after the record turns `reverting`
  if (!inFlow && undoStatus !== 'pending') return null

  return (
    <ImportUndo record={record.data} undo={undo} hadLabels={hadLabels} undoableUntil={undoableUntil} layout='header' />
  )
}

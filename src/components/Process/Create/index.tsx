import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  FieldRoot as FormControl,
  FieldErrorText as FormErrorMessage,
  HStack,
  Icon,
  IconButton,
  Input,
  Link,
  Spacer,
  VStack,
} from '@chakra-ui/react'
import { MutationObserver, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { organizationQueryKeys, useOrganization } from '@vocdoni/react-components'
import { VocdoniApiError } from '@vocdoni/api-client'
import type { CensusSpec, Choice, CreateVotingProcessRequest, VotingProcessQuestionRequest } from '@vocdoni/api-types'
import { addDays } from 'date-fns'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Controller, FormProvider, useForm, useFormContext } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { ResetIcon, SettingsIcon } from '~theme/icons'
import {
  createPath,
  generatePath,
  Link as RouterLink,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
  type Location,
} from 'react-router'
import { useAnalytics } from '~components/AnalyticsProvider'
import { apiErrorDetails, ErrorCode } from '~components/Auth/api'
import { PageLoader } from '~components/ui/Loader'
import { StatusBadge } from '~components/ui/StatusBadge'
import { useApiClient } from '~src/providers/ApiClientProvider'
import { DashboardContents } from '~components/Dashboard/Contents'
import { draftSavePaymentErrorMessage, paymentErrorToastOptions } from '~components/Pricing/payment-errors'
import type { PublishFlowStart } from '~components/Pricing/ProcessCheckout'
import { ProcessQuoteAlert } from '~components/Pricing/ProcessPrice'
import { SidebarVisibilityProvider, useSidebarVisibility } from '~components/Dashboard/SidebarContext'
import Editor from '~components/Editor'
import { ConfirmDialog } from '~components/ui/ConfirmDialog'
import { useToast } from '~components/Toast'
import { useAppEnv } from '~src/app-env'
import type { CreateVotingProcessRequestWithMode } from '~src/types/voting-process'
import { MaxDraftsPerOrg } from '~constants'
import { useInvalidateVotes } from '~queries/votes'
import { QueryKeys } from '~queries/keys'
import { clearPendingCheckout, readPendingCheckout } from '~queries/process-checkout'
import { isQuoteOnly, useProcessPrice } from '~queries/process-price'
import { useWalletAccess } from '~queries/wallet'
import { Routes } from '~routes'
import { AnalyticsEvents } from '~utils/analytics'
import { voterLayoutMetadata } from '~utils/voter-layout'
import { voterResultsMetadata } from '~utils/voter-results'
import { LiveStreamingInput } from './LiveStreamingInput'
import { getStoredDraftId, useStoredDraftId } from './draft-storage'
import { Questions } from './MainContent'
import { CreateSidebar } from './Sidebar'
import { defaultProcessValues, Option, parseFormDateTime, Process, SelectorTypes } from './common'
import { votingProcessToForm } from './draft-mapping'
import { buildCensusSpec } from './census-spec'
import { useCensusSetupToast } from './useCensusSetupToast'
import { PublishDialog } from './PublishReview/PublishDialog'
import { focusSetting } from './PublishReview/focus-setting'
import type { PublishEditTarget } from './PublishReview/summary-facts'
import { useOpenVoterAuthDialog, VoterAuthDialogProvider } from './VoterAuthentication/VoterAuthDialogContext'

export { buildCensusSpec }

type ConfirmOnNavigateOptions = {
  isDirty: boolean
  isSubmitting?: boolean
  onOpen: () => void
  onClose: () => void
}

type LeaveConfirmationModalProps = {
  isOpen: boolean
  onCancel: () => void
  onSaveAndLeave: () => void
  onLeave: () => void
  onResetSamePath: () => void
  isSamePath: boolean
}

type UpdateProcessRequest = {
  processId: string
  body: CreateVotingProcessRequest
}

/**
 * The draft limit is reported by the SaaS API either through the app's own
 * `api()` wrapper or through the integrator-sdk client, depending on the call.
 */
const isDraftLimitError = (error: unknown) => apiErrorDetails(error)?.code === ErrorCode.DraftLimitReached

/** A failure the next save may get past: no API answer, a server error, or a rate limit. */
const isTransientDraftError = (error: unknown) =>
  !(error instanceof VocdoniApiError) || error.status >= 500 || error.status === 429

const saveTimeoutMs = 30000

/** Every draft write (auto-save, manual save, publish) runs under this key, for whoever shows the saving state. */
const draftSaveMutationKey = ['draft', 'save'] as const

const draftQueryKey = (draftId?: string | null) => ['draft', draftId] as const

/** Whether a draft write is running. Read it in the component that shows it, not in the form root. */
const useIsSavingDraft = () => useIsMutating({ mutationKey: draftSaveMutationKey }) > 0

export const useConfirmOnNavigate = ({ isDirty, isSubmitting, onOpen, onClose }: ConfirmOnNavigateOptions) => {
  const [snoozeUntil, setSnoozeUntil] = useState<number | null>(null)
  const isSnoozed = snoozeUntil !== null && Date.now() < snoozeUntil

  const shouldBlock = isDirty && !isSubmitting && !isSnoozed
  const blocker = useBlocker(shouldBlock)

  const isOpenRef = useRef(false)
  const isProceedingRef = useRef(false)

  const navigate = useNavigate()
  const { pathname: currentPath } = useLocation()
  const nextPath = blocker.location ? createPath(blocker.location) : null
  const isSamePath = nextPath === null || nextPath === currentPath

  // A "Save and leave" click awaits its draft write; an auto-save landing meanwhile
  // snoozes the blocker and the effect below resets the pending navigation. The refs
  // let `proceed` re-issue that destination and act on the live blocker, not a stale one.
  const pendingLocationRef = useRef<Location | null>(null)
  const blockedFromRef = useRef<string | null>(null)
  const blockerRef = useRef(blocker)
  const currentPathRef = useRef(currentPath)
  useEffect(() => {
    blockerRef.current = blocker
    currentPathRef.current = currentPath
  }, [blocker, currentPath])

  useEffect(() => {
    if (!shouldBlock) {
      if (isOpenRef.current) {
        isOpenRef.current = false
        onClose()
      }
      if (blocker.state === 'blocked') {
        blocker.reset()
      }
      return
    }

    if (blocker.state === 'blocked' && blocker.location) {
      pendingLocationRef.current = blocker.location
      blockedFromRef.current = currentPath
    }

    if (blocker.state === 'blocked' && !isOpenRef.current && !isProceedingRef.current) {
      isOpenRef.current = true
      onOpen()
    }

    if (blocker.state === 'unblocked' && isOpenRef.current) {
      isOpenRef.current = false
      onClose()
    }
  }, [blocker.state, shouldBlock, currentPath, onOpen, onClose])

  // Reset snooze when time is up
  useEffect(() => {
    if (snoozeUntil === null) return

    const msLeft = Math.max(0, snoozeUntil - Date.now())
    const id = setTimeout(() => setSnoozeUntil(null), msLeft)
    return () => clearTimeout(id)
  }, [snoozeUntil])

  const closeAll = () => {
    isProceedingRef.current = false
    isOpenRef.current = false
    onClose()
  }

  // `reset`/`proceed` are `undefined` outside the `blocked` state, and the dialog can
  // still close after an autosave snoozed the blocker. Optional calls make that late
  // call a no-op instead of a TypeError surfacing as an "Error deleting draft" toast.
  const cancel = () => {
    closeAll()
    blockerRef.current.reset?.()
  }

  // Returns whether the pending navigation was actually released, so callers
  // that destroy state on the way out (see `discardAndLeave`) can tell a real
  // departure from a late no-op call that leaves the user on the page.
  const proceed = () => {
    isProceedingRef.current = true
    closeAll()
    // Pin the live blocker: the deferred reset below must act on the object
    // that was released, not on whatever the router hands out later.
    const current = blockerRef.current
    let left = typeof current.proceed === 'function'
    current.proceed?.()

    // Nothing was released (the auto-save race above): re-issue the destination the
    // user picked, unless they navigated elsewhere themselves in the meantime or it
    // is the current path already.
    const pending = pendingLocationRef.current
    const pendingPath = pending ? createPath(pending) : null
    if (
      !left &&
      pendingPath &&
      blockedFromRef.current === currentPathRef.current &&
      pendingPath !== currentPathRef.current
    ) {
      navigate(pendingPath, { state: pending.state })
      left = true
    }

    setTimeout(() => {
      isProceedingRef.current = false
      current.reset?.()
    }, 0)

    return left
  }

  const resetSamePath = (cb?: () => void) => {
    cb?.()
    cancel()
  }

  const saveCooldown = useCallback((ms: number) => {
    setSnoozeUntil(Date.now() + Math.max(0, ms))
  }, [])

  return { isSamePath, cancel, proceed, resetSamePath, saveCooldown }
}

const useSafeReset = (externalReset?) => {
  const { groupId } = useParams()
  let contextReset

  try {
    contextReset = useFormContext().reset
  } catch (err) {
    // If useFormContext fails, it means we are not in a FormProvider context so we use the external reset
  }

  return useCallback(() => {
    const resetFn = externalReset ?? contextReset

    if (!resetFn) return

    resetFn({
      ...defaultProcessValues,
      groupId: groupId ?? '',
    })
  }, [externalReset, contextReset, groupId])
}

export const useFormDraftSaver = (
  isDirty: boolean,
  getValues: () => any,
  draftId: string | null,
  storeDraftId: (id: string | null) => void,
  saveCooldown?: (ms: number) => void
) => {
  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting } = useAppEnv()
  const { client } = useApiClient()
  const queryClient = useQueryClient()
  const formToVotingProcessRequest = useFormToVotingProcessRequest()
  const { organization } = useOrganization()
  const skipNextSaveRef = useRef(false)
  const [draftLimitReached, setDraftLimitReached] = useState(false)
  // The draft this form created itself: it already holds its values, so they are never read back into it
  const [createdDraftId, setCreatedDraftId] = useState<string | null>(null)
  const { t } = useTranslation()
  const toast = useToast()
  // Read through a ref: useToast returns a new function every render, which would recreate
  // saveDraft and restart the auto-save effects that depend on it.
  const notifyRef = useRef({ t, toast })
  notifyRef.current = { t, toast }
  // Auto-save otherwise fails silently; a draft locked by its payment would keep refusing every
  // edit, so it is explained once, until a save goes through again.
  const paymentLockNotifiedRef = useRef(false)
  // Saving a draft replaces its whole question set server-side (the API deletes
  // the stored questions and inserts the ones it receives), so two writes in
  // flight at once can interleave and leave a duplicated question behind. Every
  // write goes through this queue, one at a time.
  const pendingWriteRef = useRef<Promise<unknown> | null>(null)
  // The id the next write must target, tracked outside React state so a write
  // queued before a re-render still updates the draft its predecessor created
  // instead of creating a second one.
  const draftIdRef = useRef(draftId)
  // The draft whose content the form holds: one read into it, or the one it created. `draftIdRef` alone
  // can name a draft still loading, or one the form was just reset from: a clean form is never written there.
  const loadedDraftIdRef = useRef<string | null>(null)
  // A draft opened here is written once more by the next auto-save, without being dirty: the backend
  // rebuilds its census and price only on a save. Keyed by id, so it never writes onto another draft.
  const resaveDraftIdRef = useRef<string | null>(null)
  // The stored draft differs from the form's baseline: an auto-save, save-and-leave or publish wrote the
  // form without rebaselining it. A revert to the baseline must still be written, and a tab closed meanwhile prompts.
  const staleBaselineDraftIdRef = useRef<string | null>(null)
  const markDraftLoaded = useCallback((id: string, resave = false) => {
    loadedDraftIdRef.current = id
    // A freshly loaded draft matches the form's baseline
    staleBaselineDraftIdRef.current = null
    if (resave) resaveDraftIdRef.current = id
  }, [])
  const markBaselineStale = useCallback((id: string) => {
    staleBaselineDraftIdRef.current = id
  }, [])
  // Called as the form is emptied (reset, discarded): `draftIdRef` only follows on the next render
  const forgetLoadedDraft = useCallback(() => {
    loadedDraftIdRef.current = null
    resaveDraftIdRef.current = null
    staleBaselineDraftIdRef.current = null
  }, [])
  const isDraftLoaded = useCallback((id: string) => loadedDraftIdRef.current === id, [])

  useEffect(() => {
    draftIdRef.current = draftId
  }, [draftId])

  // Once the form moves off the draft it created (reset, discarded), coming back to it reads it like any other
  useEffect(() => {
    if (createdDraftId && draftId !== createdDraftId) setCreatedDraftId(null)
  }, [draftId, createdDraftId])

  // Writes run without a useMutation hook, whose state changes would re-render the whole form on every save;
  // the Save button reads the saving state itself (useIsSavingDraft).
  const runDraftWrite = useCallback(
    <TData, TVariables>(mutationFn: (variables: TVariables) => Promise<TData>, variables: TVariables) => {
      const observer = new MutationObserver<TData, Error, TVariables>(queryClient, {
        mutationKey: draftSaveMutationKey,
        mutationFn,
      })
      // Detach once settled, or the mutation and the body it holds are never collected
      return observer.mutate(variables).finally(() => observer.reset())
    },
    [queryClient]
  )

  const createDraft = useCallback(
    (body: CreateVotingProcessRequest) =>
      runDraftWrite(async (request: CreateVotingProcessRequest) => {
        const id = await client.elections.create(request)
        // The votes list lives under its own key: a new draft must show in it at once
        void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll })
        return id
      }, body),
    [client, queryClient, runDraftWrite]
  )

  const updateDraft = useCallback(
    (variables: UpdateProcessRequest) =>
      runDraftWrite(async ({ processId, body }: UpdateProcessRequest) => {
        // The PUT replaces the draft's add-ons, and an integrator can set them through the API while
        // the wizard is open: read the draft's current ones, rather than a copy from when it loaded.
        const { addOns } = await client.elections.get(processId)
        await client.elections.update(processId, { ...body, addOns })
        // Every save re-prices the draft, even one that only touched its texts: the backend rebuilds
        // its census from the group each time, and the group may have changed since the last save.
        // Not awaited: it would hold the save, and every write queued behind it, until the price is read again.
        void queryClient.invalidateQueries({ queryKey: QueryKeys.process.price(processId) })
        void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.votesAll })
      }, variables),
    [client, queryClient, runDraftWrite]
  )

  const skipSave = (skip) => {
    skipNextSaveRef.current = skip
  }

  const enqueueWrite = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const run = (pendingWriteRef.current ?? Promise.resolve()).then(write, write)
    const settled = run.then(
      () => undefined,
      () => undefined
    )
    pendingWriteRef.current = settled
    void settled.then(() => {
      if (pendingWriteRef.current === settled) pendingWriteRef.current = null
    })
    return run
  }, [])

  // The single write path for a draft, used by both auto-save and publish.
  // Create-vs-update is decided *inside* the queued callback, against the ref:
  // deciding it in a render closure means a write queued while a previous
  // `createProcess` is still in flight sees a stale null id and creates a
  // second process, orphaning the first. `getBody` is called when the write
  // runs, not when it is queued, so a save that waited its turn still sends
  // the latest form. Resolves with the draft id the write landed on.
  const writeDraft = useCallback(
    (getBody: () => CreateVotingProcessRequest) =>
      enqueueWrite(async () => {
        const body = getBody()
        const landedId = draftIdRef.current
        if (landedId) {
          await updateDraft({ processId: landedId, body })
          return landedId
        }
        const draftProcessId = await createDraft(body)
        // Record the new id before returning: a publish that fails after this
        // point must keep updating this draft instead of leaking another one.
        draftIdRef.current = draftProcessId
        loadedDraftIdRef.current = draftProcessId
        // The form already holds this draft: seed its query instead of reading it back, which wrote the
        // values of this save over whatever was typed while it ran (#1890). A copy, as RHF mutates its values.
        queryClient.setQueryData(draftQueryKey(draftProcessId), structuredClone(getValues()))
        setCreatedDraftId(draftProcessId)
        storeDraftId(draftProcessId)
        return draftProcessId
      }),
    [enqueueWrite, updateDraft, createDraft, queryClient, getValues, storeDraftId]
  )

  const saveDraft = useCallback(
    async (isAutoSave = true, onSaved?: (sent: Process) => void) => {
      if (skipNextSaveRef.current) return 'skipped'
      const openDraftId = draftIdRef.current
      const holdsOpenDraft = !!openDraftId && loadedDraftIdRef.current === openDraftId
      const resaveRequested = holdsOpenDraft && resaveDraftIdRef.current === openDraftId
      const resave = resaveRequested || (holdsOpenDraft && staleBaselineDraftIdRef.current === openDraftId)
      // A clean form is still written onto the draft it holds when the user asked for it, or it was just opened
      if (!isDirty && !(holdsOpenDraft && (!isAutoSave || resave))) return 'skipped'
      // A draft can't be created without its owner org: wait for the address to resolve
      // instead of firing a request the API would reject.
      if (!organization?.address) return 'skipped'
      // Prevent repeated auto-save attempts once the draft limit is reached
      if (isAutoSave && draftLimitReached) return 'limit-reached'
      // Auto-saves fire on every blur: queueing one behind another only sends
      // the same values twice, and the interval picks up whatever changed
      // while a write was running.
      if (isAutoSave && pendingWriteRef.current) return 'skipped'

      try {
        // Taken once per save: the catch gives it back only after a transient failure (network, 5xx, 429)
        resaveDraftIdRef.current = null
        // Before the write lands, so an edit reverted while it runs already counts as pending
        if (isDirty && !onSaved && holdsOpenDraft) staleBaselineDraftIdRef.current = openDraftId
        // A draft is an unpublished process, so it is saved through the same
        // structured create/update requests the publish step uses. The values
        // are read when the write runs, not when it is queued, so a save that
        // waited for its turn still sends the latest form.
        const sent: { form?: Process } = {}
        const writtenId = await writeDraft(() => {
          const form = getValues()
          // What this write really sends; a copy, as RHF mutates its values
          sent.form = structuredClone(form)
          return formToVotingProcessRequest(form, buildCensusSpec(form, disableAnonymousVoting))
        })
        // A clean form has no leave prompt to snooze
        if (isDirty) saveCooldown?.(saveTimeoutMs)
        // A rebaselined or clean write leaves the stored draft matching the form
        const rebaselined = !!onSaved && !!sent.form && draftIdRef.current === writtenId
        if (rebaselined || !isDirty) {
          if (staleBaselineDraftIdRef.current === writtenId) staleBaselineDraftIdRef.current = null
        } else if (!onSaved && loadedDraftIdRef.current === writtenId) {
          staleBaselineDraftIdRef.current = writtenId
        }
        setDraftLimitReached(false)
        paymentLockNotifiedRef.current = false
        // Not when the form has moved to another draft (or none) while the write ran: the rebaseline is for this one
        if (sent.form && draftIdRef.current === writtenId) onSaved?.(sent.form)
        return 'saved'
      } catch (e) {
        const retryable = !draftSavePaymentErrorMessage(notifyRef.current.t, e) && isTransientDraftError(e)
        if (retryable) {
          if (resaveRequested && loadedDraftIdRef.current === openDraftId) resaveDraftIdRef.current = openDraftId
        } else if (!isDirty && staleBaselineDraftIdRef.current === openDraftId) {
          // A refusal would repeat on every blur, and a clean form has nothing else to write
          staleBaselineDraftIdRef.current = null
        }
        // Check if it's a draft limit error
        if (isDraftLimitError(e)) {
          setDraftLimitReached(true)
          // Silently fail for auto-save, throw for manual save
          if (isAutoSave) {
            return 'limit-reached'
          }
          throw e
        }
        // For other errors, only log in auto-save mode
        if (isAutoSave) {
          console.error('Failed to save draft:', e)
          const { t, toast } = notifyRef.current
          const paymentMessage = draftSavePaymentErrorMessage(t, e)
          if (paymentMessage && !paymentLockNotifiedRef.current) {
            paymentLockNotifiedRef.current = true
            toast({
              title: t('process.create.save_draft_error.title', { defaultValue: 'Error saving draft' }),
              description: paymentMessage,
              type: 'error',
              ...paymentErrorToastOptions,
            })
          }
          return 'error'
        }
        throw e
      }
    },
    [
      isDirty,
      draftLimitReached,
      organization?.address,
      getValues,
      writeDraft,
      formToVotingProcessRequest,
      disableAnonymousVoting,
      saveCooldown,
    ]
  )

  // Read through refs so re-renders (or dirty-state toggles) never tear down the
  // 30s auto-save interval or window listeners and reset the countdown.
  const saveDraftRef = useRef(saveDraft)
  saveDraftRef.current = saveDraft
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      saveDraftRef.current(true)
      // Not while the publish dialog holds the draft: its payment may redirect to the bank
      const revertPending =
        !skipNextSaveRef.current && !!draftIdRef.current && staleBaselineDraftIdRef.current === draftIdRef.current
      if (!isDirtyRef.current && !revertPending) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  // Leaving inside the app without a blur (the browser's Back button) still writes a pending revert
  useEffect(
    () => () => {
      if (!isDirtyRef.current && staleBaselineDraftIdRef.current) void saveDraftRef.current(true)
    },
    []
  )

  useEffect(() => {
    const handleFocusOut = () => {
      saveDraftRef.current(true)
    }
    window.addEventListener('focusout', handleFocusOut)
    return () => window.removeEventListener('focusout', handleFocusOut)
  }, [])

  useEffect(() => {
    const id = setInterval(() => {
      saveDraftRef.current(true)
    }, saveTimeoutMs)
    return () => clearInterval(id)
  }, [])

  // Publishing turns the draft into a process, so the stored pointer must be
  // dropped: a later "delete draft" following it would delete the vote we just
  // published. Only when it actually points at *this* draft though — publishing
  // one opened straight from the drafts list (`?draftId=`) must not forget an
  // unrelated resumable draft. Reads storage rather than the `draftId` prop:
  // on the create path the id is stored inside the write queue, after the
  // caller's render closure was captured, so the prop is stale (null) here.
  const clearPublishedDraftId = useCallback(
    (processId: string) => {
      if (getStoredDraftId(organization?.address) === processId) {
        storeDraftId(null)
      }
    },
    [organization?.address, storeDraftId]
  )

  return {
    saveDraft,
    skipSave,
    draftLimitReached,
    writeDraft,
    clearPublishedDraftId,
    createdDraftId,
    markDraftLoaded,
    forgetLoadedDraft,
    isDraftLoaded,
    markBaselineStale,
  }
}

// Its own component, so the saving state re-renders this button rather than the whole form
const SaveDraftButton = ({ onClick, disabled }: { onClick: () => void; disabled: boolean }) => {
  const isSaving = useIsSavingDraft()

  return (
    <Button type='button' variant='outline' onClick={onClick} loading={isSaving} disabled={disabled}>
      <Trans i18nKey='process.create.action.save_draft'>Save</Trans>
    </Button>
  )
}

const LeaveConfirmationModal = ({
  isOpen,
  onCancel,
  onLeave,
  onResetSamePath,
  onSaveAndLeave,
  isSamePath,
}: LeaveConfirmationModalProps) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      layout='inline'
      separateCancel
      title={t('process.create.leave_confirmation.title', { defaultValue: 'Unsaved Changes' })}
      description={
        isSamePath
          ? t('process.create.leave_confirmation.reset_message', {
              defaultValue: 'This will reset the form. Do you want to continue?',
            })
          : t('process.create.leave_confirmation.message', {
              defaultValue: 'You have unsaved changes. Are you sure you want to leave?',
            })
      }
      open={isOpen}
      onOpenChange={({ open }) => (!open ? onCancel() : undefined)}
      cancelText={t('process.create.leave_confirmation.cancel', { defaultValue: 'Cancel' })}
      confirmText={
        isSamePath
          ? t('process.create.leave_confirmation.reset', { defaultValue: 'Reset' })
          : t('process.create.leave_confirmation.leave', { defaultValue: 'Leave without saving' })
      }
      onConfirm={isSamePath ? () => onResetSamePath() : onLeave}
      extraActions={
        !isSamePath && (
          <Button variant='outline' onClick={onSaveAndLeave}>
            {t('process.create.leave_confirmation.save_and_leave', { defaultValue: 'Save and leave' })}
          </Button>
        )
      }
    />
  )
}

export const useCreateProcess = () => {
  const { client } = useApiClient()
  const invalidateVotes = useInvalidateVotes()

  return useMutation<string, Error, CreateVotingProcessRequest>({
    mutationFn: (request) => client.elections.create(request),
    // The votes list lives under its own key: a new draft or vote must show in it at once.
    onSuccess: () => {
      void invalidateVotes()
    },
  })
}

const parseLocalDateTime = (dateStr?: string, timeStr?: string): string | undefined => {
  if (!dateStr || !timeStr) return undefined
  return parseFormDateTime(dateStr, timeStr).toISOString()
}

export const useFormToVotingProcessRequest = () => {
  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting, QUESTION_BY_QUESTION: questionByQuestion } = useAppEnv()
  const { organization } = useOrganization()
  const { t } = useTranslation()
  const orgAddress = organization?.address

  return useCallback(
    (form: Process, censusSpec: CensusSpec): CreateVotingProcessRequestWithMode => {
      // The SAAS API rejects processes without an owner org. Draft saves are skipped and
      // the publish/save buttons are disabled until the address resolves, so reaching this
      // guard means a caller bypassed those checks.
      if (!orgAddress) {
        throw new Error('Organization address is not available yet')
      }

      const parsedStart = form.autoStart ? undefined : parseLocalDateTime(form.startDate, form.startTime)
      const startRef = parsedStart ? new Date(parsedStart) : new Date()
      const endDate =
        form.endDate && form.endTime
          ? parseLocalDateTime(form.endDate, form.endTime)
          : addDays(startRef, 1).toISOString()

      const secretUntilTheEnd = form.resultVisibility === 'hidden'
      // Every question carries whether voters see the results on the voting page, in both voting modes.
      const showVoterResults = !!form.showVoterResults
      // With the flag off a new form writes no layout (voters see it together unless it started paused), and a draft's
      // stored choices survive the save: the PUT replaces everything.
      const layout = questionByQuestion || form.draftLayout ? voterLayoutMetadata(!!form.oneByOne) : {}

      const questions: VotingProcessQuestionRequest[] = form.questions.map((question) => {
        const choices: Choice[] = question.options.map((q: Option, i: number) => ({
          title: { default: q.option },
          value: i,
        }))
        // The blank choice goes last, after the options, so it stays out of the option indexes and limits. One is sent
        // even on a secret multiple choice: the SDK builds the group the backend stores there.
        if (question.blankChoice) {
          choices.push({
            title: {
              default:
                question.blankChoiceTitle || t('process_create.blank_choice.title', { defaultValue: 'Blank vote' }),
            },
            value: question.options.length,
            blank: true,
          })
        }

        const extended: Record<string, unknown> = question.extendedInfo
          ? {
              choices: question.options.map((q, i) => ({ value: i, description: q.description, image: q.image })),
            }
          : {}
        const metadata: Record<string, unknown> = {
          ...extended,
          ...voterResultsMetadata(showVoterResults),
          ...layout,
        }

        if (question.type === SelectorTypes.Multiple) {
          const maxChoices =
            (question.maxNumberOfChoices ?? 0) > 0 ? question.maxNumberOfChoices! : question.options.length
          return {
            title: { default: question.title },
            description: question.description ? { default: question.description } : undefined,
            choices,
            type: 'multichoice',
            // uniqueChoices must stay false on multichoice: the backend derives the
            // dense 0/1 layout (one field per choice) and maps this flag onto the
            // on-chain uniqueValues, which would discard every multi-selection
            // ballot at tally — the API rejects the combination since ballot 1.0.0.
            typeSetup: { maxChoices, minChoices: question.minNumberOfChoices ?? 0, uniqueChoices: false },
            secretUntilTheEnd,
            metadata,
          }
        }

        return {
          title: { default: question.title },
          description: question.description ? { default: question.description } : undefined,
          choices,
          type: 'singlechoice',
          secretUntilTheEnd,
          metadata,
        }
      })

      return {
        orgAddress,
        title: { default: form.title },
        description: form.description ? { default: form.description } : undefined,
        startDate: parsedStart,
        endDate,
        streamUri: form.streamUri || undefined,
        // The backend rejects an anonymous census inside the publish job rather than at the draft,
        // so never let the flag through when the anonymous voting option is not offered.
        census: disableAnonymousVoting ? { ...censusSpec, anonymous: undefined } : censusSpec,
        questions,
        // Sent on create and on every update: the draft PUT replaces everything and an absent `initialStatus`
        // resets it. The flag only hides the switch.
        ...(form.startPaused ? { initialStatus: 'PAUSED' as const } : {}),
      }
    },
    [disableAnonymousVoting, orgAddress, questionByQuestion, t]
  )
}

export const useDraft = (draftId?: string | null, { enabled = true }: { enabled?: boolean } = {}) => {
  const { client } = useApiClient()
  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting } = useAppEnv()

  return useQuery<Process | null, Error>({
    queryKey: draftQueryKey(draftId),
    enabled: enabled && !!draftId,
    queryFn: async () => {
      try {
        const election = await client.elections.get(draftId!)
        // Published since its id was stored (e.g. by its payment): it is no draft any more
        if (election.published) return null
        return votingProcessToForm(election, disableAnonymousVoting)
      } catch (error) {
        // A stale draft id (deleted elsewhere, or left over from the legacy
        // draft store) must not break the wizard: fall back to a blank form.
        if (error instanceof VocdoniApiError && error.status === 404) return null
        throw error
      }
    },
    refetchOnWindowFocus: false,
    // The wizard resumes a draft that a payment may have published meanwhile (see above): always read it on mount
    staleTime: 0,
  })
}

const ProcessCreateView = () => {
  const { t } = useTranslation()
  const toast = useToast()
  const { DISABLE_ANONYMOUS_VOTING: disableAnonymousVoting } = useAppEnv()
  const [formDraftLoaded, setFormDraftLoaded] = useState(false)
  const [nextId, setNextId] = useState('')
  const { groupId, sessionId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const draftId = searchParams.get('draftId')
  const navigate = useNavigate()
  const location = useLocation()
  const { showSidebar, toggleSidebar, openSidebar } = useSidebarVisibility()
  const showCensusSetupToast = useCensusSetupToast()
  const methods = useForm<Process>({
    defaultValues: {
      ...defaultProcessValues,
      groupId,
    },
  })
  const reset = useSafeReset(methods.reset)
  const [isLeaveConfirmationOpen, setLeaveConfirmationOpen] = useState(false)
  const openConfirmationModal = () => setLeaveConfirmationOpen(true)
  const { organization } = useOrganization()
  // Draft ids are stored scoped to the acting organization so switching orgs never
  // resumes (and tries to update) a draft owned by a different org
  const [storedDraftId, storeDraftId] = useStoredDraftId(organization?.address)
  const queryClient = useQueryClient()
  const invalidateVotes = useInvalidateVotes()
  const { isSubmitting, isDirty: isFormDirty } = methods.formState
  // Back from a redirect-based payment (the return route), the draft it was opened for is read from storage
  const returningFromCheckout = sessionId !== undefined
  const [returnDraftId] = useState(() => (returningFromCheckout ? readPendingCheckout() : undefined))
  // A return with nothing stored cannot be placed: it gets a neutral message, never the form
  const returnWithoutDraft = returningFromCheckout && returnDraftId === undefined
  // While the publish dialog is open the draft is not auto-saved, and leaving is not guarded, since a
  // payment may redirect to the bank. `form` is what was saved, for the summary and the post-publish
  // analytics; a return from a payment has none
  const [publishDialog, setPublishDialog] = useState<{
    processId: string
    start: PublishFlowStart
    form: Process | null
  } | null>(() => (returnDraftId ? { processId: returnDraftId, start: { kind: 'return' }, form: null } : null))
  const isDirty = isFormDirty && !publishDialog
  // Where focus goes back when the publish dialog closes
  const publishButtonRef = useRef<HTMLButtonElement>(null)
  const { canTopUp } = useWalletAccess()
  const { trackEvent } = useAnalytics()
  const formToVotingProcessRequest = useFormToVotingProcessRequest()
  const effectiveDraftId = draftId ?? storedDraftId
  // Confirm navigation if form is dirty
  const { isSamePath, cancel, proceed, resetSamePath, saveCooldown } = useConfirmOnNavigate({
    isDirty,
    isSubmitting,
    onOpen: openConfirmationModal,
    onClose: () => setLeaveConfirmationOpen(false),
  })
  const {
    saveDraft,
    skipSave,
    writeDraft,
    clearPublishedDraftId,
    createdDraftId,
    markDraftLoaded,
    forgetLoadedDraft,
    isDraftLoaded,
    markBaselineStale,
  } = useFormDraftSaver(isDirty, methods.getValues, effectiveDraftId, storeDraftId, saveCooldown)
  // Only a draft opened here is read into the form; the one it created itself is already in it
  const isOwnDraft = !!effectiveDraftId && effectiveDraftId === createdDraftId
  const { data: formDraft } = useDraft(effectiveDraftId, { enabled: !isOwnDraft })
  // Above the self-service limit the backend refuses any payment: only a custom quote publishes
  // it, which ProcessQuoteAlert points to, so publishing is not offered.
  const quoteOnly = isQuoteOnly(useProcessPrice(effectiveDraftId).price)

  // The return has been read: the URL moves on to the wizard for its draft, so a reload does not repeat it
  useEffect(() => {
    if (!returningFromCheckout) return
    clearPendingCheckout()
    if (returnDraftId) {
      navigate(
        { pathname: generatePath(Routes.processes.create), search: `?draftId=${returnDraftId}` },
        { replace: true }
      )
    }
  }, [returningFromCheckout, returnDraftId, navigate])

  // A draft id that loads nothing (deleted, or published since, e.g. by its payment) is forgotten,
  // so the form stops saving onto it
  useEffect(() => {
    if (!effectiveDraftId || formDraft !== null) return
    clearPublishedDraftId(effectiveDraftId)
    // The form keeps what it holds, but no longer as a draft to write onto
    forgetLoadedDraft()
    if (draftId === effectiveDraftId) {
      setSearchParams(
        (params) => {
          params.delete('draftId')
          return params
        },
        { replace: true }
      )
    }
  }, [formDraft, effectiveDraftId, draftId, clearPublishedDraftId, forgetLoadedDraft, setSearchParams])

  useEffect(() => {
    setFormDraftLoaded(true)
  }, [])

  // Apply an opened draft. Only then are the editors remounted (`nextId`), to show its texts.
  useEffect(() => {
    if (!formDraft || isOwnDraft) return
    setNextId(Date.now().toString())

    // A draft only stores its group once voter authentication is set up (see
    // buildCensusSpec), so a missing one means "not saved yet", not "none":
    // opening it must not clear a picked group.
    const nextGroupId = groupId || !formDraft.groupId ? methods.getValues('groupId') : formDraft.groupId
    // The baseline is the draft as stored: a group picked meanwhile (the URL's) is an unsaved change
    methods.reset(formDraft)
    if ((nextGroupId ?? '') !== (formDraft.groupId ?? '')) {
      methods.setValue('groupId', nextGroupId, { shouldDirty: true })
    }
    // No re-save while its payment is open in the publish dialog (a return from checkout): that write would be refused
    if (effectiveDraftId) markDraftLoaded(effectiveDraftId, !publishDialog)
  }, [formDraft, isOwnDraft, groupId, methods])

  // "New vote" from an opened draft leaves its content in the form: an unedited one is emptied, so the next
  // edit does not write onto it. A dirty form is kept as it is, typed text is never dropped.
  const previousDraftIdRef = useRef(draftId)
  useEffect(() => {
    const previousDraftId = previousDraftIdRef.current
    previousDraftIdRef.current = draftId
    if (!previousDraftId || draftId || effectiveDraftId || isFormDirty || !isDraftLoaded(previousDraftId)) return
    forgetLoadedDraft()
    reset()
    setNextId(Date.now().toString())
  }, [draftId, effectiveDraftId, isFormDirty, isDraftLoaded, forgetLoadedDraft, reset])

  const resetForm = () => {
    forgetLoadedDraft()
    reset()
    // The description editor only reads its value when it mounts: remount it to show the cleared form
    setNextId(Date.now().toString())
    skipSave(true)
    queueMicrotask(() => {
      navigate(location.pathname, { replace: true })
      storeDraftId(null)
      skipSave(false)
    })
  }

  const showDraftSaveError = (error: unknown) => {
    let description = draftSavePaymentErrorMessage(t, error) ?? (error instanceof Error ? error.message : String(error))

    if (isDraftLimitError(error)) {
      description = t('process.create.limit_reached.message', {
        defaultValue: "You've reached your limit of {{ count }} drafts. To save this draft, delete an existing draft.",
        count: MaxDraftsPerOrg,
      })
    }

    toast({
      title: t('process.create.save_draft_error.title', { defaultValue: 'Error saving draft' }),
      description,
      type: 'error',
      duration: 10000,
    })
  }

  const handleSaveAndLeave = async () => {
    try {
      const result = await saveDraft(false)
      // Only proceed if save was successful
      if (result === 'saved') {
        proceed()
      }
    } catch (error) {
      showDraftSaveError(error)
    }
  }

  // Rebaselines the form on what a manual save sent. Whatever was typed while it ran stays dirty.
  const markSaved = (sent: Process) => {
    // A reset also ends `isSubmitting`: a Publish queued behind this save writes the form itself
    if (methods.formState.isSubmitting) return
    // A group is left out of the census until voter authentication is set up: it stays an unsaved change
    const groupNotSent = !!sent.groupId && !buildCensusSpec(sent, disableAnonymousVoting).groupId
    methods.reset(groupNotSent ? { ...sent, groupId: '' } : sent, {
      keepValues: true,
      keepErrors: true,
      keepIsSubmitted: true,
      keepSubmitCount: true,
      keepTouched: true,
      keepIsSubmitSuccessful: true,
    })
    if (groupNotSent) methods.setValue('groupId', methods.getValues('groupId'), { shouldDirty: true })
  }

  const handleManualSave = async () => {
    try {
      const result = await saveDraft(false, markSaved)
      if (result === 'saved') {
        toast({
          title: t('process.create.save_draft_success', { defaultValue: 'Draft saved' }),
          type: 'success',
          duration: 3000,
        })
      }
    } catch (error) {
      showDraftSaveError(error)
    }
  }

  const discardAndLeave = () => {
    try {
      // Only wipe the form and forget the draft id once the navigation is really
      // released; a no-op `proceed()` leaves the user here with their work intact.
      if (!proceed()) return
      forgetLoadedDraft()
      reset()
      // The description editor reads its value only on mount; remount it so it shows the reset value
      setNextId(Date.now().toString())
      storeDraftId(null)
    } catch (error) {
      toast({
        title: t('form.process_create.error_deleting_draft_title', { defaultValue: 'Error deleting draft' }),
        description: error instanceof Error ? error.message : String(error),
        type: 'error',
        duration: 3000,
      })
    }
  }

  // A published draft is a process: the wizard leaves for its page, once the publish dialog saw it published.
  const handlePublished = (processId: string, form: Process | null) => {
    // Drop every cached elections page, so the processes index and Home fetch the new vote
    // instead of serving a list cached before it existed. All organizations, not just this
    // one: the lists are keyed by the session's address, which may be spelled differently.
    queryClient.removeQueries({ queryKey: QueryKeys.organization.electionLists })
    // The process page reads the cache first: a copy cached while it was still a draft would send it back here.
    queryClient.removeQueries({ queryKey: QueryKeys.election.process(processId) })
    // The organization's process counter (Home usage box) changed too
    void queryClient.invalidateQueries({
      queryKey: organizationQueryKeys.organization(organization?.address),
    })
    void invalidateVotes()

    // Not sent when the draft values are missing (a return from a payment, for one): blank props would skew it
    if (form) {
      trackEvent({
        name: AnalyticsEvents.ProcessCreated,
        props: {
          census_type: form.censusType,
          weighted: !!form.weightedVote,
          anonymous: !!form.anonymousVoting,
          question_count: form.questions?.length ?? 0,
          from_draft: !!effectiveDraftId,
        },
      })
    }

    toast({
      title: t('form.process_create.success_title'),
      description: t('form.process_create.success_description'),
      type: 'success',
      duration: 4000,
    })

    methods.reset(defaultProcessValues)

    clearPublishedDraftId(processId)

    navigate(generatePath(Routes.dashboard.process, { id: processId }))
  }

  const onSubmit = async (form: Process) => {
    // Clicking publish blurs whatever field was focused, which fires an
    // auto-save: stop it, and queue this write behind any save still running,
    // so the draft is never rewritten by two requests at once.
    skipSave(true)
    try {
      const censusSpec = buildCensusSpec(form, disableAnonymousVoting)
      const request = formToVotingProcessRequest(form, censusSpec)
      // The draft is the process: the dialog publishes the one we have been saving
      // instead of a second one. Going through `writeDraft` is what makes that hold:
      // it resolves the draft id inside the queue, so a blur auto-save still in flight
      // is updated rather than raced.
      const processId = await writeDraft(() => request)
      // The write does not rebaseline the form: a dirty form now differs from what is stored
      if (isFormDirty) markBaselineStale(processId)
      else markDraftLoaded(processId)
      // The dialog checks the balance as it is now: re-read every page of the wallet
      // (the key's tail is the page and its size)
      void queryClient.invalidateQueries({ queryKey: QueryKeys.organization.wallet(organization?.address).slice(0, 3) })
      setPublishDialog({ processId, start: { kind: 'summary' }, form })
    } catch (error) {
      console.error('Error saving the draft to publish:', error)
      // The draft is still a draft: let it keep auto-saving while the user fixes
      // whatever went wrong.
      skipSave(false)
      showDraftSaveError(error)
    }
  }

  const openVoterAuthDialog = useOpenVoterAuthDialog()
  // "Change" on a row of the publish dialog (which has just closed): to its setting in the sidebar, or the
  // voter authentication dialog for the census' credentials
  const editFromPublishDialog = (target: PublishEditTarget) => {
    if (target === 'auth') {
      openVoterAuthDialog()
      return
    }
    openSidebar()
    focusSetting(target)
  }

  const closePublishDialog = () => {
    // Publish paused the auto-save; the draft is editable again
    skipSave(false)
    setPublishDialog(null)
  }

  const onError = (errors) => {
    console.error(
      '[ProcessCreate] Validation failed. Failing fields:',
      Object.entries(errors).map(([key, err]: [string, any]) => ({
        field: key,
        type: err?.type,
        message: err?.message,
        value: methods.getValues(key as keyof Process),
      }))
    )

    const sidebarFieldKeys = [
      'groupId',
      'census',
      'resultVisibility',
      'weightedVote',
      'endDate',
      'endTime',
      'startDate',
      'startTime',
    ]

    const hasSidebarErrors = sidebarFieldKeys.some((key) => key in errors)

    trackEvent({
      name: AnalyticsEvents.ProcessCreationFailed,
      props: {
        failed_fields: Object.keys(errors).join(','),
        sidebar_errors: hasSidebarErrors,
      },
    })

    if (hasSidebarErrors) {
      openSidebar()
    }

    showCensusSetupToast(errors)
  }

  if (!formDraftLoaded) {
    return <PageLoader />
  }

  if (returnWithoutDraft) {
    return (
      <DashboardContents gap='4' maxW='2xl' p={{ base: '4', md: '8' }}>
        <Alert.Root status='info'>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>
              {t('process.checkout.return_unknown', {
                defaultValue:
                  'We could not tell which voting process this payment was for. If the payment went through, its voting process is published automatically. Check your voting processes to see where it stands.',
              })}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <Link asChild alignSelf='flex-start'>
          <RouterLink to={generatePath(Routes.dashboard.processes.base)}>
            {t('process.checkout.return_to_processes', { defaultValue: 'Back to your voting processes' })}
          </RouterLink>
        </Link>
      </DashboardContents>
    )
  }

  return (
    <FormProvider {...methods}>
      <Box position='relative' w='full' overflow='hidden' height='full' inert={!!publishDialog}>
        <DashboardContents
          as='form'
          onSubmit={methods.handleSubmit(onSubmit, onError)}
          display='flex'
          flexDirection='row'
          position='relative'
          id='process-create'
          overflow='hidden'
        >
          <Box
            flex={1}
            marginRight={showSidebar ? { base: '0', md: 'dashboard.panel' } : '0'}
            transition='[margin-right {durations.slow}]'
            display='flex'
            flexDirection='column'
            gap='8'
            paddingRight='4'
            paddingBottom='4'
          >
            {/* Top bar with draft status and sidebar toggle */}
            <HStack gap='2' position='sticky' top='[0px]' p='2' bg='surface.canvas' zIndex='contents'>
              {effectiveDraftId && (
                <StatusBadge colorPalette='gray'>
                  <Trans i18nKey='process.create.status.draft'>Draft</Trans>
                </StatusBadge>
              )}
              <Spacer />
              <ButtonGroup size='sm'>
                {(isDirty || effectiveDraftId) && (
                  <IconButton
                    onClick={openConfirmationModal}
                    variant='outline'
                    aria-label={t('dashboard.actions.reset_form', {
                      defaultValue: 'Reset form',
                    })}
                  >
                    <Icon as={ResetIcon} />
                  </IconButton>
                )}
                {/* data-testid: icon-only, so its only other handle is a
                  translated aria-label — and below `md` the e2e suite must
                  open this drawer before it can reach any setting. */}
                <IconButton
                  data-testid='wizard-settings-toggle'
                  aria-label={t('dashboard.actions.toggle_sidebar', {
                    defaultValue: 'Toggle sidebar',
                  })}
                  variant='outline'
                  onClick={toggleSidebar}
                >
                  <Icon as={SettingsIcon} />
                </IconButton>
                {/* Both writes need the owner org address; keep them disabled until it resolves. */}
                <Button
                  ref={publishButtonRef}
                  type='submit'
                  alignSelf='flex-end'
                  loading={methods.formState.isSubmitting}
                  disabled={!organization?.address || quoteOnly}
                >
                  <Trans i18nKey='process.create.action.publish'>Publish</Trans>
                </Button>
                <SaveDraftButton onClick={handleManualSave} disabled={!organization?.address} />
              </ButtonGroup>
            </HStack>

            <ProcessQuoteAlert processId={effectiveDraftId} />

            {/* Title, Video, and Description */}
            <VStack as='header' align='stretch' gap='4'>
              <FormControl invalid={!!methods.formState.errors.title}>
                <Input
                  variant='inline'
                  placeholder={t('process.create.description.title', {
                    defaultValue: 'Voting Process Title',
                  })}
                  size='2xl'
                  fontWeight='bold'
                  {...methods.register('title', {
                    required: t('form.error.required', 'This field is required'),
                  })}
                />
                <FormErrorMessage>{methods.formState.errors.title?.message?.toString()}</FormErrorMessage>
              </FormControl>

              {/* Live streaming video URL */}
              <LiveStreamingInput />
              <Controller
                name='description'
                control={methods.control}
                render={({ field }) => (
                  <Editor
                    key={nextId}
                    onChange={field.onChange}
                    variant='inline'
                    placeholder={t('process.create.description.placeholder', 'Add a description...')}
                    defaultValue={field.value}
                  />
                )}
              />
            </VStack>

            <Questions />
          </Box>
        </DashboardContents>
        <CreateSidebar draftId={effectiveDraftId} />
      </Box>
      {publishDialog && (
        <PublishDialog
          processId={publishDialog.processId}
          form={publishDialog.form}
          start={publishDialog.start}
          canTopUp={canTopUp}
          onPublished={(processId) => handlePublished(processId, publishDialog.form)}
          onEdit={editFromPublishDialog}
          onClose={closePublishDialog}
          returnFocusRef={publishButtonRef}
        />
      )}
      <LeaveConfirmationModal
        isOpen={isLeaveConfirmationOpen}
        onCancel={cancel}
        onLeave={discardAndLeave}
        onSaveAndLeave={handleSaveAndLeave}
        onResetSamePath={() => resetSamePath(() => resetForm())}
        isSamePath={isSamePath}
      />
    </FormProvider>
  )
}

const ProcessCreate = () => (
  <SidebarVisibilityProvider>
    <VoterAuthDialogProvider>
      <ProcessCreateView />
    </VoterAuthDialogProvider>
  </SidebarVisibilityProvider>
)

export default ProcessCreate

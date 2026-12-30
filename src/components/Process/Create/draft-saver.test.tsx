import { QueryClientProvider } from '@tanstack/react-query'
import { ApiErrorCode, VocdoniApiError } from '@vocdoni/api-client'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryKeys } from '~queries/keys'
import { createTestQueryClient } from '~src/test-utils'
import { setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { CensusTypes } from '../Census/CensusType'
import { defaultProcessValues, Process } from './common'
import { getStoredDraftId, storeDraftId as persistDraftId } from './draft-storage'
import { useFormDraftSaver } from './index'

const create = vi.fn()
const update = vi.fn()
const get = vi.fn()
const toast = vi.fn()

vi.mock('~components/Toast', () => ({
  useToast: () => toast,
}))

vi.mock('~src/app-env', () => ({
  useAppEnv: () => ({ DISABLE_ANONYMOUS_VOTING: false }),
}))

vi.mock('~components/AnalyticsProvider', () => ({
  useAnalytics: () => ({ track: vi.fn(), trackEvent: vi.fn(), trackPlausibleEvent: vi.fn() }),
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ bearedFetch: vi.fn() }),
}))

vi.mock('~src/providers/ApiClientProvider', () => ({
  useApiClient: () => ({ client: { elections: { create, update, get } } }),
}))

/** A promise plus the handle to settle it, so a request can be held in flight. */
const deferred = () => {
  let resolve!: (value?: unknown) => void
  const promise = new Promise((r) => {
    resolve = r as () => void
  })
  return { promise, resolve }
}

const form: Process = {
  ...defaultProcessValues,
  title: 'Draft',
  endDate: '2026-12-31',
  endTime: '23:59',
  censusType: CensusTypes.CSP,
}

const orgAddress = '0xorgaddr'

/**
 * `persist` mirrors what the real `useStoredDraftId` setter does — writing
 * through to localStorage — so tests can exercise the storage-backed paths
 * instead of only asserting on the spy.
 */
const renderSaver = (draftId: string | null = null, { persist = false }: { persist?: boolean } = {}) => {
  const storeDraftId = vi.fn((id: string | null) => {
    if (persist) persistDraftId(orgAddress, id)
  })
  const queryClient = createTestQueryClient()
  const { result } = renderHook(() => useFormDraftSaver(true, () => form, draftId, storeDraftId), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  })

  return { result, storeDraftId, queryClient }
}

describe('useFormDraftSaver', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    setReactProvidersMock({
      useOrganization: vi.fn().mockReturnValue({ organization: { address: orgAddress } }),
    })
    create.mockResolvedValue('draft-1')
    update.mockResolvedValue(undefined)
    get.mockResolvedValue({ id: 'draft-1', published: false })
  })

  it('holds a queued write until the one in flight finishes', async () => {
    // Saving replaces the stored question set, so two writes at once can
    // interleave server-side and duplicate a question.
    const inFlight = deferred()
    update.mockReturnValueOnce(inFlight.promise)
    const { result } = renderSaver('draft-1')

    const saving = result.current.saveDraft(false)
    const publishing = result.current.writeDraft(() => ({ published: true }) as never)

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update).not.toHaveBeenCalledWith('draft-1', { published: true })

    inFlight.resolve()
    // Settling the writes runs saveDraft's tail, which resets the draft-limit state.
    await act(async () => {
      await saving
      await publishing
    })

    expect(update).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenLastCalledWith('draft-1', { published: true })
  })

  it('skips an auto-save while another write is running', async () => {
    const inFlight = deferred()
    update.mockReturnValueOnce(inFlight.promise)
    const { result } = renderSaver('draft-1')

    const saving = result.current.saveDraft(false)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))

    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')

    inFlight.resolve()
    await act(async () => {
      await saving
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('creates the draft once when two saves overlap, updating it afterwards', async () => {
    const inFlight = deferred()
    create.mockReturnValueOnce(inFlight.promise.then(() => 'draft-1'))
    const { result, storeDraftId } = renderSaver(null)

    const first = result.current.saveDraft(false)
    const second = result.current.saveDraft(false)

    inFlight.resolve()
    await act(async () => {
      await first
      await second
    })

    expect(create).toHaveBeenCalledTimes(1)
    expect(storeDraftId).toHaveBeenCalledWith('draft-1')
    // The second save targets the draft the first one created instead of
    // creating a second draft behind its back.
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('draft-1', expect.anything())
  })

  it('publishes the draft an in-flight auto-save is creating instead of a second one', async () => {
    const inFlight = deferred()
    create.mockReturnValueOnce(inFlight.promise.then(() => 'draft-1'))
    const { result, storeDraftId } = renderSaver(null)

    // Clicking Publish blurs the focused field first, so the auto-save starts
    // creating the draft...
    const autoSaving = result.current.saveDraft(true)
    // ...and the click submits before that round-trip resolves, so the render
    // closure still sees no draft id. Deciding create-vs-update from it here
    // would publish a second process and orphan the one being created.
    const publishing = result.current.writeDraft(() => ({ published: true }) as never)

    inFlight.resolve()
    const [, publishedId] = await act(() => Promise.all([autoSaving, publishing]))

    expect(create).toHaveBeenCalledTimes(1)
    expect(storeDraftId).toHaveBeenCalledWith('draft-1')
    expect(publishedId).toBe('draft-1')
    expect(update).toHaveBeenCalledWith('draft-1', { published: true })
  })

  it('sends the draft add-ons it holds on every update, which the PUT would otherwise clear', async () => {
    // Add-ons are set outside the wizard (an integrator's API), so each save reads them afresh
    get.mockResolvedValueOnce({ id: 'draft-1', published: false, addOns: { branding: true } })
    get.mockResolvedValueOnce({ id: 'draft-1', published: false, addOns: { customUrl: true } })
    const { result } = renderSaver('draft-1')

    await act(() => result.current.saveDraft(false))
    await act(() => result.current.saveDraft(false))

    expect(get).toHaveBeenCalledWith('draft-1')
    expect(update).toHaveBeenNthCalledWith(1, 'draft-1', expect.objectContaining({ addOns: { branding: true } }))
    expect(update).toHaveBeenNthCalledWith(2, 'draft-1', expect.objectContaining({ addOns: { customUrl: true } }))
  })

  // The backend rebuilds the census from its group on every save, so any save may change the price
  it('re-prices the draft after every save, without waiting for it', async () => {
    const { result, queryClient } = renderSaver('draft-2')
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockReturnValue(new Promise(() => {}))

    await act(() => result.current.saveDraft(false))
    await act(() => result.current.saveDraft(false))

    expect(update).toHaveBeenCalledTimes(2)
    const priceKey = JSON.stringify(QueryKeys.process.price('draft-2'))
    const repriced = invalidate.mock.calls.filter(([filters]) => JSON.stringify(filters?.queryKey) === priceKey)
    expect(repriced).toHaveLength(2)
    // Every save also refreshes the votes list, so a renamed draft shows its new title there.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: QueryKeys.organization.votesAll })
  })

  it('explains a draft locked by its payment once, not on every auto-save', async () => {
    const locked = new VocdoniApiError(
      409,
      { error: 'draft locked', code: ApiErrorCode.PaymentSessionConflict },
      'draft locked',
      ApiErrorCode.PaymentSessionConflict
    )
    update.mockRejectedValue(locked)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderSaver('draft-1')

    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', isClosable: true }))

    // once a save goes through, a later lock is explained again
    update.mockResolvedValueOnce(undefined)
    await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    expect(toast).toHaveBeenCalledTimes(2)
  })

  it('keeps any other auto-save failure silent', async () => {
    update.mockRejectedValue(new Error('network down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderSaver('draft-1')

    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    expect(toast).not.toHaveBeenCalled()
  })

  it('does not reset the 30s auto-save interval on re-renders', async () => {
    vi.useFakeTimers()
    try {
      const storeDraftId = vi.fn()
      const queryClient = createTestQueryClient()
      const { rerender } = renderHook(
        ({ isDirty }: { isDirty: boolean }) =>
          useFormDraftSaver(
            isDirty,
            () => form,
            'draft-1',
            storeDraftId,
            () => {}
          ),
        {
          initialProps: { isDirty: false },
          wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
        }
      )

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000)
      })
      expect(update).not.toHaveBeenCalled()

      // Flipping dirty state and passing fresh inline callbacks must not restart the 30s countdown.
      rerender({ isDirty: true })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15_000)
      })
      expect(update).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('writes a clean draft on a manual save only', async () => {
    const saveCooldown = vi.fn()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn(), saveCooldown), {
      wrapper: ({ children }) => <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1'))
    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).not.toHaveBeenCalled()

    await act(async () => {
      await expect(result.current.saveDraft(false)).resolves.toBe('saved')
    })
    expect(update).toHaveBeenCalledTimes(1)
    // Nothing was dirty, so there is no leave prompt to snooze
    expect(saveCooldown).not.toHaveBeenCalled()
  })

  it('does not write a clean form without a draft, even on a manual save', async () => {
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, null, vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>,
    })

    await expect(result.current.saveDraft(false)).resolves.toBe('skipped')
    expect(create).not.toHaveBeenCalled()
  })

  it('writes a requested re-save once, and only for the draft it was requested for', async () => {
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('other', true))
    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).not.toHaveBeenCalled()

    act(() => result.current.markDraftLoaded('draft-1', true))
    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    })
    expect(update).toHaveBeenCalledTimes(1)

    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('writes an auto-saved edit reverted to the baseline once, then skips the clean auto-saves', async () => {
    // The auto-save does not rebaseline the form, so reverting the edit makes the form clean while the draft still holds it
    const queryClient = createTestQueryClient()
    const { result, rerender } = renderHook(
      ({ isDirty }: { isDirty: boolean }) => useFormDraftSaver(isDirty, () => form, 'draft-1', vi.fn()),
      {
        initialProps: { isDirty: true },
        wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      }
    )

    act(() => result.current.markDraftLoaded('draft-1'))
    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    })
    expect(update).toHaveBeenCalledTimes(1)

    rerender({ isDirty: false })
    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    })
    expect(update).toHaveBeenCalledTimes(2)

    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    })
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('retries a re-save that failed on a transient error, once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const queryClient = createTestQueryClient()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1', true))
    update.mockRejectedValueOnce(new Error('network down'))
    await expect(result.current.saveDraft(false)).rejects.toThrow('network down')
    await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    expect(update).toHaveBeenCalledTimes(2)

    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('gives a re-save that its payment refused one attempt only', async () => {
    const locked = new VocdoniApiError(
      409,
      { error: 'draft locked', code: ApiErrorCode.PaymentSessionConflict },
      'draft locked',
      ApiErrorCode.PaymentSessionConflict
    )
    update.mockRejectedValue(locked)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const queryClient = createTestQueryClient()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1', true))
    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('sends a pending re-save on unload from a clean form, without prompting to leave', async () => {
    const queryClient = createTestQueryClient()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1', true))
    const unload = new Event('beforeunload', { cancelable: true })
    act(() => {
      window.dispatchEvent(unload)
    })

    expect(unload.defaultPrevented).toBe(false)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  })

  it('gives a re-save that a lasting refusal (404) answered one attempt only', async () => {
    update.mockRejectedValue(new VocdoniApiError(404, { error: 'not found' }, 'not found'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const queryClient = createTestQueryClient()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1', true))
    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('retries a re-save that a server error (503) answered', async () => {
    update.mockRejectedValueOnce(new VocdoniApiError(503, { error: 'unavailable' }, 'unavailable'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const queryClient = createTestQueryClient()
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    })

    act(() => result.current.markDraftLoaded('draft-1', true))
    await expect(result.current.saveDraft(true)).resolves.toBe('error')
    await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('keeps a dirty auto-saved edit prompting to leave until its revert is written', async () => {
    const queryClient = createTestQueryClient()
    const { result, rerender } = renderHook(
      ({ isDirty }: { isDirty: boolean }) => useFormDraftSaver(isDirty, () => form, 'draft-1', vi.fn()),
      {
        initialProps: { isDirty: true },
        wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      }
    )
    // Returns whether the unload asks the user before leaving
    const unloadPrompts = () => {
      const unload = new Event('beforeunload', { cancelable: true })
      act(() => {
        window.dispatchEvent(unload)
      })
      return unload.defaultPrevented
    }

    act(() => result.current.markDraftLoaded('draft-1'))
    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    })

    rerender({ isDirty: false })
    expect(unloadPrompts()).toBe(true)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(unloadPrompts()).toBe(false)
  })

  it('prompts on unload when an edit is reverted while its auto-save still runs', async () => {
    const inFlight = deferred()
    update.mockReturnValueOnce(inFlight.promise)
    const queryClient = createTestQueryClient()
    const { result, rerender } = renderHook(
      ({ isDirty }: { isDirty: boolean }) => useFormDraftSaver(isDirty, () => form, 'draft-1', vi.fn()),
      {
        initialProps: { isDirty: true },
        wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      }
    )
    act(() => result.current.markDraftLoaded('draft-1'))
    const saving = result.current.saveDraft(true)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    rerender({ isDirty: false })

    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)

    inFlight.resolve()
    await act(async () => {
      await saving
    })
  })

  it('writes a pending revert when the wizard is left without a blur', async () => {
    const queryClient = createTestQueryClient()
    const { result, rerender, unmount } = renderHook(
      ({ isDirty }: { isDirty: boolean }) => useFormDraftSaver(isDirty, () => form, 'draft-1', vi.fn()),
      {
        initialProps: { isDirty: true },
        wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
      }
    )
    act(() => result.current.markDraftLoaded('draft-1'))
    await act(async () => {
      await result.current.saveDraft(true)
    })
    rerender({ isDirty: false })
    unmount()

    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
  })

  it('does not write a clean form onto a draft it does not hold', async () => {
    const { result } = renderHook(() => useFormDraftSaver(false, () => form, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>,
    })

    // Still loading: the id is known, its content is not in the form yet
    await expect(result.current.saveDraft(false)).resolves.toBe('skipped')

    // Loaded, then the form was emptied (reset, discarded) while the id is still the open one
    act(() => result.current.markDraftLoaded('draft-1', true))
    act(() => result.current.forgetLoadedDraft())
    await expect(result.current.saveDraft(true)).resolves.toBe('skipped')
    await expect(result.current.saveDraft(false)).resolves.toBe('skipped')
    expect(update).not.toHaveBeenCalled()
  })

  it('writes a clean form onto the draft it created, on a manual save', async () => {
    const { result, rerender } = renderHook(
      ({ isDirty }: { isDirty: boolean }) => useFormDraftSaver(isDirty, () => form, null, vi.fn()),
      {
        initialProps: { isDirty: true },
        wrapper: ({ children }) => (
          <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>
        ),
      }
    )

    await act(async () => {
      await expect(result.current.saveDraft(true)).resolves.toBe('saved')
    })
    expect(create).toHaveBeenCalledTimes(1)

    rerender({ isDirty: false })
    await act(async () => {
      await expect(result.current.saveDraft(false)).resolves.toBe('saved')
    })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('draft-1', expect.anything())
  })

  it('does not rebaseline the form on a save that finished after the form left its draft', async () => {
    const values = { ...form }
    const inFlight = deferred()
    update.mockReturnValueOnce(inFlight.promise)
    const onSaved = vi.fn()
    const { result, rerender } = renderHook(
      ({ draftId }: { draftId: string | null }) => useFormDraftSaver(true, () => values, draftId, vi.fn()),
      {
        initialProps: { draftId: 'draft-1' as string | null },
        wrapper: ({ children }) => (
          <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>
        ),
      }
    )

    const saving = result.current.saveDraft(false, onSaved)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    // The form was reset meanwhile: it no longer holds this draft
    rerender({ draftId: null })

    inFlight.resolve()
    await act(async () => {
      await expect(saving).resolves.toBe('saved')
    })
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('hands a manual save the values it sent, not the ones typed while it ran', async () => {
    const values = { ...form }
    const inFlight = deferred()
    update.mockReturnValueOnce(inFlight.promise)
    const onSaved = vi.fn()
    const { result } = renderHook(() => useFormDraftSaver(true, () => values, 'draft-1', vi.fn()), {
      wrapper: ({ children }) => <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>,
    })

    const saving = result.current.saveDraft(false, onSaved)
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    values.title = 'Typed meanwhile'

    inFlight.resolve()
    await act(async () => {
      await saving
    })

    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved.mock.calls[0][0]).toEqual(expect.objectContaining({ title: 'Draft' }))
  })

  describe('clearPublishedDraftId', () => {
    it('drops the stored id when it points at the published draft', () => {
      persistDraftId(orgAddress, 'draft-1')
      const { result, storeDraftId } = renderSaver('draft-1', { persist: true })

      result.current.clearPublishedDraftId('draft-1')

      expect(storeDraftId).toHaveBeenCalledWith(null)
      expect(getStoredDraftId(orgAddress)).toBeNull()
    })

    it('keeps a stored id pointing at a different draft', () => {
      // Opening a draft from the drafts list (`?draftId=`) publishes it without
      // ever repointing storage, so publishing must not forget the draft the
      // create form would otherwise resume.
      persistDraftId(orgAddress, 'draft-other')
      const { result, storeDraftId } = renderSaver('draft-1', { persist: true })

      result.current.clearPublishedDraftId('draft-1')

      expect(storeDraftId).not.toHaveBeenCalled()
      expect(getStoredDraftId(orgAddress)).toBe('draft-other')
    })

    it('drops the id the write queue stored during this same publish', async () => {
      // The create path stores the new id inside the queued write, after the
      // caller's render closure was captured — so the `draftId` prop is still
      // null here. Deciding against it instead of storage would leave the
      // pointer aimed at a published process, which a later draft delete would
      // then delete.
      const { result, storeDraftId } = renderSaver(null, { persist: true })

      const publishedId = await act(() => result.current.writeDraft(() => ({ published: true }) as never))
      expect(getStoredDraftId(orgAddress)).toBe('draft-1')

      result.current.clearPublishedDraftId(publishedId)

      expect(storeDraftId).toHaveBeenLastCalledWith(null)
      expect(getStoredDraftId(orgAddress)).toBeNull()
    })

    it('leaves other organizations untouched', () => {
      persistDraftId('0xotherorg', 'draft-1')
      persistDraftId(orgAddress, 'draft-1')
      const { result } = renderSaver('draft-1', { persist: true })

      result.current.clearPublishedDraftId('draft-1')

      expect(getStoredDraftId(orgAddress)).toBeNull()
      expect(getStoredDraftId('0xotherorg')).toBe('draft-1')
    })
  })
})

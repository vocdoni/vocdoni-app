import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { JobFailedError } from '@vocdoni/api-client'
import type { VotingProcessResponse } from '@vocdoni/api-types'
import type { ReactNode } from 'react'
import { ApiError } from '~components/Auth/api'
import { QueryKeys } from './keys'
import {
  canEditPublishedContent,
  METADATA_EDIT_TIMEOUT_MS,
  metadataEditErrorKind,
  metadataEditRetryable,
  type ProcessMetadata,
  refusedImageUrl,
  useMetadataEditErrorMessage,
  useProcessMetadata,
  useProcessMetadataEdit,
} from './process-metadata'

const client = { jobs: { waitFor: vi.fn() } }
const bearedFetch = vi.fn()

vi.mock('~src/providers/ApiClientProvider', () => ({ useApiClient: () => ({ client }) }))
vi.mock('~components/Auth/useAuth', () => ({ useAuth: () => ({ bearedFetch }) }))

const refusal = (code: number, status: number, message = 'raw backend text') =>
  new ApiError({ error: message, code }, { status } as Response)

const failedJob = (statuses: string[], parent?: string) =>
  new JobFailedError({
    jobId: 'job-1',
    status: 'failed',
    type: 'set_process_metadata',
    result: {
      questions: statuses.map((status, i) => ({ questionId: `q${i}`, status })),
      ...(parent ? { parent: { status: parent } } : {}),
    },
  } as never)

const metadata: ProcessMetadata = {
  title: { default: 'Board election (edited)' },
  questions: [{ title: { default: 'Chair?' }, choices: [{ title: { default: 'Ada' } }] }],
}

const process = (over: Record<string, unknown> = {}) =>
  ({
    id: 'p1',
    published: true,
    commitMetadataHash: true,
    questions: [{ id: 'q1', status: 'READY' }],
    ...over,
  }) as unknown as VotingProcessResponse

describe('canEditPublishedContent', () => {
  it('needs a published process that commits its metadata hash and has an open or paused question', () => {
    expect(canEditPublishedContent(process())).toBe(true)
    expect(canEditPublishedContent(process({ questions: [{ id: 'q1', status: 'PAUSED' }] }))).toBe(true)
    expect(canEditPublishedContent(process({ commitMetadataHash: false }))).toBe(false)
    expect(canEditPublishedContent(process({ published: false }))).toBe(false)
    expect(canEditPublishedContent(process({ questions: [{ id: 'q1', status: 'ENDED' }] }))).toBe(false)
    expect(canEditPublishedContent(undefined)).toBe(false)
  })
})

describe('metadataEditErrorKind', () => {
  it.each([
    [refusal(40905, 409), 'busy'],
    [refusal(50301, 503), 'busy'],
    [refusal(50303, 503), 'busy'],
    [refusal(50303, 503, 'the organization is recovering a dropped transaction'), 'unavailableLater'],
    [refusal(50304, 503), 'unavailableLater'],
    [refusal(40911, 409), 'editPending'],
    [refusal(40903, 409), 'publishing'],
    [refusal(40912, 409), 'notEditable'],
    [refusal(40186, 422), 'image'],
    [refusal(40000, 400), 'changed'],
    [refusal(50000, 500), 'failed'],
    [refusal(40400, 404), 'other'],
    [new Error('Timed out waiting for job job-1'), 'timeout'],
  ])('maps %o to %s', (error, kind) => {
    expect(metadataEditErrorKind(error)).toBe(kind)
  })

  it('tells a partly failed job from one where every election kept its version', () => {
    expect(metadataEditErrorKind(failedJob(['completed', 'failed']))).toBe('partial')
    expect(metadataEditErrorKind(failedJob(['completed'], 'failed'))).toBe('partial')
    expect(metadataEditErrorKind(failedJob(['failed', 'failed']))).toBe('failed')
  })

  it('retries only what sending the same edit again can finish', () => {
    expect(metadataEditRetryable('partial')).toBe(true)
    expect(metadataEditRetryable('busy')).toBe(true)
    expect(metadataEditRetryable('notEditable')).toBe(false)
    expect(metadataEditRetryable('changed')).toBe(false)
  })

  it('reads the image URL a 40186 refusal names', () => {
    const error = refusal(40186, 422, 'process image could not be imported: header: https://cdn.example.org/a.png: 404')
    expect(refusedImageUrl(error)).toBe('https://cdn.example.org/a.png')
    expect(refusedImageUrl(refusal(40912, 409))).toBeUndefined()
  })
})

describe('useProcessMetadataEdit', () => {
  const setup = () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false }, queries: { retry: false } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const hook = renderHook(() => useProcessMetadataEdit('p1'), { wrapper })
    return { invalidate, ...hook }
  }

  beforeEach(() => {
    bearedFetch.mockReset()
    client.jobs.waitFor.mockReset()
  })

  it('sends the edit, waits for its job and re-reads the process and its content', async () => {
    bearedFetch.mockResolvedValue({ jobId: 'job-1' })
    client.jobs.waitFor.mockResolvedValue({ status: 'completed' })
    const { result, invalidate } = setup()
    let outcome
    await act(async () => {
      outcome = await result.current.save(metadata)
    })
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/metadata', { method: 'PUT', body: metadata })
    expect(client.jobs.waitFor).toHaveBeenCalledWith('job-1', { timeoutMs: METADATA_EDIT_TIMEOUT_MS })
    expect(outcome).toEqual({ ok: true, changed: true })
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey)
    expect(keys).toContainEqual(QueryKeys.election.process('p1'))
    expect(keys).toContainEqual(QueryKeys.process.metadata('p1'))
  })

  it('takes an edit that changes nothing on chain (200, no job) as saved', async () => {
    bearedFetch.mockResolvedValue(undefined)
    const { result } = setup()
    let outcome
    await act(async () => {
      outcome = await result.current.save(metadata)
    })
    expect(client.jobs.waitFor).not.toHaveBeenCalled()
    expect(outcome).toEqual({ ok: true, changed: false })
  })

  it('reports a refusal with its kind and whether the same edit can be sent again', async () => {
    bearedFetch.mockRejectedValue(
      refusal(40186, 422, 'process image could not be imported: header: https://x.test/a.png: 404')
    )
    const { result } = setup()
    let outcome
    await act(async () => {
      outcome = await result.current.save(metadata)
    })
    expect(outcome).toEqual({ ok: false, kind: 'image', retryable: false, imageUrl: 'https://x.test/a.png' })
  })

  it('treats a wait that gives up after the edit was sent as a timeout, not a failure', async () => {
    bearedFetch.mockResolvedValue({ jobId: 'job-1' })
    client.jobs.waitFor.mockRejectedValue(new Error('network down'))
    const { result } = setup()
    let outcome
    await act(async () => {
      outcome = await result.current.save(metadata)
    })
    expect(outcome).toEqual({ ok: false, kind: 'timeout', retryable: false, imageUrl: undefined })
  })
})

describe('useProcessMetadata', () => {
  it('reads the stored content of the process', async () => {
    bearedFetch.mockReset()
    bearedFetch.mockResolvedValue(metadata)
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useProcessMetadata('p1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual(metadata))
    expect(bearedFetch).toHaveBeenCalledWith('processes/p1/metadata')
  })
})

describe('useMetadataEditErrorMessage', () => {
  it('words every kind for the organiser, naming the refused image when known', () => {
    const { result } = renderHook(() => useMetadataEditErrorMessage())
    expect(result.current('notEditable')).toBe(
      'This vote can no longer be edited: only open or paused questions can change.'
    )
    expect(result.current('image', 'https://x.test/a.png')).toBe(
      'The image at https://x.test/a.png could not be imported. Use another image and try again.'
    )
    expect(result.current('partial')).toBe('Part of the edit was not saved. Save again to finish it.')
  })
})

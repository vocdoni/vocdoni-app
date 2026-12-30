import { focusManager, onlineManager, type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { api, configureApiBaseUrl } from '~components/Auth/api'
import { createTestQueryClient } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { QueryKeys } from './keys'
import { useStoredImage, useStoreImages } from './storage'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

const whole = new File(['the whole image'], 'IMG_1234 Anna.jpg', { type: 'image/jpeg' })
const cut = new File(['its cut'], 'Anna, cut.png', { type: 'image/png' })
const stored = ['https://storage.test/whole.jpg', 'https://storage.test/cut.png']

const fetchMock = vi.fn()
const answer = (urls: string[]) => fetchMock.mockResolvedValue(new Response(JSON.stringify({ urls })))

// A new object every time, as a refetched organization is
const setOrganization = (address?: string) =>
  setReactProvidersMock({ useOrganization: () => ({ organization: address && { address } }) })

const renderStoreImages = () => renderHook(() => useStoreImages())

describe('useStoreImages', () => {
  beforeEach(() => {
    configureApiBaseUrl('https://saas-api.example.test')
    vi.stubGlobal('fetch', fetchMock.mockReset())
    setAuthMock({ bearedFetch: api })
    setOrganization('0xorg')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends one request: the organization, then every image under one field, without the names of the files', async () => {
    answer(stored)

    await renderStoreImages().result.current([whole, cut])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, { method, body }] = fetchMock.mock.calls[0]
    expect(new URL(url).pathname).toBe('/storage')
    expect(method).toBe('POST')
    expect(
      [...body.entries()].map(([field, value]) =>
        value instanceof File ? [field, value.name, value.type, value.size] : [field, value]
      )
    ).toEqual([
      ['orgAddress', '0xorg'],
      ['file', 'image.jpg', 'image/jpeg', whole.size],
      ['file', 'image.png', 'image/png', cut.size],
    ])
  })

  it('leaves the organization out while it is unknown', async () => {
    setOrganization(undefined)
    answer(stored)

    await renderStoreImages().result.current([whole, cut])

    expect([...fetchMock.mock.calls[0][1].body.keys()]).toEqual(['file', 'file'])
  })

  it('returns the URLs in the order of the answer', async () => {
    answer(stored)

    await expect(renderStoreImages().result.current([whole, cut])).resolves.toEqual(stored)
  })

  it.each([
    ['fewer', stored.slice(0, 1)],
    ['more', [...stored, 'https://storage.test/other.png']],
  ])('fails when the answer has %s URLs than images', async (_, urls) => {
    answer(urls)

    await expect(renderStoreImages().result.current([whole, cut])).rejects.toThrow('2 images')
  })

  it('can be aborted', async () => {
    answer(stored)
    const { signal } = new AbortController()

    await renderStoreImages().result.current([whole, cut], signal)

    expect(fetchMock.mock.calls[0][1].signal).toBe(signal)
  })

  it('is the same function until the session or the organization changes', () => {
    const { result, rerender } = renderStoreImages()
    const first = result.current

    rerender()
    expect(result.current).toBe(first)

    setOrganization('0xother')
    rerender()
    const second = result.current
    expect(second).not.toBe(first)

    setAuthMock({ bearedFetch: vi.fn() })
    rerender()
    expect(result.current).not.toBe(second)
  })
})

describe('useStoredImage', () => {
  const url = stored[0]
  const image = () => new Response('the whole image', { headers: { 'Content-Type': 'image/jpeg' } })
  let queryClient: QueryClient

  const renderStoredImage = (options?: { reactStrictMode: boolean }) =>
    renderHook(() => useStoredImage(url), {
      ...options,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    })
  /** Lets every timer that is due go by. */
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))

  beforeEach(() => {
    queryClient = createTestQueryClient()
    vi.stubGlobal('fetch', fetchMock.mockReset())
  })

  afterEach(() => {
    queryClient.clear()
    onlineManager.setOnline(true)
    focusManager.setFocused(undefined)
    vi.unstubAllGlobals()
  })

  it('downloads the image again from its server, and says nothing about the session', async () => {
    fetchMock.mockImplementation(async () => image())
    const { result } = renderStoredImage()
    expect(result.current.isFetching).toBe(true)

    await waitFor(() => expect(result.current.isFetching).toBe(false))

    expect(result.current.data).toMatchObject({ size: 'the whole image'.length, type: 'image/jpeg' })
    expect(fetchMock.mock.calls).toEqual([[url, { cache: 'no-cache', signal: expect.any(AbortSignal) }]])
  })

  it.each([
    ['the image is gone', () => Promise.resolve(new Response('Not found', { status: 404 }))],
    ['its server does not let it be read', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('fails after a second try when %s, and can be asked for again', async (_, answer) => {
    fetchMock.mockImplementation(answer)
    const { result } = renderStoredImage()
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const again = Promise.withResolvers<Response>()
    fetchMock.mockReturnValue(again.promise)
    act(() => void result.current.refetch())
    await waitFor(() => expect(result.current).toMatchObject({ isPending: true, isFetching: true, isError: false }))

    await act(async () => again.resolve(image()))
    await waitFor(() => expect(result.current).toMatchObject({ isFetching: false, isSuccess: true }))
  })

  it('fails without a connection too, instead of waiting for it', async () => {
    onlineManager.setOnline(false)
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = renderStoredImage()

    await waitFor(() => expect(result.current).toMatchObject({ isError: true, isFetching: false }))
  })

  it.each([
    ['has been read', () => fetchMock.mockImplementation(async () => image()), 1],
    ['could not be read', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch')), 2],
  ])('does not download by itself an image that %s', async (_, answer, downloads) => {
    answer()
    const { result } = renderStoredImage()
    await waitFor(() => expect(result.current.isFetching).toBe(false))
    const { data } = result.current

    act(() => focusManager.setFocused(false))
    act(() => focusManager.setFocused(true))
    act(() => onlineManager.setOnline(false))
    act(() => onlineManager.setOnline(true))
    await settle()

    expect(fetchMock).toHaveBeenCalledTimes(downloads)
    expect(result.current.data).toBe(data)
  })

  it('stops the download when nobody waits for it any more', () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    const { unmount } = renderStoredImage()
    const { signal } = fetchMock.mock.calls[0][1]
    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it('does not keep the image in memory once it is no longer used', async () => {
    fetchMock.mockImplementation(async () => image())
    const { result, unmount } = renderStoredImage()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(queryClient.getQueryData(QueryKeys.storage.image(url))).toBe(result.current.data)

    unmount()
    await settle()

    expect(queryClient.getQueryCache().getAll()).toEqual([])
  })

  it('works under StrictMode, which runs every effect twice', async () => {
    fetchMock.mockImplementation(async () => image())
    const { result } = renderStoredImage({ reactStrictMode: true })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })
})

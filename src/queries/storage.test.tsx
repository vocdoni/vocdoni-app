import { renderHook } from '@testing-library/react'
import { api, configureApiBaseUrl } from '~components/Auth/api'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { useStoreImages } from './storage'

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

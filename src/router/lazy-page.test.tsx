import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { type ComponentType, Suspense, useState } from 'react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { lazyElement, lazyPage } from './lazy-page'

const PAGE_URL = 'https://app.test/assets/page-abc.js'
const buildMeta = (build: string) => `<meta name="build-commit" content="${build}">`
const serverBuild = (build: string) => new Response(`<html><head>${buildMeta(build)}</head></html>`)

describe('lazyPage', () => {
  const reload = vi.fn()
  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    vi.stubGlobal('location', { ...window.location, reload })
    // The jsdom document has no build meta, so the server's build counts as newer.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => serverBuild('build-2'))
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.head.querySelectorAll('meta[name="build-commit"]').forEach((meta) => meta.remove())
  })

  it('shows the route error element when the page code fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error('chunk')
    }
    const router = createMemoryRouter(
      [
        {
          element: <Outlet />,
          children: [
            {
              HydrateFallback: () => <div>skeleton</div>,
              children: [{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }],
            },
          ],
        },
      ],
      { initialEntries: ['/x'] }
    )

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reloads the page when a route whose code failed to fetch is rendered, without showing the error element', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('route error')).not.toBeInTheDocument()
  })

  it('does not reload again when a parent re-renders before the page unloads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const Layout = () => {
      const [count, setCount] = useState(0)
      return (
        <div>
          <button onClick={() => setCount(count + 1)}>bump {count}</button>
          <Suspense fallback={<div>loading</div>}>
            <Outlet />
          </Suspense>
        </div>
      )
    }
    const router = createMemoryRouter(
      [
        {
          element: <Layout />,
          children: [
            { path: '/', element: <div>home</div> },
            { path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> },
          ],
        },
      ],
      { initialEntries: ['/'] }
    )
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('home')).toBeInTheDocument()

    await act(() => router.navigate('/x'))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /bump/ }))

    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('route error')).not.toBeInTheDocument()
  })

  it('shows the error element without reloading when the module throws while evaluating', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error('boom')
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not reload again when the same broken route is visited in a new document', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const firstDocument = createMemoryRouter(
      [{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }],
      { initialEntries: ['/x'] }
    )
    const { unmount } = render(<RouterProvider router={firstDocument} />)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    unmount()

    // A reload starts a new document with a fresh module graph, so the route gets a new lazyPage. The reloaded
    // document now carries the build the server serves, so the check finds nothing newer.
    document.head.insertAdjacentHTML('beforeend', buildMeta('build-2'))
    const newDocument = createMemoryRouter(
      [{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }],
      { initialEntries: ['/x'] }
    )
    render(<RouterProvider router={newDocument} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('shows the error element without reloading when the probe fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('shows the error element without reloading when the server still serves this document build', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    document.head.insertAdjacentHTML('beforeend', buildMeta('build-2'))
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('shows the error element after a reload that never unloads the document', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] })
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('route error')).not.toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(10_000))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('probes again after the cooldown, once the server serves a newer build', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    document.head.insertAdjacentHTML('beforeend', buildMeta('build-2'))
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter(
      [
        { path: '/', element: <div>home</div> },
        { path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> },
      ],
      { initialEntries: ['/x'] }
    )
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date('2026-12-01T00:00:10Z'))
    await act(() => router.navigate('/'))
    await act(() => router.navigate('/x'))
    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date('2026-12-01T00:00:31Z'))
    vi.mocked(fetch).mockImplementation(async () => serverBuild('build-3'))
    await act(() => router.navigate('/'))
    await act(() => router.navigate('/x'))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('lazyElement', () => {
  const reload = vi.fn()
  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    vi.stubGlobal('location', { ...window.location, reload })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => serverBuild('build-2'))
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const renderRoute = (load: () => Promise<{ default: ComponentType }>) => {
    const Page = lazyElement(load)
    const router = createMemoryRouter(
      [
        {
          path: '/x',
          element: (
            <Suspense fallback={<div>loading</div>}>
              <Page />
            </Suspense>
          ),
          errorElement: <div>route error</div>,
        },
      ],
      { initialEntries: ['/x'] }
    )
    render(<RouterProvider router={router} />)
  }

  it('does not reload for a fetch error until the element renders', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let rejectLoad: (error: unknown) => void = () => undefined
    const Page = lazyElement(
      () =>
        new Promise<{ default: ComponentType }>((_, reject) => {
          rejectLoad = reject
        })
    )
    const router = createMemoryRouter(
      [
        { path: '/', element: <div>home</div> },
        {
          path: '/x',
          element: (
            <Suspense fallback={<div>loading</div>}>
              <Page />
            </Suspense>
          ),
          errorElement: <div>route error</div>,
        },
      ],
      { initialEntries: ['/x'] }
    )
    render(<RouterProvider router={router} />)
    await act(() => router.navigate('/'))
    expect(await screen.findByText('home')).toBeInTheDocument()

    await act(async () => {
      rejectLoad(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`))
    })
    expect(reload).not.toHaveBeenCalled()

    await act(() => router.navigate('/x'))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('route error')).not.toBeInTheDocument()
  })

  it('reloads once a fetch error renders, without showing the error element', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    renderRoute(() => Promise.reject(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)))

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('route error')).not.toBeInTheDocument()
  })

  it('shows the error element without reloading when the probe fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))

    renderRoute(() => Promise.reject(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('shows the error element after a reload that never unloads the document', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] })

    renderRoute(() => Promise.reject(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('route error')).not.toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(10_000))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reaches the route error element without reloading for any other rejection', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    renderRoute(() => Promise.reject(new Error('boom')))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('renders the component once it loads', async () => {
    renderRoute(() => Promise.resolve({ default: () => <div>page</div> }))

    expect(await screen.findByText('page')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })
})

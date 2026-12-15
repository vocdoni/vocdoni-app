import { act, render, screen } from '@testing-library/react'
import { type ComponentType, Suspense } from 'react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { lazyElement, lazyPage } from './lazy-page'

const PAGE_URL = 'https://app.test/assets/page-abc.js'

describe('lazyPage', () => {
  const reload = vi.fn()
  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    vi.stubGlobal('location', { ...window.location, reload })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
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
  })

  it('reloads the page when a route whose code failed to fetch is rendered', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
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
  })

  it('does not reload again when the same broken route is visited a second time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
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
    await act(() => router.navigate('/'))
    expect(await screen.findByText('home')).toBeInTheDocument()
    await act(() => router.navigate('/x'))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

describe('lazyElement', () => {
  const reload = vi.fn()
  beforeEach(() => {
    reload.mockClear()
    window.sessionStorage.clear()
    vi.stubGlobal('location', { ...window.location, reload })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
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

  it('reloads once for a fetch error and reaches the route error element', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    renderRoute(() => Promise.reject(new Error(`Failed to fetch dynamically imported module: ${PAGE_URL}`)))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reaches the route error element without reloading for any other rejection', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    renderRoute(() => Promise.reject(new Error('boom')))

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('renders the component once it loads', async () => {
    renderRoute(() => Promise.resolve({ default: () => <div>page</div> }))

    expect(await screen.findByText('page')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })
})

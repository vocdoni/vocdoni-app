import { render, screen } from '@testing-library/react'
import type { ComponentType } from 'react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { lazyPage } from './lazy-page'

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

  it('reloads the page when a route whose code failed to load is rendered', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const failing = async (): Promise<{ default: ComponentType }> => {
      throw new Error('chunk')
    }
    const router = createMemoryRouter([{ path: '/x', lazy: lazyPage(failing), errorElement: <div>route error</div> }], {
      initialEntries: ['/x'],
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('route error')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

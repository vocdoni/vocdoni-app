import { fireEvent, render, screen } from '@testing-library/react'
import { createTestI18n, render as renderWithProviders } from '~src/test-utils'
import { capturePosthogException } from '~utils/analytics'
import { ErrorBoundary } from './ErrorBoundary'

vi.mock('~utils/analytics', () => ({ capturePosthogException: vi.fn() }))

const Throws = (): never => {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  it('renders its children while they do not throw', () => {
    render(
      <ErrorBoundary fallback={<span>fallback</span>}>
        <span>content</span>
      </ErrorBoundary>
    )

    expect(screen.getByText('content')).toBeInTheDocument()
    expect(screen.queryByText('fallback')).not.toBeInTheDocument()
  })

  it('renders the fallback in place of children that throw, leaving their siblings alone', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      render(
        <>
          <ErrorBoundary fallback={<span>fallback</span>}>
            <Throws />
          </ErrorBoundary>
          <span>sibling</span>
        </>
      )

      expect(screen.getByText('fallback')).toBeInTheDocument()
      expect(screen.getByText('sibling')).toBeInTheDocument()
      // contained errors never reach window.onerror, so the boundary reports them itself
      expect(capturePosthogException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'boom' }),
        expect.objectContaining({ component_stack: expect.any(String) })
      )
    } finally {
      consoleError.mockRestore()
    }
  })

  it('retries its children once a reset key changes, and only then', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const MaybeThrows = ({ fail }: { fail: boolean }) => {
      if (fail) throw new Error('boom')
      return <span>content</span>
    }

    try {
      const { rerender } = render(
        <ErrorBoundary fallback={<span>fallback</span>} resetKeys={['a']}>
          <MaybeThrows fail />
        </ErrorBoundary>
      )
      expect(screen.getByText('fallback')).toBeInTheDocument()

      // same keys: the fallback sticks even though the children would now render
      rerender(
        <ErrorBoundary fallback={<span>fallback</span>} resetKeys={['a']}>
          <MaybeThrows fail={false} />
        </ErrorBoundary>
      )
      expect(screen.getByText('fallback')).toBeInTheDocument()

      rerender(
        <ErrorBoundary fallback={<span>fallback</span>} resetKeys={['b']}>
          <MaybeThrows fail={false} />
        </ErrorBoundary>
      )
      expect(screen.getByText('content')).toBeInTheDocument()
      expect(screen.queryByText('fallback')).not.toBeInTheDocument()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('reports an error once, not again on every retry that fails the same way', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(capturePosthogException).mockClear()

    try {
      const { rerender } = render(
        <ErrorBoundary fallback={<span>fallback</span>} resetKeys={['a']}>
          <Throws />
        </ErrorBoundary>
      )
      rerender(
        <ErrorBoundary fallback={<span>fallback</span>} resetKeys={['b']}>
          <Throws />
        </ErrorBoundary>
      )

      expect(screen.getByText('fallback')).toBeInTheDocument()
      expect(capturePosthogException).toHaveBeenCalledTimes(1)
    } finally {
      consoleError.mockRestore()
    }
  })

  it('renders the default recovery UI when no fallback prop is provided', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    const i18nInstance = await createTestI18n({
      useReactI18next: true,
      resources: {
        en: {
          common: {
            error: {
              crash_title: 'Something went wrong',
              crash_description: 'Reload the page or go back to the dashboard.',
              reload: 'Reload',
              return_to_home: 'Back to home',
            },
          },
        },
      },
    })

    try {
      renderWithProviders(
        <ErrorBoundary>
          <Throws />
        </ErrorBoundary>,
        { i18nInstance }
      )

      expect(screen.getByText('Something went wrong')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/')
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      consoleError.mockRestore()
      vi.restoreAllMocks()
    }
  })
})

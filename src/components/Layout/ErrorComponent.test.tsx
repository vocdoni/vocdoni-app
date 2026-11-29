import { fireEvent } from '@testing-library/react'
import ErrorComponent from './ErrorComponent'
import { createTestI18n, render, screen } from '~src/test-utils'

const createI18nInstance = () =>
  createTestI18n({
    useReactI18next: true,
    resources: {
      en: {
        common: {
          common: {
            retry: 'Try again',
          },
          error: {
            crash_title: 'Something went wrong',
            loading_page: 'Error loading the page',
          },
        },
      },
    },
  })

describe('ErrorComponent', () => {
  it('renders an Error message inside an alert region', async () => {
    const i18nInstance = await createI18nInstance()
    render(<ErrorComponent error={new Error('Could not reach the server')} />, { i18nInstance })

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Error loading the page')
    expect(alert).toHaveTextContent('Could not reach the server')
    expect(alert).not.toHaveTextContent('Error: Could not reach the server')
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('renders a non-empty string error message', async () => {
    const i18nInstance = await createI18nInstance()
    render(<ErrorComponent error='Service temporarily unavailable' />, { i18nInstance })

    expect(screen.getByRole('alert')).toHaveTextContent('Service temporarily unavailable')
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['blank string', '   '],
    ['empty Error', new Error('   ')],
    ['plain object', { code: 500 }],
    ['number', 500],
  ])('falls back to a localized message when error is %s', async (_label, error) => {
    const i18nInstance = await createI18nInstance()
    render(<ErrorComponent error={error} />, { i18nInstance })

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Error loading the page')
    expect(alert).toHaveTextContent('Something went wrong')
    expect(alert).not.toHaveTextContent('[object Object]')
  })

  it('renders a retry button and invokes onRetry when clicked', async () => {
    const i18nInstance = await createI18nInstance()
    const onRetry = vi.fn()
    render(<ErrorComponent error={undefined} onRetry={onRetry} />, { i18nInstance })

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

import { ApiErrorCode, JobFailedError, VocdoniApiError } from '@vocdoni/api-client'
import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import type { PublicationWait } from '~queries/process-checkout'
import { PublishDialog } from '~components/Process/Create/PublishReview/PublishDialog'
import type { ProcessCheckoutStart } from './ProcessCheckout'

const processId = '6650f0c0c0c0c0c0c0c0c0c0'

const state = vi.hoisted(() => ({
  wallet: undefined as unknown,
  checkout: {} as any,
  stripePromise: Promise.resolve({}) as Promise<any> | null,
  providerOptions: undefined as any,
  // Whether the Stripe elements say they painted (onReady)
  elementsReady: true,
}))

const api = vi.hoisted(() => ({
  checkout: vi.fn(),
  cancel: vi.fn(),
  getCheckout: vi.fn(),
  getPrice: vi.fn(),
  publish: vi.fn(),
  waitForPublication: vi.fn(),
  waitForJob: vi.fn(),
}))

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: '0xabc' }),
}))

vi.mock('~src/providers/ApiClientProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/providers/ApiClientProvider')>()),
  useApiClient: () => ({
    client: {
      elections: {
        publish: api.publish,
        checkout: (...args: unknown[]) => api.checkout(...args),
        getCheckout: (...args: unknown[]) => api.getCheckout(...args),
        cancelCheckout: (...args: unknown[]) => api.cancel(...args),
        getPrice: (...args: unknown[]) => api.getPrice(...args),
      },
      organizations: { getWallet: async () => state.wallet },
      jobs: { waitFor: (...args: unknown[]) => api.waitForJob(...args) },
    },
  }),
}))

vi.mock('~queries/process-checkout', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~queries/process-checkout')>()),
  // The real wait runs seconds of backoff; its own behaviour is covered in process-checkout.test.ts
  waitForPublication: (...args: unknown[]) => api.waitForPublication(...args),
}))

vi.mock('@stripe/react-stripe-js/checkout', async () => {
  const React = await import('react')
  return {
    CheckoutElementsProvider: ({ children, options }: { children: React.ReactNode; options: any }) => {
      state.providerOptions = options
      return React.createElement(React.Fragment, null, children)
    },
    useCheckoutElements: () => state.checkout,
    BillingAddressElement: ({ onReady }: { onReady?: () => void }) => {
      React.useEffect(() => {
        if (state.elementsReady) onReady?.()
      }, [onReady])
      return React.createElement('div', null, 'billing-address')
    },
    TaxIdElement: () => React.createElement('div', null, 'tax-id'),
    PaymentElement: ({ onReady }: { onReady?: () => void }) => {
      React.useEffect(() => {
        if (state.elementsReady) onReady?.()
      }, [onReady])
      return React.createElement('div', null, 'payment-element')
    },
  }
})

vi.mock('~components/Pricing/stripe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Pricing/stripe')>()),
  useStripePromise: () => state.stripePromise,
}))

const session = (overrides: Record<string, unknown> = {}) => ({
  clientSecret: 'cs_test',
  sessionId: 'cs_session',
  amountCents: 1000,
  currency: 'eur',
  ...overrides,
})

// Stripe's own total is VAT-inclusive: the pay button shows this figure
const readyCheckout = (confirm = vi.fn().mockResolvedValue({ type: 'success' })) => ({
  type: 'success',
  checkout: {
    confirm,
    total: {
      taxExclusive: { amount: '€1.00', minorUnitsAmount: 100 },
      total: { amount: '€6.05', minorUnitsAmount: 605 },
    },
  },
})

const apiError = (status: number, code?: number, data?: unknown) =>
  new VocdoniApiError(status, { error: 'refused', code, data }, 'refused', code, data)

// The checkout lives in the publish dialog; with no form (as on a return) it has no summary to go back to
const renderView = ({
  start = { kind: 'checkout' } as ProcessCheckoutStart,
  onPublished = vi.fn(),
  onClose = vi.fn(),
  successMs,
}: { start?: ProcessCheckoutStart; onPublished?: () => void; onClose?: () => void; successMs?: number } = {}) => {
  render(
    <TestMemoryRouter>
      <button type='button'>outside</button>
      <PublishDialog
        processId={processId}
        form={null}
        start={start}
        canTopUp
        onPublished={onPublished}
        successMs={successMs}
        onClose={onClose}
      />
    </TestMemoryRouter>
  )
  return { onPublished, onClose }
}

// The dialog's live region repeats the message of a wait or an outcome: queries for the message on
// screen leave it out
const visible = { ignore: 'script, style, [role=status]' }

// The pay button carries Stripe's VAT-inclusive total when Stripe has one
const payButton = () => screen.findByRole('button', { name: /^Pay .+ and publish$/ })

// The SDK's job wait throws once its limit passed: the clock is moved on as it does
let clockSpy: { mockRestore: () => void } | undefined
const jobWaitTimesOut =
  (message = 'Timed out waiting for job job-1 after 900000ms') =>
  async () => {
    const now = Date.now()
    clockSpy = vi.spyOn(Date, 'now').mockReturnValue(now + 15 * 60 * 1000 + 1)
    throw new Error(message)
  }

describe('ProcessCheckout', () => {
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    clockSpy?.mockRestore()
    sessionStorage.clear()
  })

  beforeEach(() => {
    // Reduced motion skips the success pause; the successMs test below pins the hand-off timing, and
    // PublishDialog.test.tsx runs the default pause.
    window.matchMedia = (q: string) =>
      ({ ...originalMatchMedia(q), matches: q.includes('prefers-reduced-motion: reduce') }) as MediaQueryList
    vi.clearAllMocks()
    state.wallet = { balanceCents: 0, currency: 'eur', history: [], pagination: {} }
    state.checkout = readyCheckout()
    state.stripePromise = Promise.resolve({})
    state.elementsReady = true
    api.getPrice.mockResolvedValue({
      lines: [],
      totalCents: 1000,
      currency: 'eur',
      quoteRecommended: false,
      quoteRequired: false,
    })
    api.checkout.mockResolvedValue(session())
    api.cancel.mockResolvedValue(undefined)
    api.getCheckout.mockResolvedValue({ status: 'pending', amountCents: 1000, currency: 'eur' })
    api.publish.mockResolvedValue({ jobId: 'job' })
    api.waitForPublication.mockResolvedValue('published' as PublicationWait)
    api.waitForJob.mockResolvedValue({ jobId: 'job-1', status: 'completed' })
  })

  describe('opening the checkout', () => {
    it('opens the checkout for the process with the locale and the wizard return route', async () => {
      renderView()

      await payButton()
      expect(api.checkout).toHaveBeenCalledWith(processId, {
        locale: 'en',
        returnURL: expect.stringMatching(/\/admin\/processes\/create\/return$/),
      })
      expect(state.providerOptions.clientSecret).toBe('cs_test')
    })

    it('opens the checkout once under StrictMode', async () => {
      render(
        <StrictMode>
          <TestMemoryRouter>
            <PublishDialog
              processId={processId}
              form={null}
              start={{ kind: 'checkout' }}
              canTopUp
              onPublished={vi.fn()}
              onClose={vi.fn()}
            />
          </TestMemoryRouter>
        </StrictMode>,
        // At the root, so React double-runs mount effects as the app's StrictMode does
        { reactStrictMode: true }
      )

      await payButton()
      expect(api.checkout).toHaveBeenCalledTimes(1)
    })
  })

  describe('after the payment', () => {
    it('waits for the publication, then hands off once the process is published', async () => {
      const user = userEvent.setup()
      const { onPublished } = renderView()

      await user.click(await payButton())

      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForPublication).toHaveBeenCalledTimes(1)
      expect(api.publish).not.toHaveBeenCalled()
    })

    it('shows the waiting state while the publication is awaited, and reads the payment as it waits', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      const { onPublished } = renderView()

      await user.click(await payButton())

      expect(await screen.findByText('Payment received. Publishing your voting process…', visible)).toBeInTheDocument()
      // The dialog remounts as a modal: its new live region is born filled, so the message also describes it
      expect(screen.getByRole('status')).toHaveTextContent('Payment received. Publishing your voting process…')
      await waitFor(() =>
        expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
          'Payment received. Publishing your voting process…'
        )
      )
      expect(onPublished).not.toHaveBeenCalled()
      expect(typeof api.waitForPublication.mock.calls[0][1].readPayment).toBe('function')
    })

    it('never calls a payment Stripe accepted here unpaid because its session still reads open', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      renderView()

      await user.click(await payButton())

      await waitFor(() => expect(api.waitForPublication).toHaveBeenCalled())
      expect(api.waitForPublication.mock.calls[0][1].openGraceMs).toBe(Infinity)
    })

    it('keeps the open-session grace for a return, where the payment is not known', async () => {
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      renderView({ start: { kind: 'return' } })

      await waitFor(() => expect(api.waitForPublication).toHaveBeenCalled())
      expect(api.waitForPublication.mock.calls[0][1].openGraceMs).toBeUndefined()
    })

    it('says the payment is confirmed only when the payment reads as paid, on timeout', async () => {
      const user = userEvent.setup()
      api.getCheckout.mockResolvedValue({ status: 'paid', amountCents: 1000, currency: 'eur' })
      api.waitForPublication.mockImplementationOnce(async (_isPublished, options) => {
        await options.readPayment()
        return 'timeout'
      })
      renderView()

      await user.click(await payButton())

      expect(
        await screen.findByText(
          'Your payment is confirmed and the voting process publishes shortly. If it does not, publish it again: it is paid from your wallet.',
          visible
        )
      ).toBeInTheDocument()
    })

    it('gives neutral timeout copy when the payment is not confirmed as paid', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockResolvedValueOnce('timeout')
      renderView()

      await user.click(await payButton())

      expect(
        await screen.findByText(
          'The voting process is still being published. If it does not appear shortly, publish it again: it is paid from your wallet.',
          visible
        )
      ).toBeInTheDocument()
      expect(screen.queryByText(/Your payment is confirmed/, visible)).not.toBeInTheDocument()
    })

    it('publishes again from the timeout, and waits for the process once more', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockResolvedValueOnce('timeout').mockResolvedValue('published')
      const { onPublished } = renderView()

      await user.click(await payButton())
      await user.click(await screen.findByRole('button', { name: 'Publish again' }))

      expect(api.publish).toHaveBeenCalledWith(processId)
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
    })

    it('says the payment is still being confirmed for a delayed method', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockResolvedValue('unconfirmed')
      renderView()

      await user.click(await payButton())

      expect(await screen.findByText(/Your payment is still being confirmed/, visible)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Publish again' })).not.toBeInTheDocument()
    })

    it('returns to the checkout with a message when the payment did not go through', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockResolvedValueOnce('unpaid')
      renderView()

      await user.click(await payButton())

      expect(await screen.findByText('The payment did not go through. You can try again.', visible)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Try again' }))

      expect(api.checkout).toHaveBeenCalledTimes(2)
      expect(await payButton()).toBeInTheDocument()
    })
  })

  describe('while it publishes and once it has', () => {
    it('lists the payment as done and the publication as under way after a payment', async () => {
      const user = userEvent.setup()
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      renderView()

      await user.click(await payButton())

      expect(await screen.findByText('Payment received', visible)).toBeInTheDocument()
      expect(screen.getByText('Publishing the vote…', visible)).toBeInTheDocument()
      expect(
        screen.getByText(
          "We'll take you to the vote as soon as it is published. Please be patient, it can take a moment.",
          visible
        )
      ).toBeInTheDocument()
      // Paid by now: the wait is for the publication, not for a top-up
      expect(screen.getByText('Publish voting process')).toBeInTheDocument()
      expect(screen.queryByText('Top up and publish')).not.toBeInTheDocument()
    })

    it('lists only the publication when nothing was paid', async () => {
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      renderView({ start: { kind: 'publishing' } })

      expect(await screen.findByText('Publishing the vote…', visible)).toBeInTheDocument()
      expect(screen.queryByText('Payment received', visible)).not.toBeInTheDocument()
      expect(
        screen.getByText(
          "We'll take you to the vote as soon as it is published. Please be patient, it can take a moment.",
          visible
        )
      ).toBeInTheDocument()
    })

    it('shows "Vote published", announces it, and hands off only after the beat', async () => {
      // Only timers are faked: findByText would wait on a faked setTimeout
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        const { onPublished } = renderView({ start: { kind: 'publishing' }, successMs: 300 })
        await act(() => vi.advanceTimersByTimeAsync(0))

        expect(screen.getByText('Vote published', visible)).toBeInTheDocument()
        expect(screen.getByRole('status')).toHaveTextContent('Vote published')
        // Still showing: the hand-off waits for the beat, and the dialog cannot be dismissed meanwhile
        await act(() => vi.advanceTimersByTimeAsync(299))
        expect(onPublished).not.toHaveBeenCalled()
        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

        await act(() => vi.advanceTimersByTimeAsync(1))
        expect(onPublished).toHaveBeenCalledTimes(1)
        expect(onPublished).toHaveBeenCalledWith(processId)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('returning from a redirect', () => {
    it('reopens in the waiting state without opening a new checkout', async () => {
      const { onPublished } = renderView({ start: { kind: 'return' } })

      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.checkout).not.toHaveBeenCalled()
    })

    it('shows the neutral copy on return until a read says the payment is paid', async () => {
      api.getCheckout.mockResolvedValue({ status: 'paid', amountCents: 1000, currency: 'eur' })
      let read: (() => Promise<unknown>) | undefined
      api.waitForPublication.mockImplementation(
        (_isPublished: unknown, options: { readPayment: () => Promise<unknown> }) => {
          read = options.readPayment
          return new Promise(() => undefined)
        }
      )
      renderView({ start: { kind: 'return' } })

      expect(await screen.findByText('Publishing your voting process…', visible)).toBeInTheDocument()
      expect(screen.queryByText('Payment received. Publishing your voting process…', visible)).not.toBeInTheDocument()
      await act(async () => {
        await read?.()
      })
      expect(await screen.findByText('Payment received. Publishing your voting process…', visible)).toBeInTheDocument()
    })
  })

  describe('a process the wizard published', () => {
    it('hands off once its publish job completes, without polling the process', async () => {
      const { onPublished } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForJob).toHaveBeenCalledWith('job-1', expect.objectContaining({ timeoutMs: 15 * 60 * 1000 }))
      expect(api.waitForPublication).not.toHaveBeenCalled()
    })

    it('reports a failed publish job at once, with the job error', async () => {
      api.waitForJob.mockRejectedValue(
        new JobFailedError({ jobId: 'job-1', status: 'failed', errors: ['the chain rejected the process'] } as any)
      )
      const { onPublished } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      expect(await screen.findByText('the chain rejected the process')).toBeInTheDocument()
      expect(onPublished).not.toHaveBeenCalled()
      expect(screen.queryByText(/still being published/, visible)).not.toBeInTheDocument()
    })

    it('leads a raw error with a translated sentence and offers a way out', async () => {
      api.waitForJob.mockRejectedValue(
        new JobFailedError({ jobId: 'job-1', status: 'failed', errors: ['boom'] } as any)
      )
      const { onClose } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      expect(await screen.findByText('The vote could not be published.')).toBeInTheDocument()
      expect(screen.getByText('boom')).toBeInTheDocument()
      // No summary on this route: the footer closes, besides the close button in the corner
      const closes = screen.getAllByRole('button', { name: 'Close' })
      expect(closes).toHaveLength(2)
      await userEvent.setup().click(closes.at(-1)!)
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('polls the process when reading the job fails transiently, and hands off once it is published', async () => {
      api.waitForJob.mockRejectedValue(new VocdoniApiError(502, null, 'bad gateway'))
      const { onPublished } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForPublication).toHaveBeenCalledTimes(1)
      expect(api.waitForPublication.mock.calls[0][1].readPayment).toBeUndefined()
    })

    it('ends in the error step when reading the job is refused for good (404)', async () => {
      api.waitForJob.mockRejectedValue(new VocdoniApiError(404, null, 'no such job'))
      const { onPublished } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      expect(await screen.findByText(/no such job/)).toBeInTheDocument()
      expect(onPublished).not.toHaveBeenCalled()
      expect(api.waitForPublication).not.toHaveBeenCalled()
    })

    it('shows the neutral timeout when its publish job is still running after the limit', async () => {
      api.waitForJob.mockImplementation(jobWaitTimesOut())
      renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      expect(await screen.findByText(/The voting process is still being published/, visible)).toBeInTheDocument()
    })

    it('waits on the job of a publish from the timeout, not on the process', async () => {
      const user = userEvent.setup()
      api.waitForJob.mockImplementationOnce(jobWaitTimesOut())
      api.publish.mockResolvedValue({ jobId: 'job-2' })
      const { onPublished } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

      await user.click(await screen.findByRole('button', { name: 'Publish again' }))

      await waitFor(() => expect(api.waitForJob).toHaveBeenLastCalledWith('job-2', expect.anything()))
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
    })

    it('waits for the process without reading a payment or opening a checkout', async () => {
      const { onPublished } = renderView({ start: { kind: 'publishing' } })

      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForPublication.mock.calls[0][1].readPayment).toBeUndefined()
      expect(api.checkout).not.toHaveBeenCalled()
    })

    it('does not say the payment is confirmed when its wait times out', async () => {
      api.waitForPublication.mockResolvedValueOnce('timeout')
      renderView({ start: { kind: 'publishing' } })

      expect(await screen.findByText(/The voting process is still being published/, visible)).toBeInTheDocument()
    })
  })

  describe('an open top-up that refused the publish', () => {
    it('offers to resume the payment or to cancel it', async () => {
      renderView({ start: { kind: 'conflict' } })

      expect(await screen.findByRole('button', { name: 'Resume payment' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancel the open payment' })).toBeInTheDocument()
      expect(api.checkout).not.toHaveBeenCalled()
    })

    it('resumes the open session when asked to', async () => {
      const user = userEvent.setup()
      renderView({ start: { kind: 'conflict' } })

      await user.click(await screen.findByRole('button', { name: 'Resume payment' }))

      expect(api.checkout).toHaveBeenCalledTimes(1)
      expect(await payButton()).toBeInTheDocument()
    })

    it('cancels the open payment, then publishes again from the wallet', async () => {
      const user = userEvent.setup()
      const { onPublished } = renderView({ start: { kind: 'conflict' } })

      await user.click(await screen.findByRole('button', { name: 'Cancel the open payment' }))

      await waitFor(() => expect(api.cancel).toHaveBeenCalledTimes(1))
      expect(api.publish).toHaveBeenCalledWith(processId)
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForPublication).not.toHaveBeenCalled()
    })

    it('publishes from the wallet when there is no open payment left to cancel', async () => {
      const user = userEvent.setup()
      api.cancel.mockRejectedValue(apiError(404))
      const { onPublished } = renderView({ start: { kind: 'conflict' } })

      await user.click(await screen.findByRole('button', { name: 'Cancel the open payment' }))

      await waitFor(() => expect(api.publish).toHaveBeenCalledWith(processId))
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
    })
  })

  describe('refusals of the checkout', () => {
    it('publishes once from the wallet when the wallet now covers the price (400)', async () => {
      api.checkout.mockRejectedValue(apiError(400))
      const { onPublished } = renderView()

      await waitFor(() => expect(api.publish).toHaveBeenCalledWith(processId))
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
      expect(api.waitForPublication).not.toHaveBeenCalled()
    })

    it('shows the refusal, rather than reopening the checkout, when the wallet publish is refused again', async () => {
      api.checkout.mockRejectedValue(apiError(400))
      api.publish.mockRejectedValue(
        apiError(402, ApiErrorCode.PaymentRequired, {
          lines: [],
          totalCents: 1000,
          balanceCents: 0,
          shortfallCents: 1000,
        })
      )
      renderView()

      expect(await screen.findByText(/needs €10 more/)).toBeInTheDocument()
      expect(api.publish).toHaveBeenCalledTimes(1)
      expect(api.checkout).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('button', { name: /and publish/ })).not.toBeInTheDocument()
      expect(await screen.findByRole('link', { name: 'Open wallet' })).toHaveAttribute(
        'href',
        '/admin/settings/billing'
      )
    })

    it('publishes a payment that reads as paid on a 409 (40177)', async () => {
      const conflict = apiError(409, ApiErrorCode.PaymentSessionConflict)
      api.checkout.mockRejectedValue(conflict)
      api.getCheckout.mockResolvedValue({ status: 'paid', amountCents: 1000, currency: 'eur' })
      const { onPublished } = renderView()

      await waitFor(() => expect(api.publish).toHaveBeenCalledWith(processId))
      await waitFor(() => expect(onPublished).toHaveBeenCalledWith(processId))
    })

    it('ends in the error step, after one publish, when the publish of a paid payment is refused (40178)', async () => {
      api.checkout.mockRejectedValue(apiError(409, ApiErrorCode.PaymentSessionConflict))
      api.getCheckout.mockResolvedValue({ status: 'paid', amountCents: 1000, currency: 'eur' })
      api.publish.mockRejectedValue(
        apiError(402, ApiErrorCode.PaymentRequired, {
          lines: [],
          totalCents: 1000,
          balanceCents: 0,
          shortfallCents: 1000,
        })
      )
      renderView()

      expect(await screen.findByText(/needs €10 more/)).toBeInTheDocument()
      expect(api.publish).toHaveBeenCalledTimes(1)
      expect(api.checkout).toHaveBeenCalledTimes(1)
    })

    it('waits for the outcome of a completed payment on a 409 (40177), without charging again', async () => {
      api.waitForPublication.mockReturnValue(new Promise(() => undefined))
      api.checkout.mockRejectedValue(apiError(409, ApiErrorCode.PaymentSessionConflict))
      api.getCheckout.mockResolvedValue({
        status: 'pending',
        amountCents: 1000,
        currency: 'eur',
        sessionStatus: 'complete',
        sessionPaymentStatus: 'paid',
      })
      renderView()

      expect(await screen.findByText('Payment received. Publishing your voting process…', visible)).toBeInTheDocument()
      expect(api.publish).not.toHaveBeenCalled()
    })

    it('shows the backend message when a 409 leaves nothing to wait for', async () => {
      api.checkout.mockRejectedValue(apiError(409, ApiErrorCode.PaymentSessionConflict))
      api.getCheckout.mockRejectedValue(apiError(404))
      renderView()

      expect(await screen.findByText(/cannot be published right now/)).toBeInTheDocument()
    })

    it('explains a refusal only a custom quote can settle (422 / 40176)', async () => {
      api.checkout.mockRejectedValue(apiError(422, ApiErrorCode.QuoteRequired))
      renderView()

      expect(
        await screen.findByText(
          'Voting processes with more than 50,000 voters need a custom quote. Contact us to publish this one.'
        )
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /and publish/ })).not.toBeInTheDocument()
    })
  })

  it('cannot be closed while the publication is awaited', async () => {
    api.waitForJob.mockReturnValue(new Promise(() => undefined))
    const { onClose } = renderView({ start: { kind: 'publishing', jobId: 'job-1' } })

    expect(await screen.findByText('Publishing your voting process…', visible)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await userEvent.setup().keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })
})

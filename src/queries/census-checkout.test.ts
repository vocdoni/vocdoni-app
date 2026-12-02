import { ApiErrorCode, VocdoniApiError } from '@vocdoni/api-client'
import type { WalletLedgerEntry } from '@vocdoni/api-types'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement, type ReactNode } from 'react'
import {
  censusPaymentIds,
  censusTopUpIds,
  useCensusCheckout,
  useReadWalletHistory,
  waitForCensusPayment,
} from './census-checkout'

const mockCensusCheckout = vi.hoisted(() => vi.fn())
const mockGetWallet = vi.hoisted(() => vi.fn())

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ currentAddress: '0x1234' }),
}))

vi.mock('~src/providers/ApiClientProvider', () => ({
  useApiClient: () => ({
    client: { elections: { censusCheckout: mockCensusCheckout }, organizations: { getWallet: mockGetWallet } },
  }),
}))

const processId = '6650f0c0c0c0c0c0c0c0c0c0'

const queryClient = new QueryClient()
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children)

const entry = (overrides: Partial<WalletLedgerEntry>): WalletLedgerEntry => ({
  id: 'e1',
  orgAddress: '0x1234',
  amountCents: -500,
  kind: 'payment',
  processId,
  createdAt: '2026-10-01T10:00:00Z',
  ...overrides,
})

// A clock that only moves when the poller sleeps, so the time limit is exact and instant
const fakeClock = () => {
  let time = 0
  const sleeps: number[] = []
  return {
    sleeps,
    now: () => time,
    sleep: async (ms: number) => {
      sleeps.push(ms)
      time += ms
    },
  }
}

describe('useCensusCheckout', () => {
  beforeEach(() => {
    mockCensusCheckout.mockReset()
  })

  it('buys the census room through the SDK, with the locale and the return URL', async () => {
    mockCensusCheckout.mockResolvedValue({ amountCents: 500, currency: 'eur', clientSecret: '', sessionId: '' })
    const { result } = renderHook(() => useCensusCheckout(), { wrapper })

    result.current.mutate({ processId, censusSize: 1200, locale: 'es', returnURL: 'https://app.test/return' })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockCensusCheckout).toHaveBeenCalledWith(processId, {
      censusSize: 1200,
      locale: 'es',
      returnURL: 'https://app.test/return',
    })
  })

  it('refuses a process id that is not one, before any request', async () => {
    const { result } = renderHook(() => useCensusCheckout(), { wrapper })

    result.current.mutate({ processId: 'processes/x/../../wallet', censusSize: 10, returnURL: 'https://app.test' })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockCensusCheckout).not.toHaveBeenCalled()
  })

  it('surfaces the refusal of the backend', async () => {
    const refusal = new VocdoniApiError(
      402,
      { error: 'no room', code: ApiErrorCode.SpendCapReached },
      'no room',
      ApiErrorCode.SpendCapReached
    )
    mockCensusCheckout.mockRejectedValue(refusal)
    const { result } = renderHook(() => useCensusCheckout(), { wrapper })

    result.current.mutate({ processId, censusSize: 10, returnURL: 'https://app.test' })

    await waitFor(() => expect(result.current.error).toBe(refusal))
  })
})

describe('useReadWalletHistory', () => {
  beforeEach(() => {
    mockGetWallet.mockReset()
  })

  it('reads the first page of the ledger of the selected organization', async () => {
    mockGetWallet.mockResolvedValue({ balanceCents: 0, currency: 'eur', history: [entry({ id: 'h1' })] })
    const { result } = renderHook(() => useReadWalletHistory(), { wrapper })

    await expect(result.current()).resolves.toEqual([entry({ id: 'h1' })])
    expect(mockGetWallet).toHaveBeenCalledWith('0x1234', { page: 1, limit: 10 })
  })
})

describe('censusPaymentIds', () => {
  it('lists the payments of the process only', () => {
    const history = [
      entry({ id: 'p1' }),
      entry({ id: 'p2', processId: '6650f0c0c0c0c0c0c0c0c0c1' }),
      entry({ id: 't1', kind: 'topup', amountCents: 5000, processId: undefined }),
    ]

    expect(censusPaymentIds(history, processId)).toEqual(['p1'])
  })
})

describe('censusTopUpIds', () => {
  it('lists the top-ups only', () => {
    const history = [
      entry({ id: 'p1' }),
      entry({ id: 't1', kind: 'topup', amountCents: 5000, processId: undefined }),
      entry({ id: 'r1', kind: 'refund' }),
    ]

    expect(censusTopUpIds(history)).toEqual(['t1'])
  })
})

describe('waitForCensusPayment', () => {
  it('resolves with the new payment once it appears in the ledger', async () => {
    const clock = fakeClock()
    const readHistory = vi
      .fn()
      .mockResolvedValueOnce([entry({ id: 'old' })])
      .mockResolvedValueOnce([entry({ id: 'old' })])
      .mockResolvedValueOnce([entry({ id: 'new', amountCents: -1200 }), entry({ id: 'old' })])

    const outcome = await waitForCensusPayment(readHistory, processId, ['old'], clock)

    expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'new', amountCents: -1200 }) })
    expect(readHistory).toHaveBeenCalledTimes(3)
  })

  it('ignores payments of other processes and debits that are not payments', async () => {
    const clock = fakeClock()
    const readHistory = vi
      .fn()
      .mockResolvedValueOnce([
        entry({ id: 'other', processId: '6650f0c0c0c0c0c0c0c0c0c1' }),
        entry({ id: 'refund', kind: 'refund' }),
      ])
      .mockResolvedValueOnce([entry({ id: 'mine' })])

    const outcome = await waitForCensusPayment(readHistory, processId, [], clock)

    expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'mine' }) })
    expect(readHistory).toHaveBeenCalledTimes(2)
  })

  it('backs off from 2 s up to 10 s', async () => {
    const clock = fakeClock()
    const readHistory = vi.fn().mockResolvedValue([])

    await waitForCensusPayment(readHistory, processId, [], { ...clock, timeoutMs: 60_000 })

    expect(clock.sleeps.slice(0, 5)).toEqual([2000, 3000, 4500, 6750, 10000])
    expect(Math.max(...clock.sleeps)).toBe(10000)
  })

  it('times out after two minutes without a payment', async () => {
    const clock = fakeClock()
    const readHistory = vi.fn().mockResolvedValue([])

    const outcome = await waitForCensusPayment(readHistory, processId, [], clock)

    expect(outcome).toEqual({ status: 'timeout' })
    expect(clock.now()).toBeLessThanOrEqual(2 * 60 * 1000)
    expect(clock.now()).toBeGreaterThan(2 * 60 * 1000 - 10000)
  })

  it('keeps polling through a failed read', async () => {
    const clock = fakeClock()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const readHistory = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce([entry({ id: 'new' })])

    const outcome = await waitForCensusPayment(readHistory, processId, [], clock)

    expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'new' }) })
  })

  it('stops at once on a permanent refusal of the wallet', async () => {
    const clock = fakeClock()
    const readHistory = vi.fn().mockRejectedValue(new VocdoniApiError(403, { error: 'forbidden' }, 'forbidden'))

    await expect(waitForCensusPayment(readHistory, processId, [], clock)).rejects.toThrow('forbidden')
    expect(readHistory).toHaveBeenCalledTimes(1)
  })

  it('resolves to undefined when aborted', async () => {
    const controller = new AbortController()
    const readHistory = vi.fn().mockImplementation(async () => {
      controller.abort()
      return []
    })

    const outcome = await waitForCensusPayment(readHistory, processId, [], {
      signal: controller.signal,
      sleep: async () => undefined,
    })

    expect(outcome).toBeUndefined()
    expect(readHistory).toHaveBeenCalledTimes(1)
  })

  it('does not recover when aborted during a ledger read after the grace period, and resolves to undefined', async () => {
    const clock = fakeClock()
    const topUp = entry({ id: 't-new', kind: 'topup', amountCents: 300, processId: undefined })
    const controller = new AbortController()
    let reads = 0
    // The view is left while the third read is in flight, after the top-up has waited out the grace period
    const readHistory = vi.fn(async () => {
      reads++
      if (reads === 3) controller.abort()
      return [topUp]
    })
    const recover = vi.fn().mockResolvedValue({ status: 'bought', amountCents: 300, currency: 'eur' })

    const outcome = await waitForCensusPayment(readHistory, processId, [], {
      ...clock,
      signal: controller.signal,
      knownTopUpIds: [],
      topUpAmountCents: 300,
      recover,
    })

    expect(outcome).toBeUndefined()
    expect(recover).not.toHaveBeenCalled()
  })

  describe('recovery of a top-up credited without a debit', () => {
    const topUp = entry({ id: 't-new', kind: 'topup', amountCents: 300, processId: undefined })
    const payment = entry({ id: 'p-new', amountCents: -300 })

    it('calls the checkout again once the top-up has waited the grace period, and returns what it bought', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([topUp])
      const recover = vi.fn().mockResolvedValue({ status: 'bought', amountCents: 300, currency: 'eur' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'bought', amountCents: 300, currency: 'eur' })
      expect(recover).toHaveBeenCalledTimes(1)
      // The top-up is first read at 2 s, so the recovery waits until 5 s have passed since then
      expect(clock.now()).toBeGreaterThanOrEqual(7000)
    })

    it('resolves paid, and does not recover, when the payment follows the top-up within the grace period', async () => {
      const clock = fakeClock()
      const readHistory = vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([topUp])
        .mockResolvedValueOnce([payment, topUp])
      const recover = vi.fn()

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'p-new' }) })
      expect(recover).not.toHaveBeenCalled()
    })

    it('does not recover without the snapshot of the top-ups', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn()

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        recover,
      })

      expect(outcome).toEqual({ status: 'timeout' })
      expect(recover).not.toHaveBeenCalled()
    })

    it('does not recover for a top-up that was already in the snapshot', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn()

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        knownTopUpIds: ['t-new'],
        recover,
      })

      expect(outcome).toEqual({ status: 'timeout' })
      expect(recover).not.toHaveBeenCalled()
    })

    it('does not recover for a new top-up of another amount, even after the grace period', async () => {
      const clock = fakeClock()
      const otherAmount = entry({ id: 't-other', kind: 'topup', amountCents: 5000, processId: undefined })
      const readHistory = vi.fn().mockResolvedValue([otherAmount])
      const recover = vi.fn()

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'timeout' })
      expect(recover).not.toHaveBeenCalled()
    })

    it('recovers for a new top-up of the amount of this payment, not for another one next to it', async () => {
      const clock = fakeClock()
      const otherAmount = entry({ id: 't-other', kind: 'topup', amountCents: 5000, processId: undefined })
      const readHistory = vi.fn().mockResolvedValue([otherAmount, topUp])
      const recover = vi.fn().mockResolvedValue({ status: 'bought', amountCents: 300, currency: 'eur' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'bought', amountCents: 300, currency: 'eur' })
      expect(recover).toHaveBeenCalledTimes(1)
    })

    it('does not recover without the amount of this payment, even with the snapshot of the top-ups', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn()

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        knownTopUpIds: [],
        recover,
      })

      expect(outcome).toEqual({ status: 'timeout' })
      expect(recover).not.toHaveBeenCalled()
    })

    it('recovers again after a recovery that answers nothing, and returns what it bought', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ status: 'bought', amountCents: 300, currency: 'eur' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'bought', amountCents: 300, currency: 'eur' })
      expect(recover).toHaveBeenCalledTimes(2)
    })

    it('keeps polling when the recovery rejects, and retries it until the deadline', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn().mockRejectedValue(new Error('network down'))

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'timeout' })
      expect(recover.mock.calls.length).toBeGreaterThan(1)
      // At most one retry per read: a retry never skips the sleep between polls
      expect(recover.mock.calls.length).toBeLessThan(readHistory.mock.calls.length)
    })

    it('calls the recovery once for a permanent refusal, and still resolves paid when the debit lands', async () => {
      const clock = fakeClock()
      let reads = 0
      const readHistory = vi.fn(async () => {
        reads++
        return reads < 5 ? [topUp] : [payment, topUp]
      })
      // A 409 can mean the backend's own debit has just landed: the ledger entry still ends the wait
      const recover = vi.fn().mockRejectedValue(new VocdoniApiError(409, { error: 'conflict' }, 'conflict'))

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'p-new' }) })
      expect(recover).toHaveBeenCalledTimes(1)
    })

    it('recovers a later top-up after a short recovery for an earlier one of the same amount, and returns what it bought', async () => {
      const clock = fakeClock()
      const other = entry({ id: 't-other', kind: 'topup', amountCents: 300, processId: undefined })
      let reads = 0
      // Another admin's top-up of the same amount is in the ledger from the start; this one is credited later
      const readHistory = vi.fn(async () => {
        reads++
        return reads < 4 ? [other] : [topUp, other]
      })
      const recover = vi
        .fn()
        .mockResolvedValueOnce({ status: 'short' })
        .mockResolvedValueOnce({ status: 'bought', amountCents: 300, currency: 'eur' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'bought', amountCents: 300, currency: 'eur' })
      expect(recover).toHaveBeenCalledTimes(2)
    })

    it('keeps waiting after a short recovery, and resolves paid when this payment lands', async () => {
      const clock = fakeClock()
      let reads = 0
      // Another top-up leaves the wallet short for this room; this payment's own debit lands later
      const readHistory = vi.fn(async () => {
        reads++
        return reads < 5 ? [topUp] : [payment, topUp]
      })
      const recover = vi.fn().mockResolvedValue({ status: 'short' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'paid', entry: expect.objectContaining({ id: 'p-new' }) })
      expect(recover).toHaveBeenCalledTimes(1)
    })

    it('resolves short at the deadline when nothing else is paid, and recovers only once', async () => {
      const clock = fakeClock()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn().mockResolvedValue({ status: 'short' })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        timeoutMs: 60_000,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'short' })
      expect(recover).toHaveBeenCalledTimes(1)
    })

    it('returns a bought recovery even when the wait was aborted during it', async () => {
      const clock = fakeClock()
      const controller = new AbortController()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn(async () => {
        controller.abort()
        return { status: 'bought', amountCents: 300, currency: 'eur' } as const
      })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        signal: controller.signal,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toEqual({ status: 'bought', amountCents: 300, currency: 'eur' })
      expect(recover).toHaveBeenCalledTimes(1)
    })

    it('resolves to undefined when aborted during a recovery that did not buy the room', async () => {
      const clock = fakeClock()
      const controller = new AbortController()
      const readHistory = vi.fn().mockResolvedValue([topUp])
      const recover = vi.fn(async () => {
        controller.abort()
        return { status: 'short' } as const
      })

      const outcome = await waitForCensusPayment(readHistory, processId, [], {
        ...clock,
        signal: controller.signal,
        knownTopUpIds: [],
        topUpAmountCents: 300,
        recover,
      })

      expect(outcome).toBeUndefined()
      expect(recover).toHaveBeenCalledTimes(1)
    })
  })
})

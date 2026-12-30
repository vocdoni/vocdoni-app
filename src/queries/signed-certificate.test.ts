import { VocdoniApiError } from '@vocdoni/api-client'
import { buyOnceCredited, walletShortfall } from './signed-certificate'

const short = new VocdoniApiError(402, null, 'wallet short', 40178, { shortfallCents: 2900 })
const paid = { amountCents: 3900, currency: 'eur' }

// A clock that only moves when the poller sleeps, so the time limit is exact and instant
const fakeClock = () => {
  let time = 0
  return { now: () => time, sleep: async (ms: number) => void (time += ms) }
}

describe('walletShortfall', () => {
  it('reads what the wallet lacks from a 40178 only', () => {
    expect(walletShortfall(short)).toBe(2900)
    expect(walletShortfall(new VocdoniApiError(402, null, 'cap', 40183))).toBeUndefined()
    expect(walletShortfall(new VocdoniApiError(402, null, 'no data', 40178))).toBeUndefined()
  })
})

describe('buyOnceCredited', () => {
  it('retries while the wallet is short or the backend fails, until the debit goes through', async () => {
    const buy = vi
      .fn()
      .mockRejectedValueOnce(short)
      .mockRejectedValueOnce(new VocdoniApiError(503, null, 'busy', 50302))
      .mockResolvedValue(paid)

    await expect(buyOnceCredited(buy, fakeClock())).resolves.toBe('paid')
    expect(buy).toHaveBeenCalledTimes(3)
  })

  it('times out while the wallet stays short', async () => {
    const buy = vi.fn().mockRejectedValue(short)

    await expect(buyOnceCredited(buy, { ...fakeClock(), intervalMs: 1000, timeoutMs: 3000 })).resolves.toBe('timeout')
    expect(buy).toHaveBeenCalledTimes(4)
  })

  it('gives up at once on a refusal no wait changes', async () => {
    const refusal = new VocdoniApiError(409, null, 'conflict', 40177)
    const buy = vi.fn().mockRejectedValue(refusal)

    await expect(buyOnceCredited(buy, fakeClock())).rejects.toBe(refusal)
    expect(buy).toHaveBeenCalledTimes(1)
  })

  it('stops once the view is left', async () => {
    const controller = new AbortController()
    const buy = vi.fn().mockImplementation(async () => {
      controller.abort()
      throw short
    })

    await expect(buyOnceCredited(buy, { ...fakeClock(), signal: controller.signal })).resolves.toBeUndefined()
    expect(buy).toHaveBeenCalledTimes(1)
  })
})

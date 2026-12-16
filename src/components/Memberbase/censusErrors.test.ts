import { ApiErrorCode } from '@vocdoni/api-client'
import type { TFunction } from 'i18next'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { censusWriteErrorMessage } from './censusErrors'

// Renders the default English copy with its interpolations, so assertions read like the UI.
const t = ((_key: string, { defaultValue, ...values }: Record<string, string>) =>
  defaultValue.replace(/{{(\w+)}}/g, (_, name) => values[name])) as unknown as TFunction

const apiError = (code: number, data?: unknown) =>
  new ApiError({ error: 'raw backend message', code, data }, new Response(null, { status: 400 }))

const growth = {
  processId: '6650f0c0c0c0c0c0c0c0c0c0',
  lines: [],
  totalCents: 31000,
  paidCents: 29000,
  dueCents: 2000,
  censusSize: 700,
  currency: 'eur',
}

describe('censusWriteErrorMessage', () => {
  it('explains a 402 quote as a payment message', () => {
    const result = censusWriteErrorMessage(t, apiError(ApiErrorCode.PaymentRequired, growth))
    expect(result).toEqual({ message: expect.stringContaining('beyond what was paid for'), payment: true })
  })

  it('explains a member who already signed for a vote in progress', () => {
    const result = censusWriteErrorMessage(t, apiError(ErrorCode.CensusMemberAlreadySignedFor))
    expect(result).toEqual({
      message: expect.stringContaining('already have their ballot in a vote in progress'),
      payment: false,
    })
  })

  it('leaves other errors to the caller', () => {
    expect(censusWriteErrorMessage(t, apiError(ErrorCode.UserNotVerified))).toBeUndefined()
    expect(censusWriteErrorMessage(t, new Error('network down'))).toBeUndefined()
  })
})

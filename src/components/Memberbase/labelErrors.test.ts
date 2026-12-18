import type { TFunction } from 'i18next'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { labelNameErrorMessage, labelWriteErrorMessage } from './labelErrors'

// Renders the default English copy with its interpolations, so assertions read like the UI.
const t = ((_key: string, { defaultValue, ...values }: Record<string, string>) =>
  defaultValue.replace(/{{(\w+)}}/g, (_, name) => values[name])) as unknown as TFunction

const apiError = (code: number, error = 'raw backend message') =>
  new ApiError({ error, code }, new Response(null, { status: 400 }))

describe('labelWriteErrorMessage', () => {
  it('explains a duplicate name', () => {
    expect(labelWriteErrorMessage(t, apiError(ErrorCode.LabelNameAlreadyExists))).toBe(
      'You already have a label with this name.'
    )
  })

  it('explains a full set of labels', () => {
    expect(labelWriteErrorMessage(t, apiError(ErrorCode.MaxLabelsReached))).toContain('limit of labels')
  })

  it('explains a label that was deleted elsewhere', () => {
    const missing = 'invalid data provided: label not found'
    expect(labelWriteErrorMessage(t, apiError(ErrorCode.InvalidData, missing))).toBe(
      'This label no longer exists. It may have been deleted elsewhere.'
    )
    expect(labelWriteErrorMessage(t, apiError(ErrorCode.InvalidData, 'invalid data provided: unknown label'))).toBe(
      'This label no longer exists. It may have been deleted elsewhere.'
    )
  })

  it('leaves other invalid data to the caller', () => {
    expect(
      labelWriteErrorMessage(t, apiError(ErrorCode.InvalidData, 'invalid data provided: too many label ids'))
    ).toBeUndefined()
    expect(
      labelWriteErrorMessage(t, apiError(ErrorCode.InvalidData, 'invalid data provided: no label to add or remove'))
    ).toBeUndefined()
  })

  it('does not take a message that only mentions a label as a missing one', () => {
    expect(
      labelWriteErrorMessage(t, apiError(ErrorCode.InvalidData, 'invalid data provided: unknown label in filter'))
    ).toBeUndefined()
  })

  it('leaves other errors to the caller', () => {
    expect(labelWriteErrorMessage(t, apiError(ErrorCode.UserNotVerified))).toBeUndefined()
    expect(labelWriteErrorMessage(t, new Error('network down'))).toBeUndefined()
  })
})

describe('labelNameErrorMessage', () => {
  it('explains each name error', () => {
    expect(labelNameErrorMessage(t, 'required')).toBe('The label needs a name.')
    expect(labelNameErrorMessage(t, 'too_long')).toBe('The name is too long. Keep it to 28 characters or fewer.')
    expect(labelNameErrorMessage(t, 'invalid')).toContain('not allowed')
    expect(labelNameErrorMessage(t, 'duplicate')).toBe('You already have a label with this name.')
  })
})

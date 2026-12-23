import { useMutation } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '~src/test-utils'
import { VerificationPending } from './Verify'

// Kept apart from Verify.test.tsx, which mocks PinInput: what a paste does depends on the real one.
const verifyAsyncMock = vi.fn()

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => ({ mailVerify: useMutation({ mutationFn: (variables: unknown) => verifyAsyncMock(variables) }) }),
}))

vi.mock('~components/Auth/authQueries', () => ({
  useResendVerificationMail: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false }),
}))

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
  useOutletContext: () => ({ setTitle: vi.fn(), setSubtitle: vi.fn() }),
}))

const getPinInputs = () => screen.getAllByRole<HTMLInputElement>('textbox', { name: /pin code \d of 6/i })

const pasteInto = async (index: number, text: string) => {
  const user = userEvent.setup()
  await user.click(getPinInputs()[index])
  await user.paste(text)
}

describe('VerificationPending paste', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    verifyAsyncMock.mockResolvedValue(undefined)
  })

  it.each(['a1b2c3', 'a1b2c3 ', ' a1b2c3', 'a1b2c3\n', 'a1b 2c3', 'a1b2c3.', '\u200ba1b2c3'])(
    'submits a code pasted as %j',
    async (pasted) => {
      render(<VerificationPending email='test@example.com' />)

      await pasteInto(0, pasted)

      await waitFor(() => {
        expect(verifyAsyncMock).toHaveBeenCalledWith({ email: 'test@example.com', code: 'a1b2c3' })
      })
      expect(getPinInputs().map((input) => input.value)).toEqual(['a', '1', 'b', '2', 'c', '3'])
    }
  )

  it('replaces a rejected code with one pasted into the last box', async () => {
    verifyAsyncMock.mockRejectedValueOnce(new Error('wrong code'))
    render(<VerificationPending email='test@example.com' />)

    await pasteInto(0, '111111')
    await waitFor(() => expect(verifyAsyncMock).toHaveBeenCalledTimes(1))
    await pasteInto(5, 'a1b2c3')

    await waitFor(() => {
      expect(verifyAsyncMock).toHaveBeenLastCalledWith({ email: 'test@example.com', code: 'a1b2c3' })
    })
    expect(getPinInputs().map((input) => input.value)).toEqual(['a', '1', 'b', '2', 'c', '3'])
  })

  it('keeps the form while another code is checked after the one in the link is rejected', async () => {
    verifyAsyncMock.mockRejectedValueOnce(new Error('wrong code')).mockReturnValueOnce(new Promise(() => {}))
    render(<VerificationPending email='test@example.com' code='111111' />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await waitFor(() => expect(getPinInputs()).toHaveLength(6))

    await userEvent.setup().clear(getPinInputs()[5])
    await waitFor(() => expect(getPinInputs()[5]).toHaveValue(''))
    expect(verifyAsyncMock).toHaveBeenCalledTimes(1)

    await pasteInto(0, 'a1b2c3')
    await waitFor(() => {
      expect(verifyAsyncMock).toHaveBeenLastCalledWith({ email: 'test@example.com', code: 'a1b2c3' })
    })
    expect(getPinInputs()).toHaveLength(6)
  })
})

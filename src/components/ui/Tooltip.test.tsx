import { Button } from '@chakra-ui/react'
import { act, fireEvent, render, screen } from '~src/test-utils'
import { DEFAULT_TOOLTIP_CLOSE_DELAY, DEFAULT_TOOLTIP_OPEN_DELAY, Tooltip } from './Tooltip'

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('Tooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('delays the first tooltip to prevent accidental hovers, then opens an adjacent tooltip immediately', async () => {
    render(
      <div>
        <Tooltip content='First hint'>
          <Button>First</Button>
        </Tooltip>
        <Tooltip content='Second hint'>
          <Button>Second</Button>
        </Tooltip>
      </div>
    )

    const first = screen.getByRole('button', { name: 'First' })
    const second = screen.getByRole('button', { name: 'Second' })

    fireEvent.pointerMove(first, { pointerType: 'mouse' })
    await advance(DEFAULT_TOOLTIP_OPEN_DELAY - 50)
    expect(screen.queryByText('First hint')).not.toBeInTheDocument()

    await advance(50)
    expect(screen.getByText('First hint')).toBeVisible()

    // Move to the adjacent trigger within closeDelay: opens without waiting another openDelay
    fireEvent.pointerLeave(first, { pointerType: 'mouse' })
    await advance(Math.floor(DEFAULT_TOOLTIP_CLOSE_DELAY / 2))
    fireEvent.pointerMove(second, { pointerType: 'mouse' })
    await advance(0)

    expect(screen.getByText('Second hint')).toBeVisible()

    // Cleanly close so no pending timers leak past the test
    fireEvent.pointerLeave(second, { pointerType: 'mouse' })
    await advance(DEFAULT_TOOLTIP_CLOSE_DELAY + 50)
  })

  it('renders children bare when disabled', async () => {
    render(
      <Tooltip content='Hidden hint' disabled>
        <Button>Action</Button>
      </Tooltip>
    )

    fireEvent.pointerMove(screen.getByRole('button', { name: 'Action' }), { pointerType: 'mouse' })
    await advance(DEFAULT_TOOLTIP_OPEN_DELAY + 100)
    expect(screen.queryByText('Hidden hint')).not.toBeInTheDocument()
  })
})

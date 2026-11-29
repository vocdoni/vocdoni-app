import { Box } from '@chakra-ui/react'
import { fireEvent, render, screen } from '~src/test-utils'
import { useSheetDragToDismiss } from './useSheetDragToDismiss'

const TestSheet = ({
  open = true,
  enabled = true,
  onDismiss,
}: {
  open?: boolean
  enabled?: boolean
  onDismiss: () => void
}) => {
  const gesture = useSheetDragToDismiss({ open, enabled, onDismiss })
  return (
    <Box role='dialog' aria-label='Sheet' {...gesture}>
      <button type='button'>Row action</button>
    </Box>
  )
}

describe('useSheetDragToDismiss', () => {
  it('dismisses the sheet when dragged past the distance threshold', () => {
    const onDismiss = vi.fn()
    render(<TestSheet onDismiss={onDismiss} />)
    const sheet = screen.getByRole('dialog', { name: 'Sheet' })

    fireEvent.pointerDown(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 200, timeStamp: 10 })
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 220, timeStamp: 100 })
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 310, timeStamp: 1200 })
    fireEvent.pointerUp(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 310, timeStamp: 1250 })

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('dismisses on a fast downward flick (> 0.11 px/ms) even over a short distance', () => {
    const onDismiss = vi.fn()
    render(<TestSheet onDismiss={onDismiss} />)
    const sheet = screen.getByRole('dialog', { name: 'Sheet' })

    fireEvent.pointerDown(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 200, timeStamp: 100 })
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 210, timeStamp: 120 })
    // 25px in 40ms = 0.625 px/ms (> 0.11), total offset 35px (< 88px distance threshold)
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 235, timeStamp: 160 })
    fireEvent.pointerUp(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 235, timeStamp: 165 })

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('applies upward rubber-band friction and snaps back when released short or reversed', () => {
    const onDismiss = vi.fn()
    render(<TestSheet onDismiss={onDismiss} />)
    const sheet = screen.getByRole('dialog', { name: 'Sheet' })

    fireEvent.pointerDown(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 200, timeStamp: 100 })
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 150, timeStamp: 150 })
    // Pulled 50px upward -> 0.2x rubber-band (-10px)
    expect(sheet.style.transform).toBe('translate3d(0, -10px, 0)')

    fireEvent.pointerUp(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 150, timeStamp: 200 })
    expect(onDismiss).not.toHaveBeenCalled()
    expect(sheet.style.transform).toBe('translate3d(0, 0px, 0)')
  })

  it('ignores non-primary touch points and stays inactive when disabled', () => {
    const onDismiss = vi.fn()
    const { rerender } = render(<TestSheet onDismiss={onDismiss} />)
    const sheet = screen.getByRole('dialog', { name: 'Sheet' })

    fireEvent.pointerDown(sheet, { pointerId: 2, isPrimary: false, clientX: 100, clientY: 200, timeStamp: 10 })
    fireEvent.pointerMove(sheet, { pointerId: 2, isPrimary: false, clientX: 100, clientY: 340, timeStamp: 40 })
    fireEvent.pointerUp(sheet, { pointerId: 2, isPrimary: false, clientX: 100, clientY: 340, timeStamp: 50 })
    expect(onDismiss).not.toHaveBeenCalled()

    rerender(<TestSheet enabled={false} onDismiss={onDismiss} />)
    fireEvent.pointerDown(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 200, timeStamp: 10 })
    fireEvent.pointerMove(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 340, timeStamp: 40 })
    fireEvent.pointerUp(sheet, { pointerId: 1, isPrimary: true, clientX: 100, clientY: 340, timeStamp: 50 })
    expect(onDismiss).not.toHaveBeenCalled()
  })
})

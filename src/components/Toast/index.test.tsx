import { ChakraProvider } from '@chakra-ui/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { system } from '~theme/system'
import { ToastProvider, useToast } from './index'

// The setup file stubs this module for every test; this one exercises the real provider
vi.unmock('~components/Toast')

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const Trigger = ({ duration = 1000 }: { duration?: number }) => {
  const toast = useToast()
  return <button onClick={() => toast({ title: 'Vote saved', duration })}>Notify</button>
}

describe('ToastProvider', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the toaster outside the app root, so a dialog making the root inert cannot hide its toasts', () => {
    const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' }))
    try {
      render(
        <ChakraProvider value={system}>
          <ToastProvider>
            <p>app</p>
          </ToastProvider>
        </ChakraProvider>,
        { container: root }
      )

      const region = document.getElementById('toast-group:bottom')
      expect(region).toBeInTheDocument()
      expect(root.contains(region)).toBe(false)
    } finally {
      root.remove()
    }
  })

  it('pauses toast auto-dismiss timers while the tab is hidden and resumes on return', async () => {
    vi.useFakeTimers()
    const originalVisibility = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')
    try {
      render(
        <ChakraProvider value={system}>
          <ToastProvider>
            <Trigger duration={1000} />
          </ToastProvider>
        </ChakraProvider>
      )

      await advance(50)
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Notify' }))
        await vi.advanceTimersByTimeAsync(50)
      })
      expect(screen.getByText('Vote saved')).toBeInTheDocument()

      await advance(400)

      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      await act(async () => {
        fireEvent(document, new Event('visibilitychange'))
      })

      // Well past the remaining ~580ms while hidden: toast stays mounted
      await advance(3000)
      expect(screen.getByText('Vote saved')).toBeInTheDocument()

      // Restore visibility and finish remaining time + exit transition
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      await act(async () => {
        fireEvent(document, new Event('visibilitychange'))
      })

      await advance(1500)
      expect(screen.queryByText('Vote saved')).not.toBeInTheDocument()
    } finally {
      if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility)
      else Reflect.deleteProperty(document, 'visibilityState')
    }
  })
})

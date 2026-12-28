import { ChakraProvider } from '@chakra-ui/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { system } from '~theme/system'
import { ToastProvider, useToast } from './index'

// The setup file stubs this module for every test; this one exercises the real provider
vi.unmock('~components/Toast')

const CopyButton = () => {
  const toast = useToast()
  return <button onClick={() => toast({ title: 'Copied' })}>Copy</button>
}

describe('ToastProvider', () => {
  it('shows a toast that names no type, instead of taking the page down', async () => {
    const user = userEvent.setup()
    render(
      <ChakraProvider value={system}>
        <ToastProvider>
          <CopyButton />
        </ToastProvider>
      </ChakraProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Copy' }))

    expect(await screen.findByText('Copied')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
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
})

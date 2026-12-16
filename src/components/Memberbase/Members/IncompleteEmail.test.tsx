import { fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import { IncompleteEmail } from './IncompleteEmail'

describe('IncompleteEmail', () => {
  it('flags the email as incomplete and shows the address only in a tooltip', async () => {
    const user = userEvent.setup()
    render(<IncompleteEmail email='nobirth@localhost' />)

    expect(screen.getByText('Incomplete email').closest('.ph-no-capture')).toBeInTheDocument()
    expect(screen.queryByText('nobirth@localhost')).not.toBeInTheDocument()

    await user.hover(screen.getByText('Incomplete email'))

    expect(await screen.findByRole('tooltip')).toHaveTextContent('nobirth@localhost')
    expect(await screen.findByRole('tooltip')).toHaveClass('ph-no-capture')
  })

  it('opens the tooltip from the keyboard', async () => {
    const user = userEvent.setup()
    render(<IncompleteEmail email='nobirth@localhost' />)
    const marker = screen.getByText('Incomplete email').closest<HTMLElement>('[tabindex]')!

    await user.tab()

    expect(marker).toHaveFocus()
    // jsdom's focus() drops the keyboard modality zag reads, so the Tab is replayed as a key press and a focus event.
    fireEvent.keyDown(document.body, { key: 'Tab' })
    fireEvent.focus(marker)

    expect(await screen.findByRole('tooltip')).toHaveTextContent('nobirth@localhost')
  })
})

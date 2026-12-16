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
})

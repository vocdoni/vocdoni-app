import userEvent from '@testing-library/user-event'
import { render, screen } from '~src/test-utils'
import { ChoiceButton } from './ChoiceButton'

describe('ChoiceButton', () => {
  it('is a button named by its title and described by its description', () => {
    render(<ChoiceButton title='Keep both' description='Adds the new members' />)

    const button = screen.getByRole('button', { name: 'Keep both' })
    expect(button).toHaveAccessibleDescription('Adds the new members')
  })

  it('calls onClick when pressed', async () => {
    const onClick = vi.fn()
    render(<ChoiceButton title='Keep both' description='Adds the new members' onClick={onClick} />)

    await userEvent.click(screen.getByRole('button', { name: 'Keep both' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('keeps its title and description while loading, and does not answer a press', async () => {
    const onClick = vi.fn()
    render(<ChoiceButton title='Keep both' description='Adds the new members' loading onClick={onClick} />)

    expect(screen.getByText('Keep both')).toBeInTheDocument()
    expect(screen.getByText('Adds the new members')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep both' }))
    expect(onClick).not.toHaveBeenCalled()
  })
})

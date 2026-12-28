import { Button } from '@chakra-ui/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { render, screen, waitFor, within } from '~src/test-utils'
import { SidePanel } from './SidePanel'

const Harness = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open the panel</Button>
      <SidePanel
        open={open}
        onOpenChange={(details) => setOpen(details.open)}
        title='Marc Serra'
        description='From members.csv, row 4'
        footer={<Button>Save</Button>}
      >
        <p>The member's details</p>
      </SidePanel>
    </>
  )
}

describe('SidePanel', () => {
  it('opens with its title, description, body and footer, named by the title', async () => {
    render(<Harness />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open the panel' }))

    const dialog = await screen.findByRole('dialog', { name: 'Marc Serra' })
    expect(dialog).toHaveTextContent('From members.csv, row 4')
    expect(dialog).toHaveTextContent("The member's details")
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('closes from its close button', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Open the panel' }))
    await screen.findByRole('dialog', { name: 'Marc Serra' })

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Open the panel' })).toHaveFocus()
  })

  it('leaves out the footer when there are no actions', async () => {
    render(
      <SidePanel open title='Compare' onOpenChange={() => {}}>
        <p>Body only</p>
      </SidePanel>
    )

    const dialog = await screen.findByRole('dialog', { name: 'Compare' })
    expect(dialog).toHaveTextContent('Body only')
    // Only the close button: no footer actions.
    expect(within(dialog).getAllByRole('button')).toHaveLength(1)
  })
})

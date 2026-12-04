import { render, screen, within } from '~src/test-utils'
import { AgendaList } from './AgendaList'

describe('AgendaList', () => {
  it('is a list named by its label, with each title and its note', () => {
    render(
      <AgendaList
        label='Preguntes a votar'
        items={[
          { id: 'q1', number: '1', title: 'Comptes anuals de 2025' },
          { id: 'q2', number: '2', title: 'Dues vocalies', note: 'Fins a 2 persones' },
        ]}
      />
    )

    const list = screen.getByRole('list', { name: 'Preguntes a votar' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Comptes anuals de 2025')
    expect(within(rows[1]).getByText('Fins a 2 persones')).toBeInTheDocument()
  })

  it('draws a done item with a tick in place of its number, and says so to screen readers', () => {
    render(
      <AgendaList
        label='Preguntes a votar'
        items={[
          { id: 'q1', number: '1', title: 'Comptes anuals de 2025', done: 'Votada' },
          { id: 'q2', number: '2', title: 'Dues vocalies' },
        ]}
      />
    )
    const rows = screen.getAllByRole('listitem')
    expect(rows[0].querySelector('svg')).not.toBeNull()
    expect(rows[0]).toHaveTextContent('Comptes anuals de 2025 (Votada)')
    expect(rows[0]).not.toHaveTextContent(/^1/)
    expect(rows[1]).toHaveTextContent('2')
  })
})

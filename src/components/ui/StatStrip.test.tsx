import { render, screen } from '~src/test-utils'
import { StatStrip } from './StatStrip'

const figures = [
  { id: 'new', value: '30', label: 'New members' },
  { id: 'updated', value: '96', label: 'Updated' },
  { id: 'same', value: '234', label: 'Already the same', muted: true },
]

describe('StatStrip', () => {
  it('lists each figure as a term with its label and a definition with its value, in order', () => {
    render(<StatStrip items={figures} />)

    const labels = screen.getAllByRole('term')
    const values = screen.getAllByRole('definition')
    expect(labels.map((label) => label.textContent)).toEqual(['New members', 'Updated', 'Already the same'])
    expect(values.map((value) => value.textContent)).toEqual(['30', '96', '234'])
    labels.forEach((label, index) => expect(label.parentElement).toContainElement(values[index]))
  })

  it('marks a muted figure and leaves the others unmarked', () => {
    render(<StatStrip items={figures} />)

    const [first, , muted] = screen.getAllByRole('term').map((label) => label.parentElement)
    expect(muted).toHaveAttribute('data-muted')
    expect(first).not.toHaveAttribute('data-muted')
  })

  it('builds each figure from the Stat parts, so it looks like a Stat elsewhere', () => {
    render(<StatStrip items={figures} />)

    screen.getAllByRole('term').forEach((label) => {
      expect(label.parentElement?.tagName).toBe('DIV')
      expect(label.className).toMatch(/chakra-stat__label/)
    })
    screen.getAllByRole('definition').forEach((value) => expect(value.className).toMatch(/chakra-stat__valueText/))
  })

  it('renders nothing for an empty list', () => {
    const { container } = render(<StatStrip items={[]} />)

    expect(container.querySelector('dl')).toBeNull()
  })
})

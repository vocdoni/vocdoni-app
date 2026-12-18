import userEvent from '@testing-library/user-event'
import { quantity } from '~utils/numbers'
import { createTestMemoryRouter, render, screen, TestRouterProvider } from '~src/test-utils'
import { QuickListsSection } from './QuickListsSection'

const data = vi.hoisted(() => ({
  summaryConditions: undefined as Record<string, number> | undefined,
  censusConditions: undefined as Record<string, number> | undefined,
  summaryCalls: [] as unknown[],
}))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return { ...actual, useLabels: () => ({ data: { labels: [], max: 10 }, isLoading: false, error: null }) }
})

vi.mock('~src/queries/members', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/members')>()
  return {
    ...actual,
    useMembersSummary: (filter: { groupId?: string }) => {
      data.summaryCalls.push(filter)
      const conditions = filter.groupId ? data.censusConditions : data.summaryConditions
      return { data: conditions === undefined ? undefined : { conditions } }
    },
  }
})

const renderSection = (url = '/admin/memberbase/members/1') => {
  const router = createTestMemoryRouter([{ path: '*', element: <QuickListsSection /> }], { initialEntries: [url] })
  render(<TestRouterProvider router={router} />)
  return router
}

// A row's name includes its count, so the name is matched up to the digits that follow it.
const row = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}\\s*[\\d.,]*$`) })

const conditions = {
  noEmail: 4,
  noPhone: 3,
  noContact: 2,
  invalidEmail: 1,
  minor: 5,
  under30: 6,
}

describe('QuickListsSection', () => {
  beforeEach(() => {
    data.summaryConditions = conditions
    data.censusConditions = { ...conditions, noEmail: 9 }
    data.summaryCalls = []
  })

  it('lists the six quick lists with their organization-wide counts', () => {
    renderSection()

    expect(row('No email')).toHaveTextContent(quantity(4))
    expect(row('No mobile')).toHaveTextContent(quantity(3))
    expect(row('No email or mobile')).toHaveTextContent(quantity(2))
    expect(row('Incomplete email')).toHaveTextContent(quantity(1))
    expect(row('Under 18')).toHaveTextContent(quantity(5))
    expect(row('Under 30')).toHaveTextContent(quantity(6))
    expect(data.summaryCalls).toContainEqual({ groupId: undefined })
  })

  it('counts the conditions inside a census from the census summary', () => {
    renderSection('/admin/memberbase/members/1?census=c1')

    expect(data.summaryCalls).toContainEqual({ groupId: 'c1' })
    expect(row('No email')).toHaveTextContent(quantity(9))
    expect(row('No email')).not.toHaveTextContent(quantity(4))
  })

  it('shows no count while the summary is missing', () => {
    data.summaryConditions = undefined
    data.censusConditions = undefined
    renderSection('/admin/memberbase/members/1?census=c1')

    expect(row('No email')).toHaveTextContent(/^No email$/)
    expect(row('Under 30')).toHaveTextContent(/^Under 30$/)
  })

  it('ticks several conditions into the members filter in the URL', async () => {
    const user = userEvent.setup()
    const router = renderSection()

    await user.click(row('No email'))
    await user.click(row('Under 18'))

    expect(router.state.location.search).toBe('?conditions=noEmail%2Cminor')
    expect(row('No email')).toHaveAttribute('aria-checked', 'true')
    expect(row('Under 18')).toHaveAttribute('aria-checked', 'true')
  })

  it('reads the ticked conditions from the URL', () => {
    renderSection('/admin/memberbase/members/1?conditions=under30')

    expect(row('Under 30')).toHaveAttribute('aria-checked', 'true')
    expect(row('No email')).toHaveAttribute('aria-checked', 'false')
  })
})

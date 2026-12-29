import { renderHook } from '@testing-library/react'
import { generatePath } from 'react-router'
import { Routes } from '~src/router/routes'
import { AllProviders } from '~src/test-utils'
import { isCurrent, type NavEntry, useAdminNavigation, useIntegratorNavigation } from './navigation'

const votes = vi.hoisted(() => ({ current: undefined as unknown[] | undefined, options: undefined as unknown }))
const members = vi.hoisted(() => ({ total: undefined as number | undefined }))
const wallet = vi.hoisted(() => ({ canView: true }))

vi.mock('~queries/votes', () => ({
  useOrganizationVotes: (options: unknown) => {
    votes.options = options
    return { data: votes.current }
  },
}))
vi.mock('~queries/members', () => ({ useMembersCount: () => ({ total: members.total }) }))
vi.mock('~queries/wallet', () => ({ useWalletAccess: () => ({ canView: wallet.canView }) }))

const admin = () => renderHook(() => useAdminNavigation(), { wrapper: AllProviders }).result.current
const entries = () => [...admin().main, ...admin().foot]
const byId = (id: string) => entries().find((entry) => entry.id === id) as NavEntry
const current = (pathname: string) =>
  entries()
    .filter((entry) => isCurrent(entry, pathname))
    .map((entry) => entry.id)

beforeEach(() => {
  votes.current = [{}, {}, {}]
  members.total = 340
  wallet.canView = true
})

describe('useAdminNavigation', () => {
  it('lists the rows in the designed order, with the new vote action and the home link', () => {
    const navigation = admin()

    expect(navigation.home).toEqual({ to: Routes.dashboard.base, label: 'Vocdoni, home' })
    expect(navigation.action).toMatchObject({ to: generatePath(Routes.processes.create), label: 'New vote' })
    expect(navigation.main.map((entry) => entry.label)).toEqual(['Home', 'Votes', 'Members'])
    expect(navigation.foot.map((entry) => entry.label)).toEqual(['Billing', 'Organization and team', 'Help'])
    expect(byId('help').to).toBe(Routes.dashboard.settings.support)
  })

  it('counts every vote and every member, reading the votes rarely', () => {
    expect(byId('votes').count).toBe(3)
    expect(byId('members').count).toBe(340)
    expect(votes.options).toEqual({ refetchInterval: false, staleTime: 5 * 60_000 })
  })

  it('has no count while loading, after a failure or at zero', () => {
    votes.current = undefined
    members.total = 0

    expect(byId('votes').count).toBeUndefined()
    expect(byId('members').count).toBeUndefined()

    votes.current = []
    expect(byId('votes').count).toBeUndefined()
  })

  it('shows billing only to who can see the wallet', () => {
    wallet.canView = false

    expect(admin().foot.map((entry) => entry.id)).toEqual(['organization', 'help'])
  })
})

describe('isCurrent', () => {
  it.each([
    ['/admin', ['home']],
    ['/admin/processes/all/1/active', ['votes']],
    ['/admin/process/abc123', ['votes']],
    ['/admin/process/abc123/results', ['votes']],
    ['/admin/memberbase/members/1', ['members']],
    ['/admin/settings/billing', ['billing']],
    ['/admin/settings/billing/return/cs_123', ['billing']],
    ['/admin/settings/organization', ['organization']],
    ['/admin/settings/team', ['organization']],
    ['/admin/settings/support', ['organization']],
    ['/admin/profile', []],
  ])('marks the one row of %s', (pathname, ids) => {
    expect(current(pathname)).toEqual(ids)
  })

  it('keeps the settings row current on the billing page when there is no billing row', () => {
    wallet.canView = false

    expect(current('/admin/settings/billing')).toEqual(['organization'])
  })
})

describe('useIntegratorNavigation', () => {
  it('lists the four integrator rows, with no action and no foot', () => {
    const { result } = renderHook(() => useIntegratorNavigation(), { wrapper: AllProviders })

    expect(result.current.home).toEqual({ to: Routes.integrators.base, label: 'Overview' })
    expect(result.current.action).toBeUndefined()
    expect(result.current.foot).toEqual([])
    expect(result.current.main.map((entry) => entry.label)).toEqual([
      'Overview',
      'Managed organizations',
      'API keys',
      'Configuration',
    ])
  })
})

import userEvent from '@testing-library/user-event'
import { FieldErrors, FormProvider, useController, useForm, UseFormReturn, useFormContext } from 'react-hook-form'
import { generatePath } from 'react-router'
import { Routes } from '~routes'
import { Group, withMembersCount } from '~src/queries/groups'
import { act, render, screen, TestMemoryRouter, waitFor } from '~src/test-utils'
import { Census, defaultProcessValues, Process } from '../common'
import CensusCreation, { CensusStatusBadge, formatGroupOptionLabel, GroupSelect } from './CensusCreation'

const mockToast = vi.fn()

// The test render wraps everything in the real ToastProvider, so keep it.
vi.mock('~components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~components/Toast')>()),
  useToast: () => mockToast,
}))

// The groups on the first page (what useGroups has loaded), and the lookup for one group.
let mockListedGroups: Group[] = []
const mockUseGroup = vi.fn()

vi.mock('~src/queries/groups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/groups')>()),
  useGroups: () => ({
    data: mockListedGroups,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetching: false,
  }),
  useGroup: (...args: unknown[]) => mockUseGroup(...args),
}))

const CensusCreationHarness = ({
  onInvalid = vi.fn(),
  groupId = '',
}: {
  onInvalid?: (errors: FieldErrors<Process>) => void
  groupId?: string
}) => {
  const methods = useForm<Process>({ defaultValues: { ...defaultProcessValues, groupId } })

  return (
    <TestMemoryRouter>
      <FormProvider {...methods}>
        <CensusCreation />
        {/* Stands in for the create view's Publish. */}
        <button type='button' onClick={() => methods.handleSubmit(() => {}, onInvalid)()}>
          Publish
        </button>
      </FormProvider>
    </TestMemoryRouter>
  )
}

const BadgeHarness = ({ groupId = '', census = null }: { groupId?: string; census?: Census | null }) => {
  const methods = useForm({ defaultValues: { ...defaultProcessValues, groupId, census } })

  return (
    <FormProvider {...methods}>
      <CensusStatusBadge />
    </FormProvider>
  )
}

const groups = [
  { id: 'group-1', title: 'Board', membersCount: 5 },
  { id: 'group-2', title: 'Staff', membersCount: 9 },
  { id: 'group-3', title: 'Empty', membersCount: 0 },
] as Group[]

const configuredCensus: Census = { credentials: ['email'], use2FA: false, use2FAMethod: 'email' }

const CensusValue = () => {
  const { watch } = useFormContext<Process>()
  return <div data-testid='census'>{JSON.stringify(watch('census'))}</div>
}

let formRef: UseFormReturn<Process>

// GroupSelect gets its field from GroupCensusCreation, which owns the rules.
const ControlledGroupSelect = () => {
  const { field } = useController<Process, 'groupId'>({ name: 'groupId' })
  return <GroupSelect groups={groups} field={field} fetchNextPage={vi.fn()} hasNextPage={false} isFetching={false} />
}

const GroupSelectHarness = () => {
  const methods = useForm<Process>({
    defaultValues: { ...defaultProcessValues, groupId: 'group-1', census: configuredCensus },
  })
  formRef = methods

  return (
    <FormProvider {...methods}>
      <ControlledGroupSelect />
      <CensusValue />
    </FormProvider>
  )
}

const pickGroup = async (title: string) => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('combobox'))
  await user.click(await screen.findByRole('option', { name: new RegExp(title) }))
}

describe('GroupSelect', () => {
  beforeEach(() => mockToast.mockClear())

  // The census was validated against the group it was set up for.
  it('resets voter authentication when the user picks a different group', async () => {
    render(<GroupSelectHarness />)

    await pickGroup('Staff')

    expect(formRef.getValues('groupId')).toBe('group-2')
    expect(screen.getByTestId('census')).toHaveTextContent('null')
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'info', title: 'Voter authentication was reset' })
    )
  })

  it('names the group combobox through its visible label', () => {
    render(<GroupSelectHarness />)

    expect(screen.getByRole('combobox', { name: /Select a census/ })).toBeInTheDocument()
  })

  it('keeps voter authentication when the same group is picked again', async () => {
    render(<GroupSelectHarness />)

    await pickGroup('Board')

    expect(screen.getByTestId('census')).toHaveTextContent('"credentials":["email"]')
    expect(mockToast).not.toHaveBeenCalled()
  })

  // The backend refuses a census with no members as a voter census.
  it('offers no census without members', async () => {
    const user = userEvent.setup()
    render(<GroupSelectHarness />)

    await user.click(screen.getByRole('combobox'))

    expect(await screen.findByRole('option', { name: /Empty/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('option', { name: /Staff/ })).not.toHaveAttribute('aria-disabled', 'true')
  })

  // Drafts restore groupId and census through setValue, not through the select.
  it('keeps voter authentication when the group is set programmatically, as a draft load does', () => {
    render(<GroupSelectHarness />)

    act(() => formRef.setValue('groupId', 'group-2', { shouldDirty: true }))

    expect(screen.getByTestId('census')).toHaveTextContent('"credentials":["email"]')
    expect(mockToast).not.toHaveBeenCalled()
  })
})

describe('CensusStatusBadge', () => {
  it('counts both steps as missing on a fresh form', () => {
    render(<BadgeHarness />)
    expect(screen.getByText('2 steps left')).toBeInTheDocument()
  })

  // Picking a group is only half of the census: the badge must not read as done.
  it('still reports a step left once a group is picked', () => {
    render(<BadgeHarness groupId='group-1' />)
    expect(screen.getByText('1 step left')).toBeInTheDocument()
  })

  it('reads ready once voter authentication is configured too', () => {
    render(<BadgeHarness groupId='group-1' census={{ credentials: ['email'], use2FA: false, use2FAMethod: 'email' }} />)
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })
})

describe('CensusCreation', () => {
  afterEach(() => {
    mockListedGroups = []
  })

  // A draft's group can sit on a page the list hasn't loaded: the dialog still names it.
  it('names the group of a draft that is not on the loaded pages', async () => {
    mockListedGroups = groups
    // The endpoint's real shape: member ids, no count, for an ordinary group.
    const memberIds = Array.from({ length: 42 }, (_, index) => `member-${index}`)
    mockUseGroup.mockReturnValue({ data: withMembersCount({ id: 'group-9', title: 'Archive', memberIds } as never) })
    const user = userEvent.setup()
    render(<CensusCreationHarness groupId='group-9' />)

    await user.click(screen.getByRole('button', { name: /configure voter authentication/i }))

    expect(await screen.findByRole('dialog')).toHaveTextContent('Archive · 42 members')
    expect(mockUseGroup).toHaveBeenCalledWith('group-9', true)
  })

  it('points to the members page to create a census when there are none', () => {
    render(<CensusCreationHarness />)

    expect(screen.getByText(/you need a census/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create one in Members' })).toHaveAttribute(
      'href',
      generatePath(Routes.dashboard.memberbase.members, { page: '1' })
    )
  })

  // The controls that edit the group and the census only render once the
  // organization has groups; the rules must not depend on them.
  it('blocks publishing while there are no groups to pick from', async () => {
    const onInvalid = vi.fn()
    const user = userEvent.setup()
    render(<CensusCreationHarness onInvalid={onInvalid} />)

    await user.click(screen.getByRole('button', { name: /publish/i }))

    await waitFor(() => expect(onInvalid).toHaveBeenCalled())
    expect(Object.keys(onInvalid.mock.calls[0][0])).toEqual(expect.arrayContaining(['groupId', 'census']))
  })

  it('shows the group member count in the dropdown menu label', () => {
    const label = formatGroupOptionLabel(
      { id: 'group-1', title: 'Aitors team', membersCount: 12 } as never,
      {
        context: 'menu',
      } as never
    )

    const { container, getByText, queryByText } = render(<>{label}</>)

    expect(getByText('Aitors team')).toBeInTheDocument()
    expect(getByText('12')).toBeInTheDocument()
    expect(queryByText('members')).not.toBeInTheDocument()
    expect(container.querySelector('svg')).toBeInTheDocument()
  })
})

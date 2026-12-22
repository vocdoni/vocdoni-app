import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { createTestMemoryRouter, render, screen, TestRouterProvider, waitFor } from '~src/test-utils'
import type { Group } from '~src/queries/groups'
import { CensusEditList } from './CensusEditList'

const mutations = vi.hoisted(() => ({ update: vi.fn(), duplicate: vi.fn(), remove: vi.fn() }))
const votesMock = vi.hoisted(() => ({ value: { rows: [], complete: false } as unknown }))

vi.mock('~src/queries/votes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~src/queries/votes')>()),
  useCensusVotes: () => votesMock.value,
}))

vi.mock('~src/queries/groups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/groups')>()
  return {
    ...actual,
    useUpdateGroup: () => ({ mutate: mutations.update, isPending: false }),
    useDuplicateGroup: () => ({ mutate: mutations.duplicate, isPending: false }),
    useDeleteGroup: () => ({ mutate: mutations.remove, isPending: false }),
  }
})

vi.mock('~components/Pricing/useBuyRoomAction', () => ({ useBuyRoomAction: () => () => undefined }))

const census = (id: string, title: string, censusIds: string[] = []): Group => ({
  id,
  title,
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  censusIds,
  membersCount: 3,
})

const renderList = (censuses: Group[], url = '/admin/memberbase/members/1?census=c1') => {
  const router = createTestMemoryRouter([{ path: '*', element: <CensusEditList censuses={censuses} /> }], {
    initialEntries: [url],
  })
  render(<TestRouterProvider router={router} />)
  return router
}

const apiError = (code: number) =>
  new ApiError({ error: 'raw backend message', code }, new Response(null, { status: 400 }))

// The mutation's callbacks, as the rail passed them in.
const callbacksOf = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls[0][1] as Record<string, (...args: unknown[]) => void>

describe('CensusEditList', () => {
  beforeEach(() => {
    votesMock.value = { rows: [], complete: false }
    mutations.update.mockReset()
    mutations.duplicate.mockReset()
    mutations.remove.mockReset()
  })

  describe('rename', () => {
    it('refuses an empty name', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Census name' }))

      expect(await screen.findByText('The census needs a name.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled()
    })

    it('refuses a name longer than 60 characters', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Census name' }))
      await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'a'.repeat(61))

      expect(await screen.findByText('The name is too long. Keep it to 60 characters or fewer.')).toBeInTheDocument()
    })

    it('refuses a name that clashes with another census, ignoring accents and case', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board'), census('c2', 'Café')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Census name' }))
      await user.type(screen.getByRole('textbox', { name: 'Census name' }), 'CAFE')

      expect(await screen.findByText('You already have a census with this name.')).toBeInTheDocument()
    })

    it('saves only the title, trimmed and with single spaces, on Enter', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Census name' }))
      await user.type(screen.getByRole('textbox', { name: 'Census name' }), '  New   name {Enter}')

      expect(mutations.update).toHaveBeenCalledTimes(1)
      expect(mutations.update).toHaveBeenCalledWith({ groupId: 'c1', body: { title: 'New name' } }, expect.any(Object))
    })

    it('closes without a request when the name is unchanged', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.click(screen.getByRole('button', { name: 'Save name' }))

      expect(screen.queryByRole('textbox', { name: 'Census name' })).not.toBeInTheDocument()
      expect(mutations.update).not.toHaveBeenCalled()
    })

    it('returns focus to the Rename button when the form closes', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.keyboard('{Escape}')

      expect(screen.getByRole('button', { name: 'Rename "Board"' })).toHaveFocus()
    })

    it('closes without saving on Escape', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Rename "Board"' }))
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('textbox', { name: 'Census name' })).not.toBeInTheDocument()
      expect(mutations.update).not.toHaveBeenCalled()
    })
  })

  describe('duplicate', () => {
    it('sends one request when Duplicate is clicked twice before it settles', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')])

      const duplicate = screen.getByRole('button', { name: 'Duplicate "Board"' })
      await user.click(duplicate)
      await user.click(duplicate)

      expect(mutations.duplicate).toHaveBeenCalledTimes(1)
    })

    it('names the duplicate with the first free number and opens it', async () => {
      const user = userEvent.setup()
      const router = renderList([census('c1', 'Board'), census('c2', 'Board (2)')])

      await user.click(screen.getByRole('button', { name: 'Duplicate "Board"' }))

      expect(mutations.duplicate).toHaveBeenCalledTimes(1)
      expect(mutations.duplicate).toHaveBeenCalledWith({ groupId: 'c1', title: 'Board (3)' }, expect.any(Object))

      act(() => callbacksOf(mutations.duplicate).onSuccess('c9'))
      await waitFor(() => expect(router.state.location.search).toBe('?census=c9'))
    })
  })

  describe('delete', () => {
    it('warns about live votes only when the census has votes', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board', ['v1'])], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))

      expect(await screen.findByText(/Votes use this census/)).toBeInTheDocument()
    })

    it('names the votes in progress and the drafts a deleted census leaves', async () => {
      const user = userEvent.setup()
      votesMock.value = {
        complete: true,
        rows: [
          { process: { id: 'v1', title: 'Assemblea', published: true, questions: [] }, state: 'live' },
          { process: { id: 'd1', title: 'Esborrany', published: false, questions: [] }, state: 'draft' },
        ],
      }
      renderList([census('c1', 'Board', ['v1'])], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))

      expect(await screen.findByText(/"Assemblea"/)).toBeInTheDocument()
      expect(
        screen.getByText(
          /Votes that have not ended use this census, and their members will no longer be able to vote in them: "Assemblea"\./
        )
      ).toBeInTheDocument()
      expect(screen.getByText(/The draft "Esborrany" will be left without a census\./)).toBeInTheDocument()
    })

    it('warns about no vote once every vote that uses the census is over', async () => {
      const user = userEvent.setup()
      votesMock.value = {
        complete: true,
        rows: [{ process: { id: 'v1', title: 'Acabada', published: true, questions: [] }, state: 'closed' }],
      }
      renderList([census('c1', 'Board', ['v1'])], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(screen.queryByText(/Votes use this census/)).not.toBeInTheDocument()
    })

    it('shows no warning for a census without votes', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(screen.queryByText(/Votes use this census/)).not.toBeInTheDocument()
    })

    it('keeps the dialog open and explains a signed member refusal', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))
      await user.click(screen.getByRole('button', { name: 'Delete census' }))
      expect(mutations.remove).toHaveBeenCalledWith('c1', expect.any(Object))

      act(() => callbacksOf(mutations.remove).onError(apiError(ErrorCode.CensusMemberAlreadySignedFor)))

      expect(await screen.findByText(/already have their ballot in a vote in progress/)).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('sends one request when the confirm is clicked twice before it settles', async () => {
      const user = userEvent.setup()
      renderList([census('c1', 'Board')], '/admin/memberbase/members/1')

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))
      const confirm = screen.getByRole('button', { name: 'Delete census' })
      await user.click(confirm)
      await user.click(confirm)

      expect(mutations.remove).toHaveBeenCalledTimes(1)
    })

    it('clears the census param when the open census is deleted', async () => {
      const user = userEvent.setup()
      const router = renderList([census('c1', 'Board')])

      await user.click(screen.getByRole('button', { name: 'Delete "Board"' }))
      await user.click(screen.getByRole('button', { name: 'Delete census' }))
      act(() => callbacksOf(mutations.remove).onSuccess())

      await waitFor(() => expect(router.state.location.search).toBe(''))
    })
  })
})

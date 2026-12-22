import { act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, ErrorCode } from '~components/Auth/api'
import { render, screen } from '~src/test-utils'
import type { MemberLabel } from '~src/queries/labels'
import { LabelEditList } from './LabelEditList'

const mutations = vi.hoisted(() => ({ rename: vi.fn(), remove: vi.fn() }))

vi.mock('~src/queries/labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~src/queries/labels')>()
  return {
    ...actual,
    useRenameLabel: () => ({ mutate: mutations.rename, isPending: false }),
    useDeleteLabel: () => ({ mutate: mutations.remove, isPending: false }),
  }
})

const label = (id: string, name: string, membersCount = 3): MemberLabel => ({
  id,
  name,
  membersCount,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
})

const apiError = (code: number) =>
  new ApiError({ error: 'raw backend message', code }, new Response(null, { status: 400 }))

// The mutation's callbacks, as the list passed them in.
const callbacksOf = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls[0][1] as Record<string, (...args: unknown[]) => void>

const renderList = (labels: MemberLabel[], onDeleted = vi.fn()) =>
  render(<LabelEditList labels={labels} onDeleted={onDeleted} />)

describe('LabelEditList', () => {
  beforeEach(() => {
    mutations.rename.mockReset()
    mutations.remove.mockReset()
  })

  describe('rename', () => {
    it('refuses a name longer than 28 characters', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Label name' }))
      await user.type(screen.getByRole('textbox', { name: 'Label name' }), 'a'.repeat(29))

      expect(await screen.findByText('The name is too long. Keep it to 28 characters or fewer.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled()
    })

    it('refuses a name that clashes with another label, ignoring accents and case', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent'), label('l2', 'Café')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Label name' }))
      await user.type(screen.getByRole('textbox', { name: 'Label name' }), 'CAFE')

      expect(await screen.findByText('You already have a label with this name.')).toBeInTheDocument()
    })

    it('saves the trimmed name on Enter', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Label name' }))
      await user.type(screen.getByRole('textbox', { name: 'Label name' }), '  Later {Enter}')

      expect(mutations.rename).toHaveBeenCalledTimes(1)
      expect(mutations.rename).toHaveBeenCalledWith({ id: 'l1', name: 'Later' }, expect.any(Object))
    })

    it('closes without a request when the name is unchanged', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.click(screen.getByRole('button', { name: 'Save name' }))

      expect(screen.queryByRole('textbox', { name: 'Label name' })).not.toBeInTheDocument()
      expect(mutations.rename).not.toHaveBeenCalled()
    })

    it('explains a duplicate name the server refuses (40909)', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Label name' }))
      await user.type(screen.getByRole('textbox', { name: 'Label name' }), 'Later{Enter}')
      await act(async () => {
        callbacksOf(mutations.rename).onError(apiError(ErrorCode.LabelNameAlreadyExists))
      })

      expect(await screen.findByText('You already have a label with this name.')).toBeInTheDocument()
    })

    it('explains the label limit the server refuses (40189)', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent')])

      await user.click(screen.getByRole('button', { name: 'Rename "Urgent"' }))
      await user.clear(screen.getByRole('textbox', { name: 'Label name' }))
      await user.type(screen.getByRole('textbox', { name: 'Label name' }), 'Later{Enter}')
      await act(async () => {
        callbacksOf(mutations.rename).onError(apiError(ErrorCode.MaxLabelsReached))
      })

      expect(
        await screen.findByText('You have reached the limit of labels. Delete one to create another.')
      ).toBeInTheDocument()
    })
  })

  describe('delete', () => {
    it('asks first, counting the members who lose the label', async () => {
      const user = userEvent.setup()
      renderList([label('l1', 'Urgent', 3)])

      await user.click(screen.getByRole('button', { name: 'Delete "Urgent"' }))

      expect(await screen.findByText(/3 members will lose this label/)).toBeInTheDocument()
      expect(mutations.remove).not.toHaveBeenCalled()
    })

    it('deletes the label by its id and drops it from the filter once deleted', async () => {
      const user = userEvent.setup()
      const onDeleted = vi.fn()
      renderList([label('l1', 'Urgent')], onDeleted)

      await user.click(screen.getByRole('button', { name: 'Delete "Urgent"' }))
      await user.click(await screen.findByRole('button', { name: 'Delete label' }))

      expect(mutations.remove).toHaveBeenCalledTimes(1)
      expect(mutations.remove).toHaveBeenCalledWith('l1', expect.any(Object))
      await act(async () => {
        callbacksOf(mutations.remove).onSuccess()
      })
      expect(onDeleted).toHaveBeenCalledWith('l1')
    })
  })
})

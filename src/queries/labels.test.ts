import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { AllProviders, createTestQueryClient } from '~src/test-utils'
import { getAuthMock, setAuthMock, setReactProvidersMock } from '~src/test-utils-react-providers-mock'
import { useAssignLabels, useCreateLabel, useDeleteLabel, useLabels, useRenameLabel } from './labels'

vi.mock('~components/Auth/useAuth', () => ({
  useAuth: () => getAuthMock(),
}))

const setup = (bearedFetch = vi.fn().mockResolvedValue({})) => {
  setAuthMock({ bearedFetch })
  setReactProvidersMock({ useOrganization: () => ({ organization: { address: '0xorg' } }) })
  const queryClient = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => createElement(AllProviders, { queryClient, children })
  return { bearedFetch, queryClient, wrapper }
}

describe('useLabels', () => {
  it('reads the labels and the limit of the organization', async () => {
    const response = { labels: [{ id: 'l1', name: 'Urgent', membersCount: 2 }], max: 10 }
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue(response))
    const { result } = renderHook(() => useLabels(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(response))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/labels')
  })
})

describe('useAssignLabels', () => {
  it('sends the labels to add and remove with the member ids, and refreshes the labels and the members', async () => {
    const response = { matched: 2, labels: [{ id: 'l1', added: 2, removed: 0 }] }
    const { bearedFetch, queryClient, wrapper } = setup(vi.fn().mockResolvedValue(response))
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useAssignLabels(), { wrapper })

    let assigned
    await act(async () => {
      assigned = await result.current.mutateAsync({ add: ['l1'], memberIds: ['m1', 'm2'] })
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/labels', {
      method: 'PUT',
      body: { add: ['l1'], memberIds: ['m1', 'm2'] },
    })
    expect(assigned).toEqual(response)
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['organizations', 'labels', '0xorg'] }))
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['organizations', 'members', '0xorg'] })
    )
  })

  it('sends a filter in place of the ids, an empty one for every member', async () => {
    const { bearedFetch, wrapper } = setup(vi.fn().mockResolvedValue({ matched: 5, labels: [] }))
    const { result } = renderHook(() => useAssignLabels(), { wrapper })

    await act(() => result.current.mutateAsync({ remove: ['l1'], filter: {} }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/members/labels', {
      method: 'PUT',
      body: { remove: ['l1'], filter: {} },
    })
  })
})

describe('label mutations', () => {
  it('creates a label with the name as the backend stores it, and refreshes the labels and the members', async () => {
    const { bearedFetch, queryClient, wrapper } = setup(vi.fn().mockResolvedValue({ id: 'l1', name: 'Urgent' }))
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateLabel(), { wrapper })

    await act(() => result.current.mutateAsync('  Urgent  '))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/labels', { method: 'POST', body: { name: 'Urgent' } })
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['organizations', 'labels', '0xorg'] }))
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['organizations', 'members', '0xorg'] })
    )
  })

  it('renames a label by its id, and refreshes the labels and the members', async () => {
    const { bearedFetch, queryClient, wrapper } = setup()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRenameLabel(), { wrapper })

    await act(() => result.current.mutateAsync({ id: 'l1', name: 'Late' }))
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/labels/l1', { method: 'PUT', body: { name: 'Late' } })
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['organizations', 'labels', '0xorg'] }))
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['organizations', 'members', '0xorg'] })
    )
  })

  it('deletes a label by its id, returns how many members lost it, and refreshes the labels and the members', async () => {
    const { bearedFetch, queryClient, wrapper } = setup(vi.fn().mockResolvedValue({ removedFrom: 4 }))
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDeleteLabel(), { wrapper })

    let removed
    await act(async () => {
      removed = await result.current.mutateAsync('l1')
    })
    expect(bearedFetch).toHaveBeenCalledWith('organizations/0xorg/labels/l1', { method: 'DELETE' })
    expect(removed).toEqual({ removedFrom: 4 })
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['organizations', 'labels', '0xorg'] }))
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['organizations', 'members', '0xorg'] })
    )
  })
})

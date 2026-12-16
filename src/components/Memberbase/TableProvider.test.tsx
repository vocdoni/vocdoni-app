import { act, renderHook } from '@testing-library/react'
import { type ReactNode } from 'react'
import { TableProvider, useTable } from './TableProvider'

const row = (id: string) => ({ id, name: id, surname: '', email: '', memberNumber: '', labels: [] })
const page1 = ['a', 'b', 'c'].map(row)
const page2 = ['d', 'e', 'f'].map(row)

const setup = () => {
  let data = page1
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TableProvider data={data} initialColumns={[]}>
      {children}
    </TableProvider>
  )
  const hook = renderHook(() => useTable(), { wrapper })
  return {
    ...hook,
    goTo: (next: typeof page1) => {
      data = next
      hook.rerender()
    },
  }
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id)

describe('TableProvider selection', () => {
  it('keeps the visible page minus the unticked row when a row leaves "all N" mode', () => {
    const { result, goTo } = setup()
    act(() => result.current.toggleOne('a', true))
    goTo(page2)
    act(() => result.current.selectAllMatching())
    expect(result.current.allMatching).toBe(true)

    act(() => result.current.toggleOne('e', false))

    expect(result.current.allMatching).toBe(false)
    expect(result.current.leftAllMatching).toBe(true)
    expect(ids(result.current.selectedRows)).toEqual(['d', 'f'])
  })

  it('clears the selection when the page is unticked in "all N" mode', () => {
    const { result, goTo } = setup()
    act(() => result.current.toggleOne('a', true))
    goTo(page2)
    act(() => result.current.selectAllMatching())

    act(() => result.current.toggleAll(false))

    expect(result.current.allMatching).toBe(false)
    expect(result.current.selectedRows).toEqual([])
  })

  it('forgets the notice once the selection is changed on purpose', () => {
    const { result } = setup()
    act(() => result.current.selectAllMatching())
    act(() => result.current.toggleOne('a', false))
    expect(result.current.leftAllMatching).toBe(true)

    act(() => result.current.toggleOne('a', true))
    expect(result.current.leftAllMatching).toBe(false)

    act(() => result.current.selectAllMatching())
    act(() => result.current.toggleOne('b', false))
    act(() => result.current.resetSelectedRows())
    expect(result.current.leftAllMatching).toBe(false)
  })

  it('still unticks one row of a plain selection', () => {
    const { result } = setup()
    act(() => result.current.toggleAll(true))
    act(() => result.current.toggleOne('b', false))

    expect(ids(result.current.selectedRows)).toEqual(['a', 'c'])
    expect(result.current.leftAllMatching).toBe(false)
  })
})

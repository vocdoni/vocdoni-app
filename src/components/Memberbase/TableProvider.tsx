import { createContext, ReactNode, useContext, useEffect, useState } from 'react'

export type TableColumn = {
  id: string
  label: string
}

type TableProviderProps = {
  data?: any[]
  error?: Error | null
  loading?: boolean
  isFetching?: boolean
  // True while the rows are the previous page/sort, kept on screen until the new ones arrive.
  isPlaceholderData?: boolean
  initialColumns: TableColumn[]
  children: ReactNode
}

export type SelectedRow = {
  id: string
  name: string
  surname: string
  email: string
  memberNumber: string
  labels?: string[]
}

const toSelectedRow = ({ id, name, surname, email, memberNumber, labels }: SelectedRow): SelectedRow => ({
  id,
  name,
  surname,
  email,
  memberNumber,
  labels,
})

const useTableProvider = ({
  data = [],
  error = null,
  loading = false,
  isFetching = false,
  isPlaceholderData = false,
  initialColumns,
}: Omit<TableProviderProps, 'children'>) => {
  const [selectedRows, setSelectedRows] = useState<SelectedRow[]>([])
  // The whole filter is selected, not just the rows on screen: bulk actions resolve its ids.
  const [allMatching, setAllMatching] = useState(false)
  // Set when unticking a row left that mode, so the selection bar can say the rest of the filter is no longer selected.
  const [leftAllMatching, setLeftAllMatching] = useState(false)
  // Rows are on screen while a fetch replaces them (a refetch, or placeholder rows of a new page or sort).
  const isUpdatingRows = isFetching && data.length > 0

  // The selected rows keep the labels they were picked with out of date, so they follow the list as it reloads.
  useEffect(() => {
    setSelectedRows((prev) => {
      let changed = false
      const next = prev.map((row) => {
        const fresh = data.find((item) => item.id === row.id)
        if (!fresh || (fresh.labels ?? []).join() === (row.labels ?? []).join()) return row
        changed = true
        return { ...row, labels: fresh.labels }
      })
      return changed ? next : prev
    })
  }, [data])

  // Every member the filter matches counts as selected, on any page.
  const isSelected = (id: string) => allMatching || selectedRows.some((row) => row.id === id)

  const allVisibleSelected = allMatching || (data.length && data.every((item) => isSelected(item.id)))
  const someSelected = selectedRows.length > 0 && !allVisibleSelected

  const toggleAll = (checked: boolean) => {
    setAllMatching(false)
    setLeftAllMatching(false)
    // Unticking the page in "all N" mode clears the selection: only the rows of other pages would be left.
    if (!checked && allMatching) {
      setSelectedRows([])
      return
    }
    if (checked) {
      const newSelections = data.filter((item) => !isSelected(item.id)).map(toSelectedRow)
      setSelectedRows((prev) => [...prev, ...newSelections])
    } else {
      const visibleIds = new Set(data.map((item) => item.id))
      setSelectedRows((prev) => prev.filter((row) => !visibleIds.has(row.id)))
    }
  }

  const toggleOne = (id: string, checked: boolean) => {
    setAllMatching(false)
    // Unticking one row of "all N" keeps the rows on this page minus that one, not the few ticked on earlier pages.
    if (!checked && allMatching) {
      setSelectedRows(data.filter((item) => item.id !== id).map(toSelectedRow))
      setLeftAllMatching(true)
      return
    }
    if (checked) {
      setLeftAllMatching(false)
      const item = data.find((i) => i.id === id)
      if (item) {
        setSelectedRows((prev) => [...prev, toSelectedRow(item)])
      }
    } else {
      setSelectedRows((prev) => prev.filter((row) => row.id !== id))
    }
  }

  const selectAllMatching = () => {
    setLeftAllMatching(false)
    setAllMatching(true)
  }

  // Brings the selected rows' labels in step with a change made from the table, on any page.
  const applyLabelChange = (memberIds: string[], labelId: string, adding: boolean) => {
    const ids = new Set(memberIds)
    setSelectedRows((prev) =>
      prev.map((row) => {
        if (!ids.has(row.id)) return row
        const others = (row.labels ?? []).filter((id) => id !== labelId)
        return { ...row, labels: adding ? [...others, labelId] : others }
      })
    )
  }

  const resetSelectedRows = () => {
    setSelectedRows([])
    setAllMatching(false)
    setLeftAllMatching(false)
  }

  return {
    data,
    error,
    isLoading: loading,
    isFetching,
    isPlaceholderData,
    isUpdatingRows,
    selectedRows,
    allMatching,
    leftAllMatching,
    allVisibleSelected,
    someSelected,
    selectAllMatching,
    applyLabelChange,
    resetSelectedRows,
    isSelected,
    toggleAll,
    toggleOne,
    columns: initialColumns,
  }
}

type TableContextType = ReturnType<typeof useTableProvider>

const TableContext = createContext<TableContextType>(undefined)

export const TableProvider = ({
  data = [],
  error = null,
  loading = false,
  isFetching = false,
  isPlaceholderData = false,
  initialColumns,
  children,
}: TableProviderProps) => {
  const value = useTableProvider({ data, error, loading, isFetching, isPlaceholderData, initialColumns })

  return <TableContext.Provider value={value}>{children}</TableContext.Provider>
}

export const useTable = () => {
  const context = useContext(TableContext)
  if (!context) {
    throw new Error('useTable must be used within a TableProvider')
  }
  return context
}

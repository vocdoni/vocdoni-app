import { createContext, ReactNode, useContext, useState } from 'react'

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
}

const useTableProvider = ({
  data = [],
  error = null,
  loading = false,
  isFetching = false,
  isPlaceholderData = false,
  initialColumns,
}: Omit<TableProviderProps, 'children'>) => {
  const [selectedRows, setSelectedRows] = useState<SelectedRow[]>([])
  // Rows are on screen while a fetch replaces them (a refetch, or placeholder rows of a new page or sort).
  const isUpdatingRows = isFetching && data.length > 0

  const isSelected = (id: string) => selectedRows.some((row) => row.id === id)

  const allVisibleSelected = data.length && data.every((item) => isSelected(item.id))
  const someSelected = selectedRows.length > 0 && !allVisibleSelected

  const toggleAll = (checked: boolean) => {
    if (checked) {
      const newSelections = data
        .filter((item) => !isSelected(item.id))
        .map(({ id, name, surname, email, memberNumber }) => ({ id, name, surname, email, memberNumber }))
      setSelectedRows((prev) => [...prev, ...newSelections])
    } else {
      const visibleIds = new Set(data.map((item) => item.id))
      setSelectedRows((prev) => prev.filter((row) => !visibleIds.has(row.id)))
    }
  }

  const toggleOne = (id: string, checked: boolean) => {
    if (checked) {
      const item = data.find((i) => i.id === id)
      if (item) {
        setSelectedRows((prev) => [
          ...prev,
          { id: item.id, name: item.name, surname: item.surname, email: item.email, memberNumber: item.memberNumber },
        ])
      }
    } else {
      setSelectedRows((prev) => prev.filter((row) => row.id !== id))
    }
  }

  const resetSelectedRows = () => setSelectedRows([])

  return {
    data,
    error,
    isLoading: loading,
    isFetching,
    isPlaceholderData,
    isUpdatingRows,
    selectedRows,
    allVisibleSelected,
    someSelected,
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

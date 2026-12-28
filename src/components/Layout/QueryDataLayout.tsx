import { PropsWithChildren } from 'react'
import ErrorComponent from '~components/Layout/ErrorComponent'
import { PageLoader } from '~components/ui/Loader'

interface IUserQueryLayout {
  loading: boolean
  isEmpty?: boolean
  isError: boolean
  error?: unknown
  onRetry?: () => void
}

const QueryDataLayout = ({
  loading,
  isEmpty,
  isError,
  error,
  onRetry,
  children,
}: IUserQueryLayout & PropsWithChildren) => {
  if (loading) {
    return <PageLoader minHeight='1' />
  }
  if (isError) {
    return <ErrorComponent error={error} onRetry={onRetry} />
  }
  if (isEmpty) {
    return null
  }
  return children
}

export default QueryDataLayout
